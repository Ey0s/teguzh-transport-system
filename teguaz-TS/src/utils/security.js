import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

/**
 * Hashes a plaintext password using bcryptjs with 12 salt rounds.
 * 
 * @param {string} password - Raw plaintext password
 * @returns {Promise<string>} Securely hashed password
 */
export const hashPassword = async (password) => {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
};

/**
 * Compares a plaintext password against a stored hash.
 * 
 * @param {string} password - Raw plaintext password
 * @param {string} hash - Secure password hash from the database
 * @returns {Promise<boolean>} Match verification state
 */
export const comparePassword = async (password, hash) => {
  return bcrypt.compare(password, hash);
};

/**
 * Generates a stateless signed JSON Web Token (JWT).
 * 
 * @param {Object} payload - Data claims to encode (e.g., { id, role })
 * @returns {string} Signed JWT
 */
export const generateToken = (payload) => {
  return jwt.sign(payload, env.jwt.secret, {
    expiresIn: env.jwt.expiresIn,
  });
};

/**
 * Cryptographically verifies a JWT signature and decodes its payload.
 * Throws a custom operational AppError if the token is invalid or expired.
 * 
 * @param {string} token - Signed JWT string
 * @returns {Object} Decoded payload claims
 */
export const verifyToken = (token) => {
  try {
    return jwt.verify(token, env.jwt.secret);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AppError('Your session has expired. Please log in again.', 401);
    }
    throw new AppError('Invalid authentication token. Access denied.', 401);
  }
};
