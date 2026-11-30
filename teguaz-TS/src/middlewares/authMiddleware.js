import { verifyToken } from '../utils/security.js';
import { AppError } from '../utils/AppError.js';

/**
 * Authentication Gate Middleware.
 * Decrypts JWT and binds user profile context claims to active requests.
 */
export const authenticateToken = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    // 1. Check if Authorization header is set with standard Bearer schema
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Please provide a bearer token.', 401);
    }

    const token = authHeader.split(' ')[1];

    // 2. Decrypt token securely (utilizes verifyToken utility to parse/catch expirations)
    const decodedClaims = verifyToken(token);

    // 3. Hydrate request context for downstream services/controllers
    req.user = {
      id: decodedClaims.id,
      role: decodedClaims.role,
      passengerId: decodedClaims.passengerId ?? null, // Null if user is staff/admin
      companyId: decodedClaims.companyId ?? null,
      driverId: decodedClaims.driverId ?? null,
    };

    if (decodedClaims.passwordChangeRequired && !req.path.endsWith('/change-password')) {
      throw new AppError('Password change required before using this account.', 403);
    }

    next();
  } catch (error) {
    next(error); // Forwards token mismatch errors immediately to global handler
  }
};

/**
 * Hydrates an authenticated user when a bearer token is supplied, while
 * preserving public access for requests without credentials.
 */
export const optionalAuthenticateToken = (req, res, next) => {
  if (!req.headers.authorization) return next();
  return authenticateToken(req, res, next);
};
