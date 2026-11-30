import { scheduleRepository } from '../repositories/scheduleRepository.js';
import { routeRepository } from '../repositories/routeRepository.js';
import { AppError } from '../utils/AppError.js';

/** Validate HH:MM or HH:MM:SS time string. */
function isValidTime(str) {
  return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(str);
}

export const scheduleService = {
  /**
   * Sets up a new recurring schedule template on an active route.
   */
  async createSchedule({ route_id, departure_time, arrival_time, price, days_of_week = 'DAILY' }, requesterUser) {
    // 1. Time format validation
    if (!isValidTime(departure_time)) {
      throw new AppError('Validation failed: departure_time must be a valid time (HH:MM or HH:MM:SS).', 400);
    }
    if (!isValidTime(arrival_time)) {
      throw new AppError('Validation failed: arrival_time must be a valid time (HH:MM or HH:MM:SS).', 400);
    }

    // 2. A smaller arrival time represents an overnight trip on the next day.
    if (departure_time === arrival_time) {
      throw new AppError('Validation failed: arrival_time must be different from departure_time.', 400);
    }

    // A schedule is a reusable time and price template. The selected calendar
    // date belongs to the dispatched trip, not to this template.
    const normalisedDays = 'DAILY';

    // 4. Route existence + status
    const route = await routeRepository.findById(route_id);
    if (!route || route.status !== 'ACTIVE') {
      throw new AppError('Target travel route does not exist or is suspended.', 400);
    }
    if (requesterUser?.role === 'COMPANY_ADMIN' && route.company_id !== requesterUser.companyId) {
      throw new AppError('Forbidden: You can only schedule routes owned by your company.', 403);
    }

    // 5. Price
    const parsedPrice = parseFloat(price);
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      throw new AppError('Validation failed: Price must be a positive number.', 400);
    }

    const duplicate = await scheduleRepository.findActiveDuplicate({
      route_id,
      departure_time,
      arrival_time,
    });
    if (duplicate) {
      throw new AppError('An active schedule already exists for this route and departure time. Use it from Trip dispatch instead of creating another.', 409);
    }

    return scheduleRepository.create({
      route_id,
      departure_time,
      arrival_time,
      price: parsedPrice,
      days_of_week: normalisedDays,
    });
  },

  /** Schedules for a specific route. */
  async listSchedulesByRoute(routeId, requesterUser) {
    const route = await routeRepository.findById(routeId);
    if (!route) throw new AppError('Travel route not found.', 404);
    if (requesterUser?.role === 'COMPANY_ADMIN' && route.company_id !== requesterUser.companyId) {
      throw new AppError('Forbidden: You can only view schedules for your company routes.', 403);
    }
    return scheduleRepository.findAllByRouteId(routeId);
  },

  /** All system schedules. */
  async listAllSchedules(requesterUser) {
    const companyId = requesterUser?.role === 'COMPANY_ADMIN' ? requesterUser.companyId : null;
    if (requesterUser?.role === 'COMPANY_ADMIN' && !companyId) {
      throw new AppError('Forbidden: Your account is not linked to a company.', 403);
    }
    return scheduleRepository.findAll(companyId);
  },
};
