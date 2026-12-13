import crypto from 'crypto';
import { transaction } from '../config/db.js';
import { env } from '../config/env.js';
import { bookingRepository } from '../repositories/bookingRepository.js';
import { passengerRepository } from '../repositories/passengerRepository.js';
import { tripRepository } from '../repositories/tripRepository.js';
import { paymentRepository } from '../repositories/paymentRepository.js';
import { ticketRepository } from '../repositories/ticketRepository.js';
import { ticketService } from './ticketService.js';
import { AppError } from '../utils/AppError.js';
import { assertCompanyAccess, isPaymentAmountValid } from '../utils/tenantAccess.js';
import { notificationRepository } from '../repositories/notificationRepository.js';
import { refundService } from './refundService.js';
import { ticketSmsService } from './ticketSmsService.js';
import { logger } from '../utils/logger.js';

function gatewayMessage(payload, fallback) {
  const message = payload?.message || payload?.data?.message;
  if (typeof message === 'string' && message.trim()) return message;
  if (message && typeof message === 'object') {
    return message.message || message.error || Object.values(message).filter(Boolean).join(', ') || fallback;
  }
  return fallback;
}

export const bookingService = {
  /**
   * Initiates a seat booking.
   * Transaction guards against race conditions and double bookings.
   */
  async createBooking({ userId, tripId, boardingCity, seatNumbers, paymentMethod = 'CHAPA', idempotencyKey = null }) {
    const passenger = await passengerRepository.findByUserId(userId);
    if (!passenger) throw new AppError('Passenger profile not found. Please complete profile onboarding before booking.', 404);
    return transaction(async (client) => {
      if (idempotencyKey) {
        const existing = await bookingRepository.findByIdempotencyKey(passenger.id, idempotencyKey, client);
        if (existing) return existing;
      }
      const trip = await tripRepository.findById(tripId, client);
      if (!trip) throw new AppError('Target trip does not exist.', 404);
      if (trip.trip_status === 'CANCELLED') throw new AppError('Booking failed: This trip has been cancelled by the operator.', 400);
      const normalizedBoardingCity = typeof boardingCity === 'string' && boardingCity.trim()
        ? boardingCity.trim()
        : trip.origin;
      if (!Array.isArray(seatNumbers) || seatNumbers.length < 1 || seatNumbers.length > 8) throw new AppError('Choose between 1 and 8 seats.', 400);
      if (new Set(seatNumbers).size !== seatNumbers.length || seatNumbers.some((seatNumber) => seatNumber < 1 || seatNumber > trip.capacity)) throw new AppError(`Invalid seat selection. Choose seats between 1 and ${trip.capacity}.`, 400);
      for (const seatNumber of seatNumbers) {
        if (await bookingRepository.isSeatOccupied(tripId, seatNumber, client)) throw new AppError(`Seat ${seatNumber} is already reserved. Please choose another seat.`, 409);
      }
      const booking = await bookingRepository.create({
        passenger_id: passenger.id,
        trip_id: tripId,
        seat_number: seatNumbers[0],
        boarding_city: normalizedBoardingCity,
        total_price: Number(trip.price) * seatNumbers.length,
        booking_status: 'PENDING',
        expires_at: new Date(Date.now() + env.booking.checkoutWindowMs),
        booking_reference: `TG-${crypto.randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()}`,
        idempotency_key: idempotencyKey,
      }, client);
      await bookingRepository.reserveSeats({ booking_id: booking.id, trip_id: tripId, seat_numbers: seatNumbers }, client);
      await paymentRepository.create({ booking_id: booking.id, amount: booking.total_price, currency: 'ETB', payment_method: paymentMethod, payment_status: 'PENDING' }, client);
      return booking;
    }).catch((error) => {
      if (error.code === '23505') throw new AppError('Concurrent seat booking conflict. That seat was just taken — please choose another.', 409);
      throw error;
    });
  },

  /** Initializes a Chapa checkout. Ticket issuance happens only after verification. */
  async processPayment(bookingId, { paymentMethod, returnUrl, mobileCheckout = false }, requesterUser) {
    if (paymentMethod !== 'CHAPA') throw new AppError('Only Chapa payments are supported.', 400);
    if (!env.chapa.secretKey) throw new AppError('Chapa is not configured. Set CHAPA_SECRET_KEY in the backend environment.', 503);
    if (mobileCheckout && returnUrl) throw new AppError('A mobile checkout cannot include a custom return URL.', 400);
    const claim = await transaction(async (client) => {
      const booking = await bookingRepository.findById(bookingId, client, true);
      if (!booking) throw new AppError('Booking record not found.', 404);
      if (requesterUser.role === 'PASSENGER' && booking.passenger_user_id !== requesterUser.id) throw new AppError("Access Forbidden: You cannot pay for another passenger's booking.", 403);
      if (booking.booking_status !== 'PENDING') throw new AppError(`Payment aborted: This booking is already in ${booking.booking_status} status.`, 400);
      if (booking.expires_at && new Date(booking.expires_at).getTime() <= Date.now()) throw new AppError('Payment aborted: This reservation has expired.', 410);
      const payment = await paymentRepository.findByBookingId(bookingId, client, true);
      if (!payment) throw new AppError('No pending payment ledger found for this booking.', 404);
      if (payment.payment_status === 'INITIALIZING') {
        const staleThresholdMs = 2 * 60 * 1000;
        const isStale = payment.last_initialization_at && (Date.now() - new Date(payment.last_initialization_at).getTime() > staleThresholdMs);
        if (!isStale) throw new AppError('Payment initialization is already in progress. Retry shortly.', 409);
      }
      if (['INITIATED', 'INITIALIZING', 'INITIATION_UNKNOWN'].includes(payment.payment_status) && payment.checkout_url) return { payment_status: 'INITIATED', transaction_reference: payment.transaction_reference, checkout_url: payment.checkout_url };
      const bookingTotal = Number(booking.total_price);
      if (Number(payment.amount) !== bookingTotal) {
        await paymentRepository.updateAmount(payment.id, bookingTotal, client);
        payment.amount = bookingTotal;
      }
      const transactionReference = payment.transaction_reference || `TEG-${booking.id.replaceAll('-', '').slice(0, 24)}`;
      await paymentRepository.markInitializing(payment.id, transactionReference, client);
      const nameParts = (booking.passenger_name || 'Teguzh Passenger').trim().split(/\s+/);
      const checkoutReturnUrl = mobileCheckout
        ? env.chapa.mobileReturnUrl || env.chapa.returnUrl
        : returnUrl || env.chapa.returnUrl;
      let parsedReturnUrl;
      let checkoutOrigin;
      try {
        parsedReturnUrl = new URL(checkoutReturnUrl);
        checkoutOrigin = parsedReturnUrl.origin;
      } catch {
        throw new AppError('Invalid Chapa return URL.', 400);
      }
      if (!['http:', 'https:'].includes(parsedReturnUrl.protocol)) {
        throw new AppError('Chapa return URL must use HTTP or HTTPS.', 400);
      }
      if (mobileCheckout && env.chapa.mobileReturnUrl && parsedReturnUrl.protocol !== 'https:') {
        throw new AppError('MOBILE_PAYMENT_RETURN_URL must use HTTPS.', 400);
      }
      const isLocalDevelopmentOrigin = env.nodeEnv !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(checkoutOrigin);
      if (returnUrl && !env.corsOrigins.includes(checkoutOrigin) && !isLocalDevelopmentOrigin) throw new AppError('The payment return URL is not an allowed frontend origin.', 400);
      return { payment, booking, transactionReference, checkoutReturnUrl, nameParts };
    });
    if (claim.checkout_url) return claim;

    // Before (re-)initializing, check whether Chapa already accepted a previous
    // attempt for this tx_ref (handles the INITIATION_UNKNOWN / timeout recovery
    // case where the provider created the transaction but we never got the response).
    if (claim.payment.payment_status === 'INITIATION_UNKNOWN' && claim.payment.transaction_reference) {
      try {
        const verifyResponse = await fetch(`${env.chapa.baseUrl}/transaction/verify/${encodeURIComponent(claim.payment.transaction_reference)}`, {
          headers: { Authorization: `Bearer ${env.chapa.secretKey}` },
          signal: AbortSignal.timeout(env.chapa.timeoutMs || 10000),
        });
        const verifyPayload = await verifyResponse.json().catch(() => ({}));
        const verifyStatus = String(verifyPayload.data?.status || '').toUpperCase();
        const checkoutUrl = verifyPayload.data?.checkout_url || null;

        if (verifyResponse.ok && String(verifyPayload.status || '').toLowerCase() === 'success') {
          if (['SUCCESS', 'COMPLETED', 'PAID'].includes(verifyStatus)) {
            // Provider already completed the payment — hand off to confirmChapaPayment
            // so the booking/ticket pipeline runs correctly.
            await paymentRepository.addAudit({
              payment_id: claim.payment.id,
              event_type: 'RECONCILIATION_RECOVERED_COMPLETED',
              provider_reference: claim.payment.transaction_reference,
              payload: verifyPayload,
            });
            return bookingService.confirmChapaPayment(claim.payment.transaction_reference, requesterUser);
          }
          if (checkoutUrl) {
            // Provider already has a checkout URL — restore it and return, no
            // new initialization needed.
            await transaction(async (client) => {
              await paymentRepository.markInitialized(claim.payment.id, checkoutUrl, client);
              await paymentRepository.addAudit({
                payment_id: claim.payment.id,
                event_type: 'RECONCILIATION_RECOVERED_CHECKOUT_URL',
                provider_reference: claim.payment.transaction_reference,
                payload: verifyPayload,
              }, client);
            });
            return { payment_status: 'INITIATED', transaction_reference: claim.payment.transaction_reference, checkout_url: checkoutUrl };
          }
        }
        // Verification returned a non-success / not-found response — safe to
        // proceed with a fresh initialization attempt below.
        await paymentRepository.addAudit({
          payment_id: claim.payment.id,
          event_type: 'RECONCILIATION_VERIFY_NOT_FOUND',
          provider_reference: claim.payment.transaction_reference,
          payload: { status: verifyPayload.status, data_status: verifyStatus },
        });
      } catch (_verifyError) {
        // Verification request itself failed — fall through to initialize; the
        // Idempotency-Key on the init request keeps it safe.
      }
    }

    let chapaPayload;
    try {
      const chapaResponse = await fetch(`${env.chapa.baseUrl}/transaction/initialize`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.chapa.secretKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `payment-${claim.payment.id}` },
        body: JSON.stringify({ amount: String(claim.payment.amount), currency: 'ETB', email: claim.booking.passenger_email, first_name: claim.nameParts[0], last_name: claim.nameParts.slice(1).join(' ') || 'Passenger', tx_ref: claim.transactionReference, return_url: `${claim.checkoutReturnUrl}${claim.checkoutReturnUrl.includes('?') ? '&' : '?'}tx_ref=${encodeURIComponent(claim.transactionReference)}`, callback_url: env.chapa.callbackUrl, customization: { title: 'Teguzh Payment', description: `Seat ${claim.booking.seat_number}` } }),
        signal: AbortSignal.timeout(env.chapa.timeoutMs || 10000),
      });
      chapaPayload = await chapaResponse.json().catch(() => ({}));
      if (!chapaResponse.ok || chapaPayload.status !== 'success' || !chapaPayload.data?.checkout_url) throw new AppError(gatewayMessage(chapaPayload, 'Chapa could not initialize this payment.'), 502);
    } catch (error) {
      const isTimeout = error.name === 'TimeoutError' || error.name === 'AbortError';
      await transaction(async (client) => {
        await paymentRepository.markInitializationUnknown(claim.payment.id, client);
        await paymentRepository.addAudit({
          payment_id: claim.payment.id,
          event_type: isTimeout ? 'INITIALIZATION_TIMEOUT' : 'INITIALIZATION_UNKNOWN',
          provider_reference: claim.transactionReference,
          payload: { message: error.message, is_timeout: isTimeout },
        }, client);
      });
      throw isTimeout ? new AppError('Payment initialization request timed out. Please retry shortly.', 504) : error;
    }

    await transaction(async (client) => {
      await paymentRepository.markInitialized(claim.payment.id, chapaPayload.data.checkout_url, client);
      await paymentRepository.addAudit({ payment_id: claim.payment.id, event_type: 'INITIALIZED', provider_reference: claim.transactionReference, amount: claim.payment.amount, currency: claim.payment.currency, payload: chapaPayload }, client);
    });
    return { payment_status: 'INITIATED', transaction_reference: claim.transactionReference, checkout_url: chapaPayload.data.checkout_url };
  },

  async confirmChapaPayment(transactionReference, requesterUser = null) {
    if (!env.chapa.secretKey) throw new AppError('Chapa is not configured.', 503);
    if (!transactionReference) throw new AppError('transaction reference is required.', 400);
    const payment = await paymentRepository.findByTransactionReference(transactionReference);
    if (!payment) throw new AppError('Payment transaction not found.', 404);
    const booking = await bookingRepository.findById(payment.booking_id);
    if (!booking) throw new AppError('Booking record not found.', 404);
    if (requesterUser?.role === 'PASSENGER' && booking.passenger_user_id !== requesterUser.id) throw new AppError('Access Forbidden: You cannot confirm another passenger payment.', 403);
    if (requesterUser?.role === 'COMPANY_ADMIN') assertCompanyAccess(booking.company_id, requesterUser, 'payment');

    let verifyResponse;
    let verifyPayload;
    try {
      verifyResponse = await fetch(`${env.chapa.baseUrl}/transaction/verify/${encodeURIComponent(transactionReference)}`, {
        headers: { Authorization: `Bearer ${env.chapa.secretKey}` },
        signal: AbortSignal.timeout(env.chapa.timeoutMs || 10000),
      });
      verifyPayload = await verifyResponse.json().catch(() => ({}));
    } catch (error) {
      const isTimeout = error.name === 'TimeoutError' || error.name === 'AbortError';
      await paymentRepository.addAudit({
        payment_id: payment.id,
        event_type: isTimeout ? 'VERIFICATION_TIMEOUT' : 'VERIFICATION_ERROR',
        provider_reference: transactionReference,
        payload: { message: error.message, is_timeout: isTimeout },
      });
      throw isTimeout ? new AppError('Payment verification request timed out. Status will reconcile automatically.', 504) : error;
    }

    const gatewayStatus = String(
      verifyPayload.data?.status
      || verifyPayload.data?.payment_status
      || verifyPayload.status
      || verifyPayload.payment_status
      || ''
    ).toUpperCase();
    const gatewayAmount = Number(verifyPayload.data?.amount ?? verifyPayload.amount);
    const gatewayCurrency = String(verifyPayload.data?.currency || verifyPayload.currency || '').toUpperCase();
    const gatewayTxRef = String(
      verifyPayload.data?.tx_ref
      || verifyPayload.data?.transaction_reference
      || verifyPayload.tx_ref
      || verifyPayload.transaction_reference
      || ''
    );

    // Chapa's verify response does not always echo the original tx_ref. The
    // request was already made against the ledger's transaction reference, so
    // only reject an explicitly returned, different reference.
    if (gatewayTxRef && gatewayTxRef !== transactionReference) {
      await paymentRepository.updateStatus(payment.id, { payment_status: 'PAYMENT_EXCEPTION' });
      await paymentRepository.addAudit({
        payment_id: payment.id,
        event_type: 'TRANSACTION_REFERENCE_MISMATCH',
        provider_reference: transactionReference,
        provider_status: gatewayStatus,
        amount: gatewayAmount,
        currency: gatewayCurrency,
        payload: { expected_reference: transactionReference, returned_reference: gatewayTxRef, ...verifyPayload },
      });
      throw new AppError('Payment exception: provider transaction reference does not match the requested booking.', 409);
    }

    if (gatewayStatus === 'SUCCESS' && !isPaymentAmountValid(payment.amount, gatewayAmount, payment.currency, gatewayCurrency)) {
      await paymentRepository.updateStatus(payment.id, { payment_status: 'PAYMENT_EXCEPTION' });
      await paymentRepository.addAudit({ payment_id: payment.id, event_type: 'AMOUNT_OR_CURRENCY_MISMATCH', provider_reference: transactionReference, provider_status: gatewayStatus, amount: gatewayAmount, currency: gatewayCurrency, payload: verifyPayload });
      throw new AppError('Payment exception: provider amount or currency does not match the booking.', 409);
    }
    if (verifyResponse.ok && ['FAILED', 'CANCELLED', 'CANCELED', 'FAILED/CANCELLED'].includes(gatewayStatus)) {
      return transaction(async (client) => {
        const lockedPayment = await paymentRepository.findByTransactionReference(transactionReference, client, true);
        if (!lockedPayment) throw new AppError('Payment transaction not found.', 404);
        const lockedBooking = await bookingRepository.findById(lockedPayment.booking_id, client, true);
        if (!lockedBooking) throw new AppError('Booking record not found.', 404);

        if (['COMPLETED', 'REFUND_PENDING', 'REFUNDED', 'PAYMENT_EXCEPTION'].includes(lockedPayment.payment_status)) {
          return {
            payment_status: lockedPayment.payment_status,
            booking_status: lockedBooking.booking_status,
            transaction_reference: transactionReference,
          };
        }

        await paymentRepository.updateStatus(lockedPayment.id, {
          payment_status: 'FAILED',
          transaction_reference: transactionReference,
        }, client);
        await paymentRepository.addAudit({
          payment_id: lockedPayment.id,
          event_type: 'VERIFICATION_FAILED',
          provider_reference: transactionReference,
          provider_status: gatewayStatus,
          payload: verifyPayload,
        }, client);

        let bookingStatus = lockedBooking.booking_status;
        if (bookingStatus === 'PENDING') {
          await bookingRepository.updateStatus(lockedBooking.id, 'CANCELLED', client);
          await bookingRepository.releaseSeats(lockedBooking.id, client);
          bookingStatus = 'CANCELLED';
        }

        return {
          payment_status: 'FAILED',
          booking_status: bookingStatus,
          transaction_reference: transactionReference,
        };
      });
    }
    if (!verifyResponse.ok || !['SUCCESS', 'COMPLETED', 'PAID'].includes(gatewayStatus)) {
      await paymentRepository.addAudit({ payment_id: payment.id, event_type: 'VERIFICATION_PENDING', provider_reference: transactionReference, provider_status: gatewayStatus, payload: verifyPayload });
      return { payment_status: gatewayStatus || 'PENDING', transaction_reference: transactionReference };
    }
    const result = await transaction(async (client) => {
      const lockedPayment = await paymentRepository.findByTransactionReference(transactionReference, client, true);
      const lockedBooking = await bookingRepository.findById(payment.booking_id, client, true);
      if (lockedBooking.booking_status === 'CANCELLED') {
        await paymentRepository.updateStatus(lockedPayment.id, { payment_status: 'REFUND_PENDING', transaction_reference: transactionReference }, client);
        await paymentRepository.addAudit({ payment_id: lockedPayment.id, event_type: 'PAYMENT_AFTER_CANCELLATION', provider_reference: transactionReference, provider_status: gatewayStatus, amount: gatewayAmount, currency: gatewayCurrency, payload: verifyPayload }, client);
        const refund = await refundService.createForPayment(lockedPayment, lockedBooking.id, client);
        return {
          outcome: 'PAYMENT_AFTER_CANCELLATION',
          message: 'Payment exception: this booking was cancelled before payment confirmation. Refund reconciliation has started.',
          refund,
        };
      }
      const isExpired = lockedBooking.booking_status === 'EXPIRED' || (lockedBooking.expires_at && new Date(lockedBooking.expires_at).getTime() <= Date.now() && lockedBooking.booking_status === 'PENDING');
      if (isExpired) {
        if (lockedBooking.booking_status === 'PENDING') {
          await bookingRepository.updateStatus(lockedBooking.id, 'EXPIRED', client);
          await bookingRepository.releaseSeats(lockedBooking.id, client);
        }
        await paymentRepository.updateStatus(lockedPayment.id, { payment_status: 'REFUND_PENDING', transaction_reference: transactionReference }, client);
        await paymentRepository.addAudit({ payment_id: lockedPayment.id, event_type: 'PAYMENT_AFTER_EXPIRATION', provider_reference: transactionReference, provider_status: gatewayStatus, amount: gatewayAmount, currency: gatewayCurrency, payload: verifyPayload }, client);
        const refund = await refundService.createForPayment(lockedPayment, lockedBooking.id, client);
        return {
          outcome: 'PAYMENT_AFTER_EXPIRATION',
          message: 'Payment exception: this reservation expired before payment confirmation. Refund reconciliation has started.',
          refund,
        };
      }
      const existingTicket = await ticketRepository.findByBookingId(lockedBooking.id, client);
      if (lockedPayment.payment_status === 'COMPLETED' || existingTicket) return { payment_status: 'COMPLETED', transaction_reference: transactionReference, ticket: existingTicket };
      await paymentRepository.updateStatus(lockedPayment.id, { payment_status: 'COMPLETED', transaction_reference: transactionReference }, client);
      await paymentRepository.addAudit({ payment_id: lockedPayment.id, event_type: 'VERIFIED', provider_reference: transactionReference, provider_status: gatewayStatus, amount: gatewayAmount, currency: gatewayCurrency, payload: verifyPayload }, client);
      await bookingRepository.updateStatus(lockedBooking.id, 'CONFIRMED', client);
      const ticket = await ticketService.issueTicket({ booking_id: lockedBooking.id }, client);
      return {
        message: 'Payment completed successfully. Boarding ticket issued!',
        payment_status: 'COMPLETED',
        transaction_reference: transactionReference,
        ticket,
        notification: {
          user_id: lockedBooking.passenger_user_id,
          booking_id: lockedBooking.id,
          booking_reference: lockedBooking.booking_reference || lockedBooking.id,
          passenger_phone: lockedBooking.passenger_phone,
          ticket_number: ticket.ticket_number,
          origin: lockedBooking.origin,
          destination: lockedBooking.destination,
          trip_date: lockedBooking.trip_date,
          departure_time: lockedBooking.departure_time,
          seat_numbers: lockedBooking.seat_numbers,
          seat_number: lockedBooking.seat_number,
          boarding_city: lockedBooking.boarding_city,
          total_price: lockedBooking.total_price,
        },
      };
    });

    if (result?.outcome === 'PAYMENT_AFTER_CANCELLATION' || result?.outcome === 'PAYMENT_AFTER_EXPIRATION') {
      throw new AppError(result.message, 409);
    }
    if (result?.payment_status === 'COMPLETED' && result.notification) {
      try {
        await notificationRepository.createOrSkip({
          user_id: result.notification.user_id,
          title: 'Payment confirmed',
          message: `Booking ${result.notification.booking_reference} is confirmed. Your ticket is ready.`,
          type: 'BOOKING_CONFIRMED',
          idempotency_key: `booking-confirmed-${result.notification.booking_id}`,
        });
      } catch (error) {
        logger.error('Payment confirmation notification failed', {
          booking_id: result.notification.booking_id,
          name: error.name,
          code: error.code,
          message: error.message,
        });
      }
      try {
        await ticketSmsService.sendConfirmedTicketSms(result.notification);
      } catch (error) {
        logger.error('Confirmed ticket SMS could not be sent', {
          booking_id: result.notification.booking_id,
          name: error.name,
          code: error.code,
          message: error.message,
        });
      }
      delete result.notification;
    }
    return result;
  },

  /**
   * Cancels a booking.
   * All checks and updates are inside a single transaction — no TOCTOU window.
   */
  async cancelBooking(bookingId, requesterUser) {
    const cancellation = await transaction(async (client) => {
      // Fetch inside transaction so status can't change between read and update
      const booking = await bookingRepository.findById(bookingId, client);
      if (!booking) throw new AppError('Booking not found.', 404);

      if (requesterUser.role === 'PASSENGER' && booking.passenger_user_id !== requesterUser.id) {
        throw new AppError('Forbidden: You can only cancel your own bookings.', 403);
      }
      if (requesterUser.role === 'COMPANY_ADMIN' && booking.company_id !== requesterUser.companyId) throw new AppError('Forbidden: This booking belongs to another company.', 403);
      if (booking.booking_status === 'CANCELLED') {
        throw new AppError('This booking is already cancelled.', 400);
      }
      if (!['PENDING', 'CONFIRMED'].includes(booking.booking_status)) {
        throw new AppError('This booking can no longer be cancelled.', 400);
      }
      if (['EN_ROUTE', 'COMPLETED'].includes(booking.trip_status)) {
        throw new AppError('You cannot cancel a trip that has started or finished.', 400);
      }

      const updatedBooking = await bookingRepository.updateStatus(bookingId, 'CANCELLED', client);
      await bookingRepository.releaseSeats(bookingId, client);

      const ticket = await ticketRepository.findByBookingId(bookingId, client);
      if (ticket) await ticketRepository.updateStatus(ticket.id, 'CANCELLED', client);

      const payment = await paymentRepository.findByBookingId(bookingId, client);
      if (payment && payment.payment_status === 'COMPLETED') {
        await paymentRepository.updateStatus(payment.id, { payment_status: 'REFUND_PENDING' }, client);
        await paymentRepository.addAudit({ payment_id: payment.id, event_type: 'REFUND_REQUESTED', provider_reference: payment.transaction_reference, amount: payment.amount, currency: payment.currency }, client);
        const refund = await refundService.createForPayment(payment, bookingId, client);
        return { booking: updatedBooking, payment, refund };
      }

      return { booking: updatedBooking, payment: null, refund: null };
    });
    if (cancellation.refund) await refundService.process(cancellation.refund.id);
    return cancellation.booking;
  },

  /** Retrieves a single booking with ownership check. */
  async getBooking(id, requesterUser) {
    const booking = await bookingRepository.findById(id);
    if (!booking) throw new AppError('Booking record not found.', 404);
    if (requesterUser.role === 'PASSENGER' && booking.passenger_user_id !== requesterUser.id) {
      throw new AppError('Access Forbidden: You are not authorized to view this booking.', 403);
    }
    if (requesterUser.role === 'COMPANY_ADMIN') assertCompanyAccess(booking.company_id, requesterUser, 'booking');
    return booking;
  },

  /** Passenger booking history with pagination. */
  async getUserBookingHistory(userId, pagination = {}) {
    const passenger = await passengerRepository.findByUserId(userId);
    if (!passenger) return { data: [], pagination: { total: 0, page: 1, limit: 20, pages: 0 } };
    return bookingRepository.findByPassengerIdPaginated(passenger.id, pagination);
  },

  /** Admin search with optional filters and pagination. */
  async getBookingsAdmin(filters, requesterUser) {
    if (requesterUser.role === 'COMPANY_ADMIN') {
      filters.company_id = requesterUser.companyId;
    }
    return bookingRepository.findAllPaginated(filters);
  },
};
