import { supportRepository } from '../repositories/supportRepository.js';
import { companyRepository } from '../repositories/companyRepository.js';
import { AppError } from '../utils/AppError.js';

export const supportService = {
  async create(userId, input, requesterUser = null) {
    let companyId = input.company_id || requesterUser?.companyId || requesterUser?.company_id || null;
    if (input.booking_id) {
      const booking = await supportRepository.findPassengerBooking(input.booking_id, userId);
      if (!booking) throw new AppError('The selected booking was not found in your account.', 404);
      companyId = booking.company_id;
    } else {
      if (requesterUser?.role === 'PASSENGER' && !companyId) {
        throw new AppError('Choose a company for a general support request.', 400);
      }
      if (companyId) {
        const company = await companyRepository.findById(companyId);
        if (!company || company.status !== 'ACTIVE') {
          throw new AppError('The selected company is not available for support requests.', 400);
        }
      }
    }
    return supportRepository.create({
      userId,
      bookingId: input.booking_id || null,
      companyId,
      subject: input.subject,
      description: input.description,
    });
  },
  async assignCompany(id, companyId, requesterUser) {
    if (requesterUser?.role !== 'PASSENGER') {
      throw new AppError('Only passengers can route their general support requests.', 403);
    }

    const existing = await supportRepository.findById(id);
    if (!existing) throw new AppError('Support request not found.', 404);
    if (existing.user_id !== requesterUser.id) {
      throw new AppError('You can only route your own support requests.', 403);
    }
    if (existing.booking_id || existing.company_id) {
      throw new AppError('This support request is already linked to a company.', 409);
    }

    const company = await companyRepository.findById(companyId);
    if (!company || company.status !== 'ACTIVE') {
      throw new AppError('The selected company is not available for support requests.', 400);
    }

    const assigned = await supportRepository.assignCompany(id, companyId, requesterUser.id);
    if (!assigned) throw new AppError('This support request has already been routed.', 409);
    return assigned;
  },
  list(requesterUser) {
    if (requesterUser.role === 'COMPANY_ADMIN' && !requesterUser.companyId) throw new AppError('Forbidden: Your account is not linked to a company.', 403);
    if (requesterUser.role === 'PASSENGER' || requesterUser.role === 'INSPECTOR') {
      return supportRepository.list({ userId: requesterUser.id });
    }
    return supportRepository.list({ companyId: requesterUser.role === 'COMPANY_ADMIN' ? requesterUser.companyId : null });
  },
  async updateStatus(id, status, requesterUser = null) {
    const existing = await supportRepository.findById(id);
    if (!existing) throw new AppError('Support request not found.', 404);
    if (requesterUser?.role === 'COMPANY_ADMIN') {
      if (!requesterUser.companyId || existing.company_id !== requesterUser.companyId) {
        throw new AppError('Forbidden: You can only update support cases belonging to your company.', 403);
      }
    }
    const result = await supportRepository.updateStatus(id, status);
    return result;
  },
};