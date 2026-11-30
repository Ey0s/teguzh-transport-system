import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import compression from 'compression';
import morgan from 'morgan';
import { env } from './config/env.js';
import { AppError } from './utils/AppError.js';
import { errorMiddleware } from './middlewares/errorMiddleware.js';
import pool from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import companyRoutes from './routes/companyRoutes.js';
import fleetRoutes from './routes/fleetRoutes.js';
import routeRouters from './routes/routeRoutes.js';
import scheduleRouters from './routes/scheduleRoutes.js';
import tripRoutes from './routes/tripRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import ticketRoutes from './routes/ticketRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import supportRoutes from './routes/supportRoutes.js';
import crypto from 'crypto';

const app = express();

app.use((req, res, next) => {
  req.id = req.get('X-Request-Id') || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

// 1. SECURITY HEADERS (helmet first — sets X-Content-Type-Options, HSTS, X-Frame-Options, etc.)
app.use(helmet());

// 2. RESPONSE COMPRESSION
app.use(compression());

// 3. HTTP ACCESS LOGGING
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

// 4. CORS — allow only configured frontend origins
if (env.nodeEnv === 'production' && env.corsOrigins.length === 0) {
  throw new Error('CORS_ORIGIN or CORS_ORIGINS must be explicitly set in production.');
}
app.use(cors({
  origin: (requestOrigin, callback) => {
    // Development (Expo LAN) – allow any origin
    if (env.nodeEnv !== 'production') {
      return callback(null, true);
    }
    // Production – strict whitelist
    if (!requestOrigin) {
      return callback(null, true);
    }
    if (env.corsOrigins.includes(requestOrigin)) {
      return callback(null, true);
    }
    return callback(new AppError('Origin is not allowed by CORS.', 403));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
}));

// 5. BODY PARSER — 10mb supports the current controlled license upload limit.
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 6. RATE LIMITING
// Strict limiter for authentication endpoints (brute-force protection)
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: env.nodeEnv === 'production' ? 20 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'fail', message: 'Too many requests. Please try again after 15 minutes.' },
});

// General limiter for all other API routes
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'production' ? 200 : 10000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'fail', message: 'Too many requests. Please slow down.' },
});
app.use('/api/', apiLimiter);

// 7. BASE HEALTH CHECK ROUTE (includes DB ping)
app.get(['/health', '/api/v1/health'], async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({
      status: 'success',
      message: 'Teguzh (ተጓዥ) Smart Public Bus Transportation API is running healthy.',
      database: 'connected',
      timestamp: new Date().toISOString(),
      env: env.nodeEnv,
    });
  } catch {
    res.status(503).json({
      status: 'error',
      message: 'Database is unreachable.',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
});

// 8. MOUNT ROUTE MODULES
app.use('/api/v1/auth', authLimiter, authRoutes);
app.use('/api/v1/companies', companyRoutes);
app.use('/api/v1/fleet', fleetRoutes);
app.use('/api/v1/routes', routeRouters);
app.use('/api/v1/schedules', scheduleRouters);
app.use('/api/v1/trips', tripRoutes);
app.use('/api/v1/bookings', bookingRoutes);
app.use('/api/v1/tickets', ticketRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/feedback', feedbackRoutes);
app.use('/api/v1/support', supportRoutes);

// 9. HANDLER FOR UNMATCHED ROUTES (404)
// Best Practice: Using an un-routed app.use middleware as a fallback handler.
// This is faster and avoids path-to-regexp parsing issues in Express 5.
app.use((req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});

// 10. GLOBAL ERROR MIDDLEWARE
app.use(errorMiddleware);

export default app;
