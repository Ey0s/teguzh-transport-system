import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { transaction } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { generateToken, hashPassword, verifyToken } from '../utils/security.js';
import { normalizePhoneNumber } from '../utils/phone.js';
import { passengerRepository } from '../repositories/passengerRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { pendingRegistrationRepository } from '../repositories/pendingRegistrationRepository.js';
import { smsJobRepository } from '../repositories/smsJobRepository.js';
import { smsService } from './smsService.js';

function hashOtp(otp) {
  return crypto.createHmac('sha256', env.sms.otpHashSecret).update(otp).digest('hex');
}

function otpMatches(input, storedHash) {
  const actual = Buffer.from(hashOtp(input), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function pendingToken(id) {
  return generateToken({ pendingRegistrationId: id, type: 'pending_registration' });
}

function getPendingId(token) {
  try {
    const payload = verifyToken(token);
    if (payload.type !== 'pending_registration' || !payload.pendingRegistrationId) return null;
    return payload.pendingRegistrationId;
  } catch {
    return null;
  }
}

async function sendPendingSms(pending, otp, job) {
  const message = `Your Teguzh verification code is ${otp}. It expires in 5 minutes.`;
  try {
    await smsService.sendSms(pending.phone_number, message, { developmentOtp: otp });
    await smsJobRepository.markSent(job.id);
    console.info(`SMS provider: ${env.sms.provider}`);
    console.info(`Destination: ${pending.phone_number}`);
    console.info('Status: sent');
  } catch (error) {
    const status = Number.isInteger(error.providerStatus) ? error.providerStatus : null;
    const definiteRejection = error.code === 'SMS_GATEWAY_REJECTED'
      || error.code === 'SMS_GATEWAY_CONFIGURATION_ERROR'
      || error.code === 'SMS_PROVIDER_CONFIGURATION_ERROR'
      || (status !== null && status >= 400 && status < 500 && status !== 408);
    const deliveryUnconfirmed = !definiteRejection;
    const errorCode = error.providerStatus ? `provider_http_${error.providerStatus}` : (error.code || 'provider_error');
    if (deliveryUnconfirmed) {
      await smsJobRepository.markFailed(job.id, `delivery_unconfirmed:${errorCode}`);
      console.warn(`SMS provider: ${env.sms.provider}`);
      console.warn(`Destination: ${pending.phone_number}`);
      console.warn('Status: delivery unconfirmed; registration can continue');
      return 'unconfirmed';
    }

    await transaction(async (client) => {
      await smsJobRepository.markFailed(job.id, errorCode, client);
      await pendingRegistrationRepository.deleteById(pending.id, client);
    });
    throw new AppError('Verification SMS could not be sent. Please try again later.', 503);
  }
}

export const pendingRegistrationService = {
  async create({ full_name, email, phone, password }) {
    const normalisedEmail = email.toLowerCase().trim();
    const phoneNumber = normalizePhoneNumber(phone, env.sms.defaultCountryCode);
    if (!phoneNumber) throw new AppError('Invalid phone number. Use international format such as +2519XXXXXXXX.', 400);
    if (await userRepository.findByEmail(normalisedEmail)) {
      throw new AppError('A user with this email is already registered.', 400);
    }
    await pendingRegistrationRepository.deleteWithLatestFailedSms(normalisedEmail);
    if (await pendingRegistrationRepository.findByEmail(normalisedEmail)) {
      throw new AppError('A registration for this email is already awaiting verification.', 409);
    }

    const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = new Date(Date.now() + env.sms.otpTtlMs);
    const passwordHash = await hashPassword(password);
    const result = await transaction(async (client) => {
      const pending = await pendingRegistrationRepository.create({
        full_name: full_name.trim(), email: normalisedEmail, phone_number: phoneNumber,
        password_hash: passwordHash, otp_hash: hashOtp(otp), expires_at: expiresAt,
        max_attempts: env.sms.maxOtpAttempts,
      }, client);
      const job = await smsJobRepository.create({
        pending_registration_id: pending.id, phone_number: phoneNumber,
        message: `Your Teguzh verification code is ${otp}. It expires in 5 minutes.`,
      }, client);
      await smsJobRepository.markProcessing(job.id, client);
      return { pending, job };
    });

    const smsDeliveryStatus = await sendPendingSms(result.pending, otp, result.job);
    const resendAvailableAt = new Date(new Date(result.job.created_at).getTime() + env.sms.requestCooldownMs);
    return {
      registration_token: pendingToken(result.pending.id),
      phone_number: phoneNumber,
      expires_at: expiresAt,
      resend_available_at: resendAvailableAt,
      sms_delivery_status: smsDeliveryStatus,
    };
  },

  async resend(token) {
    const pendingId = getPendingId(token);
    if (!pendingId) throw new AppError('Invalid registration verification session.', 401);
    const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = new Date(Date.now() + env.sms.otpTtlMs);
    const { pending, job } = await transaction(async (client) => {
      const lockedPending = await pendingRegistrationRepository.findByIdForUpdate(pendingId, client);
      if (!lockedPending) throw new AppError('Registration session not found or already verified.', 400);

      const now = Date.now();
      const stats = await smsJobRepository.getPendingRequestStats(
        pendingId,
        new Date(now - env.sms.requestWindowMs),
        client,
      );
      if (stats.last_requested_at) {
        const cooldownRemainingMs = env.sms.requestCooldownMs - (now - new Date(stats.last_requested_at).getTime());
        if (cooldownRemainingMs > 0) {
          const seconds = Math.ceil(cooldownRemainingMs / 1000);
          throw new AppError(`Please wait ${seconds} seconds before requesting another verification SMS.`, 429);
        }
      }
      if (stats.request_count >= env.sms.maxRequestsPerWindow) {
        throw new AppError('Too many verification SMS requests. Please try again later.', 429);
      }

      await client.query('UPDATE pending_registrations SET otp_hash = $2, expires_at = $3, attempts = 0 WHERE id = $1', [pendingId, hashOtp(otp), expiresAt]);
      const created = await smsJobRepository.create({ pending_registration_id: pendingId, phone_number: lockedPending.phone_number, message: `Your Teguzh verification code is ${otp}. It expires in 5 minutes.` }, client);
      await smsJobRepository.markProcessing(created.id, client);
      return { pending: lockedPending, job: created };
    });
    const smsDeliveryStatus = await sendPendingSms({ ...pending, expires_at: expiresAt }, otp, job);
    return {
      phone_number: pending.phone_number,
      expires_at: expiresAt,
      resend_available_at: new Date(new Date(job.created_at).getTime() + env.sms.requestCooldownMs),
      sms_delivery_status: smsDeliveryStatus,
    };
  },

  async verify(token, otp) {
    const pendingId = getPendingId(token);
    if (!pendingId) throw new AppError('Invalid registration verification session.', 401);
    return transaction(async (client) => {
      const pending = await pendingRegistrationRepository.findByIdForUpdate(pendingId, client);
      if (!pending) throw new AppError('Registration session not found or already verified.', 400);
      if (new Date(pending.expires_at).getTime() <= Date.now()) throw new AppError('This verification code has expired. Request a new code.', 400);
      if (pending.attempts >= pending.max_attempts) throw new AppError('Maximum verification attempts exceeded. Start registration again.', 429);
      if (!otpMatches(otp, pending.otp_hash)) {
        const attempts = pending.attempts + 1;
        await pendingRegistrationRepository.updateAttempt(pending.id, attempts, client);
        throw new AppError(attempts >= pending.max_attempts ? 'Maximum verification attempts exceeded. Start registration again.' : 'Incorrect verification code.', attempts >= pending.max_attempts ? 429 : 400);
      }

      const user = await userRepository.create({ full_name: pending.full_name, email: pending.email, phone: pending.phone_number, password_hash: pending.password_hash, role: 'PASSENGER' }, client);
      const passenger = await passengerRepository.create({ user_id: user.id }, client);
      await client.query('UPDATE users SET phone_verified_at = CURRENT_TIMESTAMP WHERE id = $1', [user.id]);
      await pendingRegistrationRepository.markVerified(pending.id, client);
      return {
        user: { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role },
        passenger: { id: passenger.id },
        token: generateToken({ id: user.id, role: user.role, passengerId: passenger.id, companyId: null }),
      };
    });
  },
};
