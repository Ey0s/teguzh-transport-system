import { routeService } from '../services/routeService.js';
import { routeRepository } from '../repositories/routeRepository.js';
import { AppError } from '../utils/AppError.js';

export const routeController = {
  async suggestions(req, res, next) {
    try {
      const query = String(req.query.q || '').trim();
      if (query.length < 2) {
        return res.status(200).json({ status: 'success', data: { suggestions: [] } });
      }
      const suggestions = await routeRepository.findSuggestions(query);
      res.status(200).json({ status: 'success', data: { suggestions } });
    } catch (error) {
      next(error);
    }
  },
  /**
   * Registers a new geographic route.
   */
  async createRoute(req, res, next) {
    try {
      const { origin, destination, distance, estimated_duration } = req.body;

      if (!origin || !destination || !distance || !estimated_duration) {
        throw new AppError('Validation failed: Missing required fields.', 400);
      }

      const route = await routeService.createRoute({
        origin,
        destination,
        distance,
        estimated_duration,
        company_id: req.user.role === 'COMPANY_ADMIN' ? req.user.companyId : null,
      }, req.user);

      res.status(201).json({
        status: 'success',
        data: { route },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Lists all geographic routes in the database.
   */
  async listRoutes(req, res, next) {
    try {
      const routes = await routeService.listRoutes(req.user);

      res.status(200).json({
        status: 'success',
        results: routes.length,
        data: { routes },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Lists popular travel corridors with pricing and active trips.
   */
  async getPopular(req, res, next) {
    try {
      const routes = await routeService.getPopularRoutes();

      res.status(200).json({
        status: 'success',
        results: routes.length,
        data: { routes },
      });
    } catch (error) {
      next(error);
    }
  }
};
