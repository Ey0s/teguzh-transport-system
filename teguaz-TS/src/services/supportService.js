import { supportRepository } from '../repositories/supportRepository.js';
import { AppError } from '../utils/AppError.js';

export const supportService = {
  create(userId, input) { return supportRepository.create({ userId, ...input }); },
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