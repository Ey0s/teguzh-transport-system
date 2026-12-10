import express from 'express';
import { bookingController } from '../controllers/bookingController.js';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';
import { validate, schemas } from '../validators/index.js';

const router = express.Router();

// Admin listing (must come before /:id to avoid clash)
router.get('/',
  authenticateToken,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'COMPANY_ADMIN'),
  bookingController.listBookings);

// Passenger's own history (must come before /:id)
router.get('/my-bookings',
  authenticateToken,
  authorizeRoles('PASSENGER'),
  bookingController.getMyBookings);

router.post('/payments/webhook', bookingController.paymentWebhook);

router.get('/payments/mobile-return', bookingController.mobilePaymentReturn);

router.get('/payments/confirm',
  authenticateToken,
  authorizeRoles('PASSENGER'),
  bookingController.confirmPayment);

// Create a booking
router.post('/',
  authenticateToken,
  authorizeRoles('PASSENGER'),
  validate(schemas.booking.create),
  bookingController.createBooking);

// Single booking detail
router.get('/:id', authenticateToken, authorizeRoles('PASSENGER', 'ADMIN', 'SUPER_ADMIN', 'COMPANY_ADMIN'), bookingController.getBooking);

// Process payment
router.post('/:id/pay',
  authenticateToken,
  authorizeRoles('PASSENGER'),
  validate(schemas.booking.payment),
  bookingController.processPayment);

// Cancel
router.post('/:id/cancel', authenticateToken, authorizeRoles('PASSENGER', 'COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'), bookingController.cancelBooking);

export default router;
