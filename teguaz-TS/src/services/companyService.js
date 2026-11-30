import { companyRepository } from '../repositories/companyRepository.js';
import { AppError } from '../utils/AppError.js';
import pool from '../config/db.js';

export const companyService = {
  /**
   * Onboards a new transportation company (Tenant).
   * Initially registers them in 'PENDING' status waiting for Super Admin audit.
   * 
   * @param {Object} companyDetails - Company specifications
   * @returns {Promise<Object>} Created company record
   */
  async onboardCompany({ company_name, email, phone, address, license_number, logo, license_document }) {
    // 1. Business Check: Does a company with this license number already exist?
    const existingByLicense = await companyRepository.findByLicenseNumber(license_number);
    if (existingByLicense) {
      throw new AppError('A bus company with this license number is already registered.', 400);
    }

    // 2. Insert record via Repository
    return companyRepository.create({
      company_name,
      email,
      phone,
      address,
      license_number,
      logo,
      license_document,
    });
  },

  /**
   * Approves, suspends, or deactivates a company (Super Admin permission).
   * 
   * @param {string} id - UUID primary key
   * @param {string} status - Target status (ACTIVE, SUSPENDED, PENDING)
   * @param {string} [actorUserId] - ID of Super Admin performing the action
   * @returns {Promise<Object>} Updated company details
   */
  async verifyCompanyStatus(id, status, actorUserId = null) {
    const validStatuses = ['ACTIVE', 'SUSPENDED', 'PENDING'];
    if (!validStatuses.includes(status)) {
      throw new AppError('Invalid status update parameter.', 400);
    }

    const company = await companyRepository.findById(id);
    if (!company) {
      throw new AppError('Bus company not found.', 404);
    }

    const updated = await companyRepository.updateStatus(id, status);
    try {
      await pool.query(
        `INSERT INTO admin_audit_log (actor_user_id, action, metadata) VALUES ($1, $2, $3::jsonb)`,
        [actorUserId || null, `COMPANY_${status}`, JSON.stringify({ company_id: id, company_name: company.company_name, previous_status: company.status, new_status: status })]
      );
    } catch {
      // Audit log failures should not fail operational updates
    }
    return updated;
  },

  /**
   * Retrieves single company details.
   */
  async getCompanyDetails(id) {
    const company = await companyRepository.findById(id);
    if (!company) {
      throw new AppError('Bus company not found.', 404);
    }
    return company;
  },

  /**
   * Lists companies by status.
   */
  async listCompanies(status) {
    return companyRepository.findAll(status);
  }
};
