import { fleetService } from '../services/fleetService.js';
import { AppError } from '../utils/AppError.js';

/** Validate that a string is a well-formed UUID v4. */
function isUUID(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export const fleetController = {
  getScopedCompanyId(req, label = 'company_id') {
    const companyId = req.user.role === 'COMPANY_ADMIN'
      ? req.user.companyId
      : req.query.company_id || req.body.company_id;
    if (!companyId) throw new AppError(`${label} is required.`, 400);
    if (!isUUID(companyId)) throw new AppError(`Invalid ${label} format.`, 400);
    return companyId;
  },
  /**
   * Adds a new vehicle to the authenticated company's fleet.
   * The company ID is taken exclusively from the JWT (req.user.companyId) so that
   * a COMPANY_ADMIN can never register assets for a different tenant by tampering
   * with the request body.
   */
  async addBus(req, res, next) {
    try {
      const { plate_number, bus_type, capacity, manufacture_year } = req.body;

      // Require companyId from JWT — set during staff onboarding
      const companyId = req.user.companyId;
      if (!companyId) {
        throw new AppError('Forbidden: Your account is not linked to a company.', 403);
      }

      if (!plate_number || !bus_type || capacity === undefined) {
        throw new AppError('Validation failed: plate_number, bus_type and capacity are required.', 400);
      }

      const parsedCapacity = parseInt(capacity, 10);
      if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
        throw new AppError('Validation failed: capacity must be a positive integer.', 400);
      }

      const parsedYear = manufacture_year != null ? parseInt(manufacture_year, 10) : null;
      if (parsedYear !== null && (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > new Date().getFullYear() + 1)) {
        throw new AppError('Validation failed: manufacture_year is out of range.', 400);
      }

      const bus = await fleetService.registerBus({
        company_id: companyId,   // always from JWT, never from body
        plate_number: plate_number.trim().toUpperCase(),
        bus_type,
        capacity: parsedCapacity,
        manufacture_year: parsedYear,
      }, companyId);

      res.status(201).json({ status: 'success', data: { bus } });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Onboards a DRIVER user under the authenticated company.
   */
  async addDriver(req, res, next) {
    try {
      const { full_name, email, phone, password, license_number, license_expiry } = req.body;

      const companyId = req.user.companyId;
      if (!companyId) {
        throw new AppError('Forbidden: Your account is not linked to a company.', 403);
      }

      if (!full_name || !email || !phone || !password || !license_number || !license_expiry) {
        throw new AppError('Validation failed: Missing required driver onboarding fields.', 400);
      }

      const driver = await fleetService.registerDriver({
        full_name,
        email,
        phone,
        password,
        company_id: companyId,  // always from JWT
        license_number,
        license_expiry,
      }, companyId);

      res.status(201).json({ status: 'success', data: { driver } });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Onboards a COMPANY_ADMIN or INSPECTOR staff member under the authenticated company.
   * Only SUPER_ADMIN or COMPANY_ADMIN of the same tenant can do this.
   */
  async addStaff(req, res, next) {
    try {
      const { full_name, email, phone, password, role } = req.body;

      // SUPER_ADMIN may pass company_id in body; COMPANY_ADMIN uses their own
      const companyId = req.user.role === 'SUPER_ADMIN'
        ? req.body.company_id
        : req.user.companyId;

      if (!companyId) {
        throw new AppError('Forbidden: company_id is required.', 400);
      }
      if (!isUUID(companyId)) {
        throw new AppError('Validation failed: Invalid company_id format.', 400);
      }
      if (!['COMPANY_ADMIN', 'INSPECTOR'].includes(role)) {
        throw new AppError('Validation failed: role must be COMPANY_ADMIN or INSPECTOR.', 400);
      }
      if (req.user.role === 'COMPANY_ADMIN' && role !== 'INSPECTOR') {
        throw new AppError('Forbidden: Company admins may onboard inspectors only.', 403);
      }
      if (!full_name || !email || !phone || !password) {
        throw new AppError('Validation failed: Missing required staff onboarding fields.', 400);
      }

      const staff = await fleetService.registerStaff({
        full_name,
        email,
        phone,
        password,
        role,
        company_id: companyId,
      }, companyId);

      res.status(201).json({ status: 'success', data: { staff } });
    } catch (error) {
      next(error);
    }
  },

  /** List fleet buses for the authenticated company. */
  async listBuses(req, res, next) {
    try {
      const companyId = fleetController.getScopedCompanyId(req);
      const { page = 1, limit = 20 } = req.query;
      const buses = await fleetService.listCompanyBuses(companyId, { page: parseInt(page, 10), limit: parseInt(limit, 10) });
      res.status(200).json({ status: 'success', results: buses.data.length, pagination: buses.pagination, data: { buses: buses.data } });
    } catch (error) {
      next(error);
    }
  },

  /** List drivers for the authenticated company. */
  async listDrivers(req, res, next) {
    try {
      const companyId = fleetController.getScopedCompanyId(req);
      const { page = 1, limit = 20 } = req.query;
      const drivers = await fleetService.listCompanyDrivers(companyId, { page: parseInt(page, 10), limit: parseInt(limit, 10) });
      res.status(200).json({ status: 'success', results: drivers.data.length, pagination: drivers.pagination, data: { drivers: drivers.data } });
    } catch (error) {
      next(error);
    }
  },

  async listStaff(req, res, next) {
    try {
      const companyId = fleetController.getScopedCompanyId(req);
      const staff = await fleetService.listCompanyStaff(companyId);
      res.status(200).json({ status: 'success', results: staff.length, data: { staff } });
    } catch (error) {
      next(error);
    }
  },

  async resetStaffPassword(req, res, next) {
    try {
      const companyId = fleetController.getScopedCompanyId(req);
      if (!isUUID(req.params.id)) throw new AppError('Invalid staff ID format.', 400);
      const result = await fleetService.resetStaffPassword({
        userId: req.params.id,
        companyId,
        newPassword: req.body.new_password,
      });
      res.status(200).json({ status: 'success', message: 'Password reset successfully.', data: { staff: result } });
    } catch (error) {
      next(error);
    }
  },

  async updateStaffStatus(req, res, next) {
    try {
      const companyId = fleetController.getScopedCompanyId(req);
      if (!isUUID(req.params.id)) throw new AppError('Invalid staff ID format.', 400);
      const staff = await fleetService.updateStaffStatus({
        userId: req.params.id,
        companyId,
        status: req.body.status,
      });
      res.status(200).json({ status: 'success', data: { staff } });
    } catch (error) {
      next(error);
    }
  },

  /** Updates bus operational/maintenance status. */
  async updateBusStatus(req, res, next) {
    try {
      const { id } = req.params;
      if (!isUUID(id)) throw new AppError('Invalid bus ID format.', 400);
      const { status } = req.body;
      if (!status) throw new AppError('status is required.', 400);

      const isSuperAdmin = req.user.role === 'SUPER_ADMIN';
      const companyId = req.user.companyId;
      const updatedBus = await fleetService.updateBusStatus(id, status, companyId, isSuperAdmin);
      res.status(200).json({
        status: 'success',
        message: `Bus status updated to ${status}.`,
        data: { bus: updatedBus },
      });
    } catch (error) {
      next(error);
    }
  },

  /** Soft-deactivates a bus. */
  async removeBus(req, res, next) {
    try {
      const { id } = req.params;
      if (!isUUID(id)) throw new AppError('Invalid bus ID format.', 400);

      const isSuperAdmin = req.user.role === 'SUPER_ADMIN';
      const companyId = req.user.companyId;
      if (!companyId && !isSuperAdmin) {
        throw new AppError('Forbidden: Only company administrators can manage fleet assets.', 403);
      }

      const deactivatedBus = await fleetService.deactivateBus(id, companyId, isSuperAdmin);
      res.status(200).json({
        status: 'success',
        message: 'Bus successfully removed from operational service.',
        data: { bus: deactivatedBus },
      });
    } catch (error) {
      next(error);
    }
  },
};
