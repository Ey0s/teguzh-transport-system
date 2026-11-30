import { tripService } from '../services/tripService.js';
import { AppError } from '../utils/AppError.js';

export const tripController = {
  async seatMap(req, res, next) {
    try {
      const seatMap = await tripService.getSeatMap(req.params.id);
      res.status(200).json({ status: 'success', data: { seat_map: seatMap } });
    } catch (error) {
      next(error);
    }
  },

  async tracking(req, res, next) {
    try {
      const tracking = await tripService.getTracking(req.params.id, req.user);
      res.status(200).json({ status: 'success', data: { tracking } });
    } catch (error) {
      next(error);
    }
  },

  async getTrackableTrips(req, res, next) {
    try {
      const trips = await tripService.getTrackableTrips(req.user);
      res.status(200).json({ status: 'success', results: trips.length, data: { trips } });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Spawns/dispatches a specific daily trip based on a schedule template.
   */
  async dispatch(req, res, next) {
    try {
      const { schedule_id, bus_id, driver_id, inspector_id, date } = req.body;
      const requesterCompanyId = req.user.role === 'SUPER_ADMIN' ? null : req.user.companyId;

      if (req.user.role !== 'SUPER_ADMIN' && !requesterCompanyId) {
        throw new AppError('Forbidden: Your account is not linked to a company.', 403);
      }

      if (!schedule_id || !bus_id || !driver_id || !inspector_id || !date) {
        throw new AppError('Validation failed: Missing required fields.', 400);
      }

      const trip = await tripService.dispatchTrip({
        schedule_id,
        bus_id,
        driver_id,
        inspector_id,
        date,
      }, requesterCompanyId);

      res.status(201).json({
        status: 'success',
        data: { trip },
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Performs high-performance passenger catalog searches with filters.
   */
  async search(req, res, next) {
    try {
      const { origin, destination, date } = req.query;

      const trips = await tripService.searchTrips({
        origin,
        destination,
        date,
      });

      res.status(200).json({
        status: 'success',
        results: trips.length,
        data: { trips },
      });
    } catch (error) {
      next(error);
    }
  },

  async operations(req, res, next) {
    try {
      const statuses = req.query.status
        ? req.query.status.split(',').map((status) => status.trim()).filter(Boolean)
        : undefined;
      const trips = await tripService.getOperations(req.user, { statuses });
      res.status(200).json({ status: 'success', results: trips.length, data: { trips } });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Retrieve detail parameters for a single trip.
   */
  async getDetails(req, res, next) {
    try {
      const { id } = req.params;
      const trip = await tripService.getTripDetails(id, req.user);

      res.status(200).json({
        status: 'success',
        data: { trip },
      });
    } catch (error) {
      next(error);
    }
  },

  async manifest(req, res, next) {
    try {
      const manifest = await tripService.getPassengerManifest(req.params.id, req.user);
      res.status(200).json({ status: 'success', data: { manifest } });
    } catch (error) {
      next(error);
    }
  },

  /**
   * Updates operational metrics, progress states, or coordinates (Driver/Admin only).
   */
  async updateMetrics(req, res, next) {
    try {
      const { id } = req.params;
      const { trip_status, actual_departure, actual_arrival, current_latitude, current_longitude, current_speed } = req.body;

      const updatedTrip = await tripService.updateTripMetrics(id, {
        trip_status,
        actual_departure,
        actual_arrival,
        current_latitude,
        current_longitude,
        current_speed,
      }, req.user);

      res.status(200).json({
        status: 'success',
        data: { trip: updatedTrip },
      });
    } catch (error) {
      next(error);
    }
  }
};
