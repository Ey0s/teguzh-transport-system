import { tripRepository } from '../repositories/tripRepository.js';
import { scheduleRepository } from '../repositories/scheduleRepository.js';
import { busRepository } from '../repositories/busRepository.js';
import { driverRepository } from '../repositories/driverRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { companyRepository } from '../repositories/companyRepository.js';
import { transaction } from '../config/db.js';
import { AppError } from '../utils/AppError.js';

export const tripService = {
  async getSeatMap(id) {
    const seatMap = await tripRepository.findSeatMap(id);
    if (!seatMap) throw new AppError('Trip record not found.', 404);
    return seatMap;
  },

  async getTracking(id, requesterUser) {
    const tracking = await tripRepository.findTracking(id);
    if (!tracking) throw new AppError('Trip record not found.', 404);

    // If no user context provided (e.g. unauthenticated request), require authentication
    if (!requesterUser) {
      throw new AppError('Authentication required to access live trip tracking telemetry.', 401);
    }

    const { role, companyId, id: userId, passengerId } = requesterUser;

    // 1. SUPER_ADMIN and ADMIN: Full system access across all companies and routes
    if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
      return tracking;
    }

    // 2. COMPANY_ADMIN: Can only track their own company's buses
    if (role === 'COMPANY_ADMIN') {
      if (!companyId || tracking.company_id !== companyId) {
        throw new AppError('Forbidden: Bus companies can only track their own buses.', 403);
      }
      return tracking;
    }

    // 3. PASSENGER (Person): Can only track trips they have booked
    if (role === 'PASSENGER') {
      const isBooked = await tripRepository.hasPassengerBooking(userId, passengerId, id);
      if (!isBooked) {
        throw new AppError('Forbidden: Passengers can only track trips for which they have an active booking.', 403);
      }
      return tracking;
    }

    // 4. DRIVER: Can only track their assigned trip
    if (role === 'DRIVER') {
      if (tracking.driver_user_id !== userId && tracking.driver_id !== requesterUser.driverId) {
        throw new AppError('Forbidden: Drivers can only track their assigned trips.', 403);
      }
      return tracking;
    }

    if (role === 'INSPECTOR') {
      if (tracking.inspector_id !== userId) {
        throw new AppError('Forbidden: Inspectors can only track their assigned trips.', 403);
      }
      return tracking;
    }

    throw new AppError('Forbidden: Unauthorized role for trip tracking.', 403);
  },

  async getTrackableTrips(requesterUser) {
    if (!requesterUser) {
      throw new AppError('Authentication required.', 401);
    }
    if (requesterUser.role === 'COMPANY_ADMIN') {
      const companyId = requesterUser.companyId || requesterUser.company_id;
      if (!companyId) {
        throw new AppError('Forbidden: Your account is not linked to a company.', 403);
      }
      return tripRepository.findTrackableTripsForUser({ ...requesterUser, companyId });
    }
    return tripRepository.findTrackableTripsForUser(requesterUser);
  },

  /**
   * Dispatches a specific daily trip from a recurring schedule template.
   * After dispatch the driver's status is set to ON_TRIP atomically.
   */
  async dispatchTrip({ schedule_id, bus_id, driver_id, inspector_id, date }, requesterCompanyId) {
    // Validate date format
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) {
      throw new AppError('Validation failed: date must be a valid ISO date string (YYYY-MM-DD).', 400);
    }
    if (date < new Date().toISOString().slice(0, 10)) {
      throw new AppError('Validation failed: trips can only be scheduled for today or a future date.', 400);
    }

    const schedule = await scheduleRepository.findById(schedule_id);
    if (!schedule || schedule.status !== 'ACTIVE') {
      throw new AppError('Schedule template does not exist or is suspended.', 400);
    }

    const bus = await busRepository.findById(bus_id);
    if (!bus || bus.status !== 'ACTIVE') {
      throw new AppError('Assigned bus does not exist or is not in active service.', 400);
    }
    if (requesterCompanyId && bus.company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You cannot dispatch fleet assets belonging to another company.', 403);
    }

    const driver = await driverRepository.findById(driver_id);
    if (!driver) {
      throw new AppError('Designated driver does not exist or is suspended.', 400);
    }
    if (driver.status === 'SUSPENDED') {
      throw new AppError('Designated driver is suspended and cannot be dispatched.', 400);
    }
    if (driver.status === 'ON_TRIP') {
      // Check whether the driver actually has an active trip right now.
      // If their last trip completed/was-cancelled without the status being reset
      // (e.g. direct DB ops or a crash), allow dispatch and heal the stale status.
      const hasActiveTrip = await tripRepository.hasActiveTrip(driver_id);
      if (hasActiveTrip) {
        throw new AppError('Designated driver is already on an active trip.', 400);
      }
      // Stale ON_TRIP — reset it so dispatch can proceed
      await driverRepository.updateStatus(driver_id, 'AVAILABLE');
    }
    if (requesterCompanyId && driver.company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You cannot dispatch drivers employed by another company.', 403);
    }

    const inspector = await userRepository.findById(inspector_id);
    if (!inspector || inspector.role !== 'INSPECTOR') {
      throw new AppError('Designated inspector does not exist or is suspended.', 400);
    }
    if (requesterCompanyId && inspector.company_id !== requesterCompanyId) {
      throw new AppError('Forbidden: You cannot dispatch inspectors employed by another company.', 403);
    }

    const isDriverOverlapping = await tripRepository.hasScheduleOverlap({
      resourceField: 'driver_id',
      resourceId: driver_id,
      date,
      departureTime: schedule.departure_time,
      arrivalTime: schedule.arrival_time,
    });
    if (isDriverOverlapping) {
      throw new AppError('Scheduling conflict: Driver is already assigned to another trip during these hours.', 409);
    }

    const isInspectorOverlapping = await tripRepository.hasScheduleOverlap({
      resourceField: 'inspector_id',
      resourceId: inspector_id,
      date,
      departureTime: schedule.departure_time,
      arrivalTime: schedule.arrival_time,
    });
    if (isInspectorOverlapping) {
      throw new AppError('Scheduling conflict: Inspector is already assigned to another trip during these hours.', 409);
    }

    const isBusOverlapping = await tripRepository.hasScheduleOverlap({
      resourceField: 'bus_id',
      resourceId: bus_id,
      date,
      departureTime: schedule.departure_time,
      arrivalTime: schedule.arrival_time,
    });
    if (isBusOverlapping) {
      throw new AppError('Scheduling conflict: Bus is already assigned to another trip during these hours.', 409);
    }

    // Atomically create trip AND set driver to ON_TRIP
    return transaction(async (client) => {
      const claimedDriver = await driverRepository.claimAvailable(driver_id, client);
      if (!claimedDriver) {
        throw new AppError('Designated driver is already on an active trip or unavailable.', 409);
      }

      const trip = await tripRepository.create({
        schedule_id,
        bus_id,
        driver_id,
        inspector_id,
        trip_date: date,
        trip_status: 'SCHEDULED',
      }, client);

      return trip;
    });
  },

  /** Passenger catalog search — only SCHEDULED upcoming trips. */
  async searchTrips({ origin, destination, date }) {
    if (date && (date < new Date().toISOString().slice(0, 10))) {
      return [];
    }
    return tripRepository.findAll({ origin, destination, trip_status: 'SCHEDULED', date });
  },

  async getOperations(requesterUser, { statuses } = {}) {
    // DRIVER: scope to only this driver's own assigned trips
    if (requesterUser.role === 'DRIVER') {
      const driver = await driverRepository.findByUserId(requesterUser.id);
      if (!driver) throw new AppError('Driver profile not found for this account.', 404);
      return tripRepository.findOperations({ driverId: driver.id, statuses });
    }

    if (requesterUser.role === 'INSPECTOR') {
      return tripRepository.findOperations({ inspectorId: requesterUser.id, statuses });
    }

    // Company staff: scope to their company. Inspectors need this feed to
    // select the correct trip before opening its passenger manifest.
    let companyId = null;
    if (requesterUser.role === 'COMPANY_ADMIN' || requesterUser.role === 'INSPECTOR') {
      if (!requesterUser.companyId) {
        throw new AppError('Forbidden: Your account is not linked to a company.', 403);
      }
      companyId = requesterUser.companyId;
    }
    return tripRepository.findOperations({ companyId, statuses });
  },

  /** Full detail for a single trip. */
  async getTripDetails(id, requesterUser) {
    const trip = await tripRepository.findById(id);
    if (!trip) throw new AppError('Trip record not found.', 404);
    if (requesterUser?.role === 'COMPANY_ADMIN') {
      if (!requesterUser.companyId) {
        throw new AppError('Forbidden: Your account is not linked to a company.', 403);
      }
      if (trip.company_id !== requesterUser.companyId) {
        throw new AppError('Forbidden: You can only access trips belonging to your company.', 403);
      }
    }
    return trip;
  },

  async getPassengerManifest(id, requesterUser) {
    const trip = await tripRepository.findTracking(id);
    if (!trip) throw new AppError('Trip record not found.', 404);

    const isGlobalAdmin = requesterUser.role === 'SUPER_ADMIN' || requesterUser.role === 'ADMIN';
    const isCompanyStaff = requesterUser.role === 'COMPANY_ADMIN';
    const isAssignedDriver = requesterUser.role === 'DRIVER'
      && (trip.driver_user_id === requesterUser.id || trip.driver_id === requesterUser.driverId);
    const isAssignedInspector = requesterUser.role === 'INSPECTOR'
      && trip.inspector_id === requesterUser.id;
    const isCompanyAdminForTrip = isCompanyStaff && trip.company_id === requesterUser.companyId;
    if (!isGlobalAdmin && !isAssignedDriver && !isAssignedInspector && !isCompanyAdminForTrip) {
      throw new AppError('Forbidden: You cannot access this trip manifest.', 403);
    }

    const passengers = await tripRepository.findPassengerManifest(id);
    return {
      trip_id: id,
      trip_date: trip.trip_date,
      trip_status: trip.trip_status,
      company_id: trip.company_id,
      origin: trip.origin,
      destination: trip.destination,
      departure_time: trip.departure_time,
      arrival_time: trip.arrival_time,
      passengers,
      totals: {
        passengers: passengers.length,
        boarded: passengers.filter((passenger) => passenger.ticket_status === 'USED').length,
      },
    };
  },

  /**
   * Updates trip status and optional telemetry.
   * When a trip is COMPLETED or CANCELLED, the driver's status is restored to AVAILABLE.
   */
  async updateTripMetrics(id, { trip_status, actual_departure, actual_arrival, current_latitude, current_longitude, current_speed }, requesterUser) {
    const trip = await tripRepository.findById(id);
    if (!trip) throw new AppError('Trip record not found.', 404);

    if (requesterUser.role === 'DRIVER') {
      const activeDriver = await driverRepository.findByUserId(requesterUser.id);
      if (!activeDriver || trip.driver_id !== activeDriver.id) {
        throw new AppError('Forbidden: Drivers can only update their own assigned trips.', 403);
      }
    }

    if (requesterUser.role === 'COMPANY_ADMIN') {
      // requesterUser.companyId is now reliably set (fixed in authService)
      if (!requesterUser.companyId) {
        throw new AppError('Forbidden: Your account is not linked to a company.', 403);
      }
      const bus = await busRepository.findById(trip.bus_id);
      if (!bus || bus.company_id !== requesterUser.companyId) {
        throw new AppError('Forbidden: You can only update trips belonging to your company.', 403);
      }
    }

    const payload = {};

    if (trip_status) {
      const allowedStates = ['SCHEDULED', 'EN_ROUTE', 'COMPLETED', 'CANCELLED', 'DELAYED'];
      if (!allowedStates.includes(trip_status)) {
        throw new AppError(`Invalid trip status. Allowed values: ${allowedStates.join(', ')}.`, 400);
      }
      payload.trip_status = trip_status;
      if (trip_status === 'EN_ROUTE' && !trip.actual_departure) {
        payload.actual_departure = new Date().toISOString();
      }
      if (trip_status === 'COMPLETED' && !trip.actual_arrival) {
        payload.actual_arrival = new Date().toISOString();
      }
    }

    if (actual_departure) payload.actual_departure = actual_departure;
    if (actual_arrival)   payload.actual_arrival   = actual_arrival;

    if (current_latitude != null) {
      const lat = parseFloat(current_latitude);
      if (isNaN(lat) || lat < -90 || lat > 90) throw new AppError('current_latitude must be between -90 and 90.', 400);
      payload.current_latitude = lat;
    }
    if (current_longitude != null) {
      const lng = parseFloat(current_longitude);
      if (isNaN(lng) || lng < -180 || lng > 180) throw new AppError('current_longitude must be between -180 and 180.', 400);
      payload.current_longitude = lng;
    }
    if (current_speed != null) {
      const speed = parseFloat(current_speed);
      if (isNaN(speed) || speed < 0 || speed > 300) {
        throw new AppError('current_speed must be between 0 and 300 km/h.', 400);
      }
      payload.current_speed = speed;
    }

    const updatedTrip = await tripRepository.updateStatus(id, payload);

    // When a trip ends, free the driver
    if (trip_status === 'COMPLETED' || trip_status === 'CANCELLED') {
      await driverRepository.updateStatus(trip.driver_id, 'AVAILABLE');
    }

    return updatedTrip;
  },
};
