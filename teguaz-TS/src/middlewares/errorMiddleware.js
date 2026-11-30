import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const sendDevError = (err, res) => {
  res.status(err.statusCode).json({
    status: err.status,
    error: err,
    message: err.message,
    stack: err.stack,
  });
};

const sendProdError = (err, req, res) => {
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
    });
  }
  // Programming / unknown errors — log internally, don't leak details
  logger.error('Unhandled request error', { request_id: req.id, name: err.name, code: err.code, message: err.message, stack: err.stack });
  res.status(500).json({
    status: 'error',
    message: 'An unexpected error occurred. Please try again later.',
  });
};

/**
 * Global Express error handling middleware.
 * Normalises JWT errors, pg constraint violations, and UUID parse errors into clean API responses.
 */
export const errorMiddleware = (err, req, res, next) => {
  // ── JWT errors ────────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError') {
    err.statusCode = 401;
    err.status = 'fail';
    err.message = 'Invalid authentication token. Please log in again.';
    err.isOperational = true;
  }
  if (err.name === 'TokenExpiredError') {
    err.statusCode = 401;
    err.status = 'fail';
    err.message = 'Your session has expired. Please log in again.';
    err.isOperational = true;
  }

  // ── PostgreSQL errors ─────────────────────────────────────────────────
  // 23505: unique constraint violation (duplicate email, plate number, etc.)
  if (err.code === '23505') {
    err.statusCode = 409;
    err.status = 'fail';
    err.message = 'A record with these details already exists.';
    err.isOperational = true;
  }

  // 23503: foreign key violation (referenced resource does not exist)
  if (err.code === '23503') {
    err.statusCode = 400;
    err.status = 'fail';
    err.message = 'Referenced resource does not exist.';
    err.isOperational = true;
  }

  // 23502: not-null constraint violation (required field missing at DB level)
  if (err.code === '23502') {
    err.statusCode = 400;
    err.status = 'fail';
    err.message = 'A required field is missing.';
    err.isOperational = true;
  }

  // 23514: check constraint violation (e.g. invalid rating value)
  if (err.code === '23514') {
    err.statusCode = 400;
    err.status = 'fail';
    err.message = 'A field value is outside the allowed range.';
    err.isOperational = true;
  }

  // 22P02: invalid input syntax (e.g. non-UUID string sent to a UUID param)
  if (err.code === '22P02') {
    err.statusCode = 400;
    err.status = 'fail';
    err.message = 'Invalid ID format. Please provide a valid UUID.';
    err.isOperational = true;
  }

  err.statusCode = err.statusCode || 500;
  err.status     = err.status     || 'error';

  if (env.nodeEnv === 'development') {
    sendDevError(err, res);
  } else {
    sendProdError(err, req, res);
  }
};
