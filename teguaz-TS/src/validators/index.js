/**
 * Centralised Zod validation schemas and a reusable middleware factory.
 * Usage:
 *   import { validate, schemas } from '../validators/index.js';
 *   router.post('/signup', validate(schemas.auth.signup), authController.signup);
 */
import { z } from 'zod';
import { AppError } from '../utils/AppError.js';

// ── Reusable primitives ────────────────────────────────────────────────
const uuid = z.string().uuid('Invalid UUID format');
const email = z
  .string({ required_error: 'Email is required' })
  .email('Must be a valid email address')
  .transform(v => v.toLowerCase().trim());
const phone = z
  .string({ required_error: 'Phone is required' })
  .min(7, 'Phone must be at least 7 characters')
  .max(20, 'Phone must be at most 20 characters')
  .regex(/^\+?[\d\s\-().]+$/, 'Phone number contains invalid characters');
const password = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .refine(v => !isNaN(Date.parse(v)), 'Date must be a valid calendar date');

// ── Auth ───────────────────────────────────────────────────────────────
const authSignup = z.object({
  full_name: z.string({ required_error: 'full_name is required' }).min(2).max(100).trim(),
  email,
  phone,
  password,
});

const authLogin = z.object({
  email: email.optional(),
  phone: phone.optional(),
  password: z.string({ required_error: 'Password is required' }).min(1),
}).refine(({ email: loginEmail, phone: loginPhone }) => loginEmail || loginPhone, {
  message: 'Email or phone number is required',
  path: ['email'],
});
const authChangePassword = z.object({ current_password: z.string().min(1), new_password: password });

const authSendPhoneVerification = z.object({
  phone: phone.optional(),
});

const authVerifyPhone = z.object({
  otp: z.string({ required_error: 'OTP is required' }).regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

const authVerifyPendingRegistration = z.object({
  registration_token: z.string().min(20),
  otp: z.string({ required_error: 'OTP is required' }).regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

const authResendPendingRegistration = z.object({
  registration_token: z.string().min(20),
});

// ── Booking ────────────────────────────────────────────────────────────
const bookingCreate = z.object({
  trip_id:        uuid,
  boarding_city:  z.preprocess(
    (value) => typeof value === 'string' && !value.trim() ? undefined : value,
    z.string().trim().min(2).max(150).optional(),
  ),
  seat_number:    z.number().int().min(1).optional(),
  seat_numbers:   z.array(z.number().int().min(1)).min(1).max(8).optional(),
  payment_method: z.enum(['CHAPA']).optional(),
}).refine((value) => value.seat_number || value.seat_numbers?.length, { message: 'Select at least one seat.', path: ['seat_numbers'] });

const bookingPayment = z.object({
  payment_method: z.enum(['CHAPA']),
  return_url: z.string().url().optional(),
  mobile_checkout: z.boolean().optional(),
});

const feedbackCreate = z.object({ trip_id: uuid, rating: z.number().int().min(1).max(5), message: z.string().max(2000).optional() });
const supportCreate = z.object({
  subject: z.string().min(3).max(150).trim(),
  description: z.string().min(5).max(5000).trim(),
  booking_id: uuid.optional(),
  company_id: uuid.optional(),
});
const supportStatus = z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']) });
const supportAssignCompany = z.object({ company_id: uuid });

const bookingIdempotencyKey = z.string().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/);

// ── Fleet ──────────────────────────────────────────────────────────────
const fleetBusCreate = z.object({
  plate_number:     z.string().min(2).max(30).trim().transform(v => v.toUpperCase()),
  bus_type:         z.string().min(2).max(50).trim(),
  capacity:         z.number({ invalid_type_error: 'capacity must be a number' }).int().min(1).max(500),
  manufacture_year: z.number().int().min(1900).max(new Date().getFullYear() + 1).optional().nullable(),
});

const fleetDriverCreate = z.object({
  full_name:      z.string().min(2).max(100).trim(),
  email,
  phone,
  password,
  license_number: z.string().min(3).max(100).trim(),
  license_expiry: isoDate,
});

const fleetStaffCreate = z.object({
  full_name:  z.string().min(2).max(100).trim(),
  email,
  phone,
  password,
  role:       z.enum(['COMPANY_ADMIN', 'INSPECTOR']),
  company_id: uuid.optional(),   // required for SUPER_ADMIN, ignored for COMPANY_ADMIN (taken from JWT)
});

// ── Schedule ───────────────────────────────────────────────────────────
const timeString = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Must be a valid time (HH:MM or HH:MM:SS)');

const scheduleCreate = z.object({
  route_id:        uuid,
  departure_time:  timeString,
  arrival_time:    timeString,
  price:           z.number().positive('Price must be positive'),
}).refine(
  ({ departure_time, arrival_time }) => arrival_time !== departure_time,
  { message: 'arrival_time must be different from departure_time', path: ['arrival_time'] }
);

// ── Trip ───────────────────────────────────────────────────────────────
const tripDispatch = z.object({
  schedule_id: uuid,
  bus_id:      uuid,
  driver_id:   uuid,
  inspector_id: uuid,
  date:        isoDate,
});

const tripMetrics = z.object({
  trip_status:        z.enum(['SCHEDULED', 'EN_ROUTE', 'COMPLETED', 'CANCELLED', 'DELAYED']).optional(),
  actual_departure:   z.string().datetime({ offset: true }).optional(),
  actual_arrival:     z.string().datetime({ offset: true }).optional(),
  current_latitude:   z.number().min(-90).max(90).optional(),
  current_longitude:  z.number().min(-180).max(180).optional(),
  current_speed:      z.number().min(0).max(300).optional(),
});

// ── Company ────────────────────────────────────────────────────────────
const companyOnboard = z.object({
  company_name:    z.string().min(2).max(150).trim(),
  email,
  phone,
  address:         z.string().max(500).optional(),
  license_number:  z.string().min(3).max(50).trim(),
  license_document: z.string().regex(/^data:image\/(jpeg|png|webp);base64,/, 'Business license must be a JPEG, PNG, or WebP image.').max(10000000).optional(),
});

// ── Middleware factory ─────────────────────────────────────────────────
/**
 * Returns an Express middleware that validates req.body against a Zod schema.
 * On failure, throws an AppError with the first validation message.
 */
export function validate(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const msg = result.error.issues?.[0]?.message || 'Validation failed';
      return next(new AppError(msg, 400));
    }
    req.body = result.data; // use parsed / transformed values
    next();
  };
}

export const schemas = {
  auth: { signup: authSignup, login: authLogin, changePassword: authChangePassword, sendPhoneVerification: authSendPhoneVerification, verifyPhone: authVerifyPhone, verifyPendingRegistration: authVerifyPendingRegistration, resendPendingRegistration: authResendPendingRegistration },
  booking: { create: bookingCreate, payment: bookingPayment, idempotencyKey: bookingIdempotencyKey },
  feedback: { create: feedbackCreate },
  support: { create: supportCreate, status: supportStatus, assignCompany: supportAssignCompany },
  fleet: { bus: fleetBusCreate, driver: fleetDriverCreate, staff: fleetStaffCreate },
  schedule: { create: scheduleCreate },
  trip: { dispatch: tripDispatch, metrics: tripMetrics },
  company: { onboard: companyOnboard },
};
