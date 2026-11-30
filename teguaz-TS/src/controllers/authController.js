import { authService } from '../services/authService.js';
import { userRepository } from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';
import { phoneVerificationService } from '../services/phoneVerificationService.js';
import { pendingRegistrationService } from '../services/pendingRegistrationService.js';

export const authController = {
  /**
   * Handlers for passenger sign up endpoints.
   */
  async signup(req, res, next) {
    try {
      const { full_name, email, phone, password } = req.body;

      if (!full_name || !email || !phone || !password) {
        throw new AppError('Validation failed: Missing required fields.', 400);
      }

      const payload = await pendingRegistrationService.create({
        full_name,
        email,
        phone,
        password,
      });

      res.status(201).json({
        status: 'success',
        data: payload,
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Handlers for passenger/staff login endpoints.
   */
  async login(req, res, next) {
    try {
      const { email, phone, password } = req.body;

      if ((!email && !phone) || !password) {
        throw new AppError('Validation failed: Email or phone number and password are required.', 400);
      }

      const payload = await authService.login({ email, phone, password });

      res.status(200).json({
        status: 'success',
        data: payload,
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Returns the currently authenticated user's profile.
   */
  async getMe(req, res, next) {
    try {
      const user = await userRepository.findById(req.user.id);
      if (!user) {
        throw new AppError('User not found.', 404);
      }
      res.status(200).json({
        status: 'success',
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  },

  async changePassword(req, res, next) {
    try {
      const result = await authService.changePassword(req.user.id, req.body);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) { next(error); }
  },

  async sendPhoneVerification(req, res, next) {
    try {
      const result = await phoneVerificationService.requestForUser(req.user.id, req.body.phone);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  },

  async verifyPhone(req, res, next) {
    try {
      const result = await phoneVerificationService.verifyForUser(req.user.id, req.body.otp);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  },

  async verifyPendingRegistration(req, res, next) {
    try {
      const result = await pendingRegistrationService.verify(req.body.registration_token, req.body.otp);
      res.status(201).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  },

  async resendPendingRegistration(req, res, next) {
    try {
      const result = await pendingRegistrationService.resend(req.body.registration_token);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  }
};
