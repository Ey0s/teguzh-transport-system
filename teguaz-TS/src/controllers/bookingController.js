import { bookingService } from '../services/bookingService.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { buildMobilePaymentRedirectUrl } from '../utils/mobilePaymentReturn.js';

/** Validate UUID v4 format to give a clean 400 before hitting the DB. */
function assertUUID(value, label = 'ID') {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError(`Invalid ${label} format. Please provide a valid UUID.`, 400);
  }
}

export const bookingController = {
  /** Reserves a seat on a trip. */
  async createBooking(req, res, next) {
    try {
      const { trip_id, boarding_city, seat_number, seat_numbers, payment_method } = req.body;
      const userId = req.user.id;
      const idempotencyKey = req.get('Idempotency-Key') || null;
      if (idempotencyKey && !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
        throw new AppError('Idempotency-Key must contain 8-128 safe characters.', 400);
      }

      if (!trip_id) throw new AppError('trip_id is required.', 400);
      assertUUID(trip_id, 'trip_id');

      const parsedSeats = Array.isArray(seat_numbers) && seat_numbers.length
        ? seat_numbers.map((seat) => parseInt(seat, 10))
        : [parseInt(seat_number, 10)];
      if (!parsedSeats.length || parsedSeats.some((seat) => !Number.isInteger(seat) || seat < 1)) throw new AppError('seat_numbers must contain positive integers.', 400);

      const booking = await bookingService.createBooking({
        userId,
        tripId: trip_id,
        boardingCity: boarding_city,
        seatNumbers: parsedSeats,
        paymentMethod: payment_method || 'CHAPA',
        idempotencyKey,
      });

      res.status(201).json({ status: 'success', data: { booking } });
    } catch (error) {
      next(error);
    }
  },

  /** Executes payment for a pending reservation. */
  async processPayment(req, res, next) {
    try {
      const { id } = req.params;
      assertUUID(id, 'booking ID');

      const { payment_method, return_url, mobile_checkout } = req.body;
      if (!payment_method) throw new AppError('payment_method is required.', 400);

      const result = await bookingService.processPayment(id, {
        paymentMethod: payment_method,
        returnUrl: return_url,
        mobileCheckout: mobile_checkout,
      }, req.user);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  },

  async mobilePaymentReturn(req, res, next) {
    try {
      const transactionReference = req.query.tx_ref || req.query.trx_ref;
      if (typeof transactionReference !== 'string' || !transactionReference) {
        throw new AppError('transaction reference is required.', 400);
      }
      const redirectUrl = buildMobilePaymentRedirectUrl(env.chapa.mobileReturnDeepLink, transactionReference);
      res.redirect(302, redirectUrl);
    } catch (error) {
      next(error);
    }
  },

  async confirmPayment(req, res, next) {
    try {
      const result = await bookingService.confirmChapaPayment(req.query.tx_ref || req.query.trx_ref, req.user);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  },

  async paymentWebhook(req, res, next) {
    try {
      const transactionReference = req.body?.tx_ref || req.body?.trx_ref || req.body?.transaction_reference;
      const result = await bookingService.confirmChapaPayment(transactionReference);
      res.status(200).json({ status: 'success', data: result });
    } catch (error) {
      next(error);
    }
  },

  /** Cancels an existing booking. */
  async cancelBooking(req, res, next) {
    try {
      assertUUID(req.params.id, 'booking ID');
      const booking = await bookingService.cancelBooking(req.params.id, req.user);
      res.status(200).json({ status: 'success', message: 'Booking cancelled successfully.', data: { booking } });
    } catch (error) {
      next(error);
    }
  },

  /** Fetches a single booking. */
  async getBooking(req, res, next) {
    try {
      assertUUID(req.params.id, 'booking ID');
      const booking = await bookingService.getBooking(req.params.id, req.user);
      res.status(200).json({ status: 'success', data: { booking } });
    } catch (error) {
      next(error);
    }
  },

  /** Passenger's own booking history. */
  async getMyBookings(req, res, next) {
    try {
      const { page = 1, limit = 20 } = req.query;
      const result = await bookingService.getUserBookingHistory(req.user.id, {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
      });
      res.status(200).json({ status: 'success', results: result.data.length, pagination: result.pagination, data: { bookings: result.data } });
    } catch (error) {
      next(error);
    }
  },

  /** Admin / Company Admin list with filters. */
  async listBookings(req, res, next) {
    try {
      const { company_id, trip_id, passenger_id, status, page = 1, limit = 20 } = req.query;
      if (trip_id) assertUUID(trip_id, 'trip_id');
      if (passenger_id) assertUUID(passenger_id, 'passenger_id');

      const result = await bookingService.getBookingsAdmin(
        { company_id, trip_id, passenger_id, status, page: parseInt(page, 10), limit: parseInt(limit, 10) },
        req.user
      );
      res.status(200).json({ status: 'success', results: result.data.length, pagination: result.pagination, data: { bookings: result.data } });
    } catch (error) {
      next(error);
    }
  },
};
