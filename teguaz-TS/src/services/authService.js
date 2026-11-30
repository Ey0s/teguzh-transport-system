import { userRepository } from '../repositories/userRepository.js';
import { passengerRepository } from '../repositories/passengerRepository.js';
import { driverRepository } from '../repositories/driverRepository.js';
import { companyRepository } from '../repositories/companyRepository.js';
import { hashPassword, comparePassword, generateToken } from '../utils/security.js';
import { transaction } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { normalizePhoneNumber } from '../utils/phone.js';
import { phoneVerificationService } from './phoneVerificationService.js';

export const authService = {
  /**
   * Registers a new passenger user.
   * Uses an atomic PostgreSQL transaction to ensure both user and passenger records are
   * created together or not at all.
   */
  async registerPassenger({ full_name, email, phone, password }) {
    // Normalise email to lowercase + trimmed to avoid case-duplicate accounts
    const normalisedEmail = email.toLowerCase().trim();
    const normalisedPhone = normalizePhoneNumber(phone);
    if (!normalisedPhone) {
      throw new AppError('Invalid phone number. Use international format such as +2519XXXXXXXX.', 400);
    }

    const existingUser = await userRepository.findByEmail(normalisedEmail);
    if (existingUser) {
      throw new AppError('A user with this email is already registered.', 400);
    }

    const password_hash = await hashPassword(password);

    const result = await transaction(async (client) => {
      const user = await userRepository.create({
        full_name: full_name.trim(),
        email: normalisedEmail,
        phone: normalisedPhone,
        password_hash,
        role: 'PASSENGER',
      }, client);

      const passenger = await passengerRepository.create({ user_id: user.id }, client);

      return { user, passenger };
    });

    const token = generateToken({
      id: result.user.id,
      role: result.user.role,
      passengerId: result.passenger.id,
      companyId: null,
    });

    let phoneVerification = { status: 'not_sent' };
    try {
      phoneVerification = {
        status: 'sent',
        ...(await phoneVerificationService.requestForUser(result.user.id, result.user.phone)),
      };
    } catch (error) {
      console.error('Initial phone verification SMS was not sent:', error.message);
    }

    return {
      user: {
        id:         result.user.id,
        full_name:  result.user.full_name,
        email:      result.user.email,
        phone:      result.user.phone,
        role:       result.user.role,
      },
      passenger: { id: result.passenger.id },
      token,
      phoneVerification,
    };
  },

  /**
   * Authenticates a user and returns a JWT.
   *
   * companyId resolution for staff roles:
   *   - DRIVER      → from drivers.company_id (their driver record)
   *   - COMPANY_ADMIN / INSPECTOR → from users.company_id (set during staff onboarding)
   *   This fixes the bug where COMPANY_ADMIN always got companyId=null because they
   *   were looked up in the drivers table where they have no record.
   */
  async login({ email, phone, password }) {
    const normalisedEmail = email?.toLowerCase().trim();
    const normalisedPhone = phone ? normalizePhoneNumber(phone) : null;
    if (phone && !normalisedPhone) {
      throw new AppError('Invalid phone number. Use international format such as +2519XXXXXXXX.', 400);
    }

    const user = normalisedEmail
      ? await userRepository.findByEmail(normalisedEmail)
      : await userRepository.findByPhone(normalisedPhone);
    if (!user) {
      throw new AppError('Invalid credentials.', 401);
    }

    if (user.status !== 'ACTIVE') {
      throw new AppError('Your account has been deactivated. Please contact support.', 403);
    }

    const isPasswordCorrect = await comparePassword(password, user.password_hash);
    if (!isPasswordCorrect) {
      throw new AppError('Invalid credentials.', 401);
    }

    // Resolve role-specific JWT claims
    let passengerId = null;
    let companyId   = null;
    let driverId    = null;
    let companyName = null;
    let driverStatus = null;
    let driverLicenseNumber = null;
    let driverLicenseExpiry = null;

    if (user.role === 'PASSENGER') {
      const passenger = await passengerRepository.findByUserId(user.id);
      if (passenger) passengerId = passenger.id;
    }

    if (user.role === 'DRIVER') {
      const driver = await driverRepository.findByUserId(user.id);
      if (driver) {
        driverId = driver.id;
        companyId = driver.company_id;
        driverStatus = driver.status;
        driverLicenseNumber = driver.license_number;
        driverLicenseExpiry = driver.license_expiry;
        const company = await companyRepository.findById(driver.company_id);
        if (company) companyName = company.company_name;
      }
    }

    if (user.role === 'COMPANY_ADMIN' || user.role === 'INSPECTOR') {
      companyId = user.company_id || null;
      if (companyId) {
        const company = await companyRepository.findById(companyId);
        if (company) companyName = company.company_name;
      }
    }

    const token = generateToken({
      id: user.id,
      role: user.role,
      passengerId,
      companyId,
      driverId,
      passwordChangeRequired: Boolean(user.force_password_change),
    });

    return {
      user: {
        id:                    user.id,
        full_name:             user.full_name,
        email:                 user.email,
        phone:                 user.phone,
        role:                  user.role,
        company_id:            user.company_id || companyId || null,
        company_name:          companyName || user.company_name || null,
        profile_image:         user.profile_image,
        force_password_change: Boolean(user.force_password_change),
        driver_id:             driverId || user.driver_id || null,
        driver_status:         driverStatus || user.driver_status || null,
        license_number:        driverLicenseNumber || user.license_number || null,
        license_expiry:       driverLicenseExpiry || user.license_expiry || null,
      },
      token,
    };
  },

  async changePassword(userId, { current_password, new_password }) {
    const user = await userRepository.findAuthById(userId);
    if (!user || !(await comparePassword(current_password, user.password_hash))) throw new AppError('Current password is incorrect.', 401);
    if (new_password.length < 12) throw new AppError('New password must be at least 12 characters.', 400);
    const updated = await userRepository.updatePassword(userId, await hashPassword(new_password));
    await transaction(async (client) => {
      await client.query(`INSERT INTO admin_audit_log (actor_user_id, target_user_id, action, metadata) VALUES ($1, $1, 'PASSWORD_CHANGED', $2::jsonb)`, [userId, JSON.stringify({ forced: Boolean(user.force_password_change) })]);
    });
    const passenger = user.role === 'PASSENGER' ? await passengerRepository.findByUserId(userId) : null;
    return { token: generateToken({ id: user.id, role: user.role, passengerId: passenger?.id || null, companyId: updated.company_id || null, passwordChangeRequired: false }) };
  },
};
