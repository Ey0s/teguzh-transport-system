
import { scheduleService } from '../services/scheduleService.js';
import { AppError } from '../utils/AppError.js';

export const scheduleController = {
  /**
   * Defines a recurring route schedule template.
   */
  async createSchedule(req, res, next) {
    try {
      const { route_id, departure_time, arrival_time, price } = req.body;

      if (!route_id || !departure_time || !arrival_time || !price) {
        throw new AppError('Validation failed: Missing required fields.', 400);
      }

      const schedule = await scheduleService.createSchedule({
        route_id,
        departure_time,
        arrival_time,
        price,
        days_of_week: 'DAILY',
      }, req.user);

      res.status(201).json({
        status: 'success',
        data: { schedule },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * List active schedule templates linked to a specific route.
   */
  async listByRoute(req, res, next) {
    try {
      const { routeId } = req.params;

      const schedules = await scheduleService.listSchedulesByRoute(routeId, req.user);

      res.status(200).json({
        status: 'success',
        results: schedules.length,
        data: { schedules },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * List all schedule templates.
   */
  async listAll(req, res, next) {
    try {
      const schedules = await scheduleService.listAllSchedules(req.user);

      res.status(200).json({
        status: 'success',
        results: schedules.length,
        data: { schedules },
      });
    } catch (error) {
      next(error);
    }
  }
};
