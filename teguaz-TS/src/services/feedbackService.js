import { feedbackRepository } from '../repositories/feedbackRepository.js';
import { passengerRepository } from '../repositories/passengerRepository.js';
import { AppError } from '../utils/AppError.js';

export const feedbackService = {
  async create(userId, input) {
    const passenger = await passengerRepository.findByUserId(userId);
    const feedback = passenger && await feedbackRepository.create({ passengerId: passenger.id, ...input });
    if (!feedback) throw new AppError('Feedback is allowed only after a completed confirmed trip.', 400);
    return feedback;
  },
  list(requesterUser, query) {
    if (requesterUser.role === 'COMPANY_ADMIN' && !requesterUser.companyId) throw new AppError('Forbidden: Your account is not linked to a company.', 403);
    return feedbackRepository.list({ companyId: requesterUser.role === 'COMPANY_ADMIN' ? requesterUser.companyId : query.company_id, tripId: query.trip_id });
  },
};