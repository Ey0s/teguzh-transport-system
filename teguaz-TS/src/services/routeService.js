import { routeRepository } from '../repositories/routeRepository.js';
import { AppError } from '../utils/AppError.js';

export const routeService = {
  /**
   * Defines a new travel route.
   */
  async createRoute({ origin, destination, distance, estimated_duration, company_id = null }, requesterUser) {
    if (requesterUser?.role === 'COMPANY_ADMIN' && !company_id) {
      throw new AppError('Forbidden: Your account is not linked to a company.', 403);
    }
    // 1. Business Check: Does this route map already exist?
    const existingRoute = await routeRepository.findByHubs(origin, destination, company_id);
    if (existingRoute) {
      throw new AppError('A travel route with this origin and destination already exists.', 400);
    }

    // 2. Parse numbers securely
    const parsedDistance = parseFloat(distance);
    const parsedDuration = parseInt(estimated_duration, 10);

    if (isNaN(parsedDistance) || parsedDistance <= 0) {
      throw new AppError('Validation failed: Distance must be a positive number.', 400);
    }
    if (isNaN(parsedDuration) || parsedDuration <= 0) {
      throw new AppError('Validation failed: Estimated duration must be a positive integer.', 400);
    }

    // 3. Save to database
    return routeRepository.create({
      origin,
      destination,
      distance: parsedDistance,
      estimated_duration: parsedDuration,
    company_id,
    });
  },

  /**
   * List all routes.
   */
  async listRoutes(requesterUser) {
    const companyId = requesterUser?.role === 'COMPANY_ADMIN' ? requesterUser.companyId : null;
    if (requesterUser?.role === 'COMPANY_ADMIN' && !companyId) {
      throw new AppError('Forbidden: Your account is not linked to a company.', 403);
    }
    return routeRepository.findAll(companyId);
  },

  /**
   * List popular travel corridors with starting fares and duration.
   */
  async getPopularRoutes() {
    return routeRepository.findPopular();
  }
};
