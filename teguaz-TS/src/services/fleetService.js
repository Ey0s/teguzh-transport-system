import { busRepository } from '../repositories/busRepository.js';
import { driverRepository } from '../repositories/driverRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { companyRepository } from '../repositories/companyRepository.js';
import { hashPassword } from '../utils/security.js';
import { transaction } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { formatPhoneNumberForDisplay, normalizePhoneNumber } from '../utils/phone.js';

async function assertPhoneAvailable(phone, client) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [phone]);
  if (await userRepository.findByPhone(phone, client)) {
    throw new AppError('A user with this phone number is already registered.', 409);
  }
}

export const fleetService = {
  async registerBus({ company_id, plate_number, bus_type, capacity, manufacture_year }, requesterCompanyId) {
    if (company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You are not authorized to add assets to another company.', 403);
    }
    const company = await companyRepository.findById(company_id);
    if (!company || company.status !== 'ACTIVE') {
      throw new AppError('Operations aborted: Your company registration is currently pending or suspended.', 400);
    }
    const existingBus = await busRepository.findByPlateNumber(plate_number);
    if (existingBus) {
      throw new AppError('A bus with this plate number is already registered.', 400);
    }
    return busRepository.create({ company_id, plate_number, bus_type, capacity, manufacture_year });
  },

  async registerDriver({ full_name, email, phone, password, company_id, license_number, license_expiry }, requesterCompanyId) {
    if (company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You are not authorized to register drivers for another company.', 403);
    }
    const company = await companyRepository.findById(company_id);
    if (!company || company.status !== 'ACTIVE') {
      throw new AppError('Operations aborted: Your company registration is currently pending or suspended.', 400);
    }
    const existingUser = await userRepository.findByEmail(email.toLowerCase().trim());
    if (existingUser) {
      throw new AppError('A user with this email is already registered.', 400);
    }
    const existingLicense = await driverRepository.findByLicenseNumber(license_number);
    if (existingLicense) {
      throw new AppError('A driver with this license number is already registered.', 400);
    }
    const normalizedPhone = normalizePhoneNumber(phone);
    if (!normalizedPhone) throw new AppError('Invalid phone number. Use international format such as +2519XXXXXXXX.', 400);
    const password_hash = await hashPassword(password);
    const result = await transaction(async (client) => {
      await assertPhoneAvailable(normalizedPhone, client);
      const user = await userRepository.create({
        full_name, email: email.toLowerCase().trim(), phone: normalizedPhone, password_hash, role: 'DRIVER',
      }, client);
      const driver = await driverRepository.create({
        user_id: user.id, company_id, license_number, license_expiry,
      }, client);
      return { user, driver };
    });
    return {
      id:             result.driver.id,
      user_id:        result.user.id,
      company_id:     result.driver.company_id,
      full_name:      result.user.full_name,
      email:          result.user.email,
      phone:          formatPhoneNumberForDisplay(result.user.phone),
      license_number: result.driver.license_number,
      license_expiry: result.driver.license_expiry,
      status:         result.driver.status,
    };
  },

  /**
   * Onboards a COMPANY_ADMIN or INSPECTOR.
   * Stores company_id directly on the users row so the JWT carries the correct
   * companyId claim on login without needing a driver record.
   */
  async registerStaff({ full_name, email, phone, password, role, company_id }, requesterCompanyId) {
    if (company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You are not authorized to add staff to another company.', 403);
    }
    const company = await companyRepository.findById(company_id);
    if (!company || company.status !== 'ACTIVE') {
      throw new AppError('Operations aborted: Your company registration is currently pending or suspended.', 400);
    }
    const existingUser = await userRepository.findByEmail(email.toLowerCase().trim());
    if (existingUser) {
      throw new AppError('A user with this email is already registered.', 400);
    }
    const normalizedPhone = normalizePhoneNumber(phone);
    if (!normalizedPhone) throw new AppError('Invalid phone number. Use international format such as +2519XXXXXXXX.', 400);
    const password_hash = await hashPassword(password);
    const user = await transaction(async (client) => {
      await assertPhoneAvailable(normalizedPhone, client);
      const createdUser = await userRepository.createWithCompany({
        full_name, email: email.toLowerCase().trim(), phone: normalizedPhone, password_hash, role, company_id,
      }, client);
      await client.query(
        `INSERT INTO admin_audit_log (target_user_id, action, metadata)
         VALUES ($1, 'STAFF_ROLE_CREATED', $2::jsonb)`,
        [createdUser.id, JSON.stringify({ role, company_id })],
      );
      return createdUser;
    });
    return {
      id:         user.id,
      full_name:  user.full_name,
      email:      user.email,
      phone:      formatPhoneNumberForDisplay(user.phone),
      role:       user.role,
      company_id: user.company_id,
    };
  },

  async listCompanyBuses(companyId, { page = 1, limit = 20 } = {}) {
    return busRepository.findAllByCompanyIdPaginated(companyId, { page, limit });
  },

  async listCompanyDrivers(companyId, { page = 1, limit = 20 } = {}) {
    const result = await driverRepository.findAllByCompanyIdPaginated(companyId, { page, limit });
    return {
      ...result,
      data: result.data.map((driver) => ({
        ...driver,
        phone: formatPhoneNumberForDisplay(driver.phone),
      })),
    };
  },

  async listCompanyStaff(companyId) {
    const staff = await userRepository.findStaffByCompany(companyId);
    return staff.map((member) => ({
      ...member,
      phone: formatPhoneNumberForDisplay(member.phone),
    }));
  },

  async resetStaffPassword({ userId, companyId, newPassword }) {
    if (!newPassword || newPassword.length < 8) {
      throw new AppError('Temporary password must be at least 8 characters.', 400);
    }
    const staff = await userRepository.findStaffByIdForCompany(userId, companyId);
    if (!staff) throw new AppError('Staff member was not found in your company.', 404);
    await userRepository.resetPassword(userId, await hashPassword(newPassword));
    return { id: userId, role: staff.role };
  },

  async updateStaffStatus({ userId, companyId, status }) {
    if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
      throw new AppError('Staff status must be ACTIVE or SUSPENDED.', 400);
    }
    return transaction(async (client) => {
      const staff = await userRepository.findStaffByIdForCompany(userId, companyId, client);
      if (!staff) throw new AppError('Staff member was not found in your company.', 404);
      const updated = await userRepository.updateStaffStatus(userId, companyId, status, client);
      if (!updated) throw new AppError('Staff member was not found in your company.', 404);
      await client.query(
        `INSERT INTO admin_audit_log (target_user_id, action, metadata)
         VALUES ($1, $2, $3::jsonb)`,
        [userId, `STAFF_${status}`, JSON.stringify({
          company_id: companyId,
          role: staff.role,
          previous_status: staff.status,
          new_status: status,
        })],
      );
      return updated;
    });
  },

  async updateBusStatus(id, status, requesterCompanyId, isSuperAdmin = false) {
    const bus = await busRepository.findById(id);
    if (!bus) throw new AppError('Bus asset not found.', 404);
    if (!isSuperAdmin && bus.company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You are not authorized to manage other companies fleet assets.', 403);
    }
    const validStatuses = ['ACTIVE', 'MAINTENANCE', 'OUT_OF_SERVICE'];
    if (!validStatuses.includes(status)) throw new AppError('Invalid bus status.', 400);
    return busRepository.updateStatus(id, status);
  },

  async deactivateBus(id, requesterCompanyId) {
    const bus = await busRepository.findById(id);
    if (!bus) throw new AppError('Bus asset not found.', 404);
    if (bus.company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You are not authorized to manage other companies fleet assets.', 403);
    }
    return busRepository.deactivate(id);
  },
};
