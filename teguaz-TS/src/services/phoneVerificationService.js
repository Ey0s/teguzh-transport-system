import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { transaction } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { userRepository } from '../repositories/userRepository.js';
import { phoneVerificationRepository } from '../repositories/phoneVerificationRepository.js';
import { smsJobRepository } from '../repositories/smsJobRepository.js';
import { smsService } from './smsService.js';
import { normalizePhoneNumber } from '../utils/phone.js';

function hashOtp(otp) {
  return crypto.createHmac('sha256', env.sms.otpHashSecret).update(otp).digest('hex');
}

function otpMatches(input, storedHash) {
  const actual = Buffer.from(hashOtp(input), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export const phoneVerificationService = {
  async requestForUser(userId, requestedPhone) {
    const user = await userRepository.findById(userId);
    if (!user) throw new AppError('User not found.', 404);

    const phoneNumber = normalizePhoneNumber(requestedPhone || user.phone, env.sms.defaultCountryCode);
    if (!phoneNumber) throw new AppError('Invalid phone number. Use international format such as +2519XXXXXXXX.', 400);
    const accountPhone = normalizePhoneNumber(user.phone, env.sms.defaultCountryCode);
    if (requestedPhone && phoneNumber !== accountPhone) {
      throw new AppError('The verification phone number must match the phone number on your account.', 400);
    }

    const requestWindow = new Date(Date.now() - env.sms.requestWindowMs);
    const recentRequests = await phoneVerificationRepository.countRecentRequests(phoneNumber, requestWindow);
    const cooldownStart = new Date(Date.now() - env.sms.requestCooldownMs);
    const recentCooldownRequests = await phoneVerificationRepository.countRecentRequests(phoneNumber, cooldownStart);
    if (recentCooldownRequests > 0) {
      throw new AppError('A verification SMS was sent recently. Please wait before requesting another.', 429);
    }
    if (recentRequests >= env.sms.maxRequestsPerWindow) {
      throw new AppError('Too many verification SMS requests. Please try again later.', 429);
    }

    const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = new Date(Date.now() + env.sms.otpTtlMs);
    const message = `Your Teguzh verification code is ${otp}. It expires in 5 minutes.`;

    const { verification, job } = await transaction(async (client) => {
      await phoneVerificationRepository.expireActiveForUser(userId, client);
      const createdVerification = await phoneVerificationRepository.create({
        user_id: userId,
        phone_number: phoneNumber,
        otp_hash: hashOtp(otp),
        expires_at: expiresAt,
        max_attempts: env.sms.maxOtpAttempts,
      }, client);
      const createdJob = await smsJobRepository.create({
        verification_id: createdVerification.id,
        phone_number: phoneNumber,
        message,
      }, client);
      await smsJobRepository.markProcessing(createdJob.id, client);
      return { verification: createdVerification, job: createdJob };
    });

    try {
      await smsService.sendSms(phoneNumber, message, { developmentOtp: otp });
      await smsJobRepository.markSent(job.id);
      console.info(`SMS provider: ${env.sms.provider}`);
      console.info(`Destination: ${phoneNumber}`);
      console.info('Status: sent');
    } catch (error) {
      await smsJobRepository.markFailed(job.id, error.code || 'provider_error');
      console.error(`SMS provider: ${env.sms.provider}`);
      console.error(`Destination: ${phoneNumber}`);
      console.error('Status: failed');
      throw new AppError('Verification SMS could not be sent. Please try again later.', 503);
    }

    return { phone_number: verification.phone_number, expires_at: verification.expires_at };
  },

  async verifyForUser(userId, otp) {
    const user = await userRepository.findById(userId);
    if (!user) throw new AppError('User not found.', 404);
    const phoneNumber = normalizePhoneNumber(user.phone, env.sms.defaultCountryCode);
    if (!phoneNumber) throw new AppError('Invalid phone number on user account.', 400);

    return transaction(async (client) => {
      const verification = await phoneVerificationRepository.findPendingForUpdate(userId, phoneNumber, client);
      if (!verification) throw new AppError('No active phone verification request was found.', 400);
      if (new Date(verification.expires_at).getTime() <= Date.now()) {
        await client.query(`UPDATE phone_verifications SET status = 'expired' WHERE id = $1`, [verification.id]);
        throw new AppError('This verification code has expired. Request a new code.', 400);
      }
      if (verification.attempts >= verification.max_attempts) {
        throw new AppError('Maximum verification attempts exceeded. Request a new code.', 429);
      }
      if (!otpMatches(otp, verification.otp_hash)) {
        const attempts = verification.attempts + 1;
        await phoneVerificationRepository.recordFailedAttempt(verification.id, attempts, client);
        if (attempts >= verification.max_attempts) {
          throw new AppError('Maximum verification attempts exceeded. Request a new code.', 429);
        }
        throw new AppError('Incorrect verification code.', 400);
      }

      await phoneVerificationRepository.markVerified(verification.id, userId, client);
      return { phone_number: phoneNumber, verified: true };
    });
  },
};
