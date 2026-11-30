import { companyService } from '../services/companyService.js';
import { AppError } from '../utils/AppError.js';

export const companyController = {
  /**
   * Onboard a brand new bus company.
   */
  async onboard(req, res, next) {
    try {
      const { company_name, email, phone, address, license_number, logo, license_document } = req.body;

      if (!company_name || !email || !phone || !license_number) {
        throw new AppError('Validation failed: Missing required fields.', 400);
      }

      const company = await companyService.onboardCompany({
        company_name,
        email,
        phone,
        address,
        license_number,
        logo,
        license_document,
      });

      res.status(201).json({
        status: 'success',
        data: { company },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Audit and verify a company status.
   */
  async verify(req, res, next) {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!status) {
        throw new AppError('Validation failed: Status parameter is required.', 400);
      }

      const company = await companyService.verifyCompanyStatus(id, status, req.user?.id);

      res.status(200).json({
        status: 'success',
        data: { company },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Get detail information for a single company.
   */
  async getDetails(req, res, next) {
    try {
      const { id } = req.params;
      const company = await companyService.getCompanyDetails(id);

      res.status(200).json({
        status: 'success',
        data: { company },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * List registered companies.
   */
  async list(req, res, next) {
    try {
      const { status } = req.query;
      const companies = await companyService.listCompanies(status);

      res.status(200).json({
        status: 'success',
        results: companies.length,
        data: { companies },
      });
    } catch (error) {
      next(error);
    }
  }
};
