import { verifyToken } from '../utils/security.js';
import { AppError } from '../utils/AppError.js';
import { userRepository } from '../repositories/userRepository.js';
import { companyRepository } from '../repositories/companyRepository.js';

/**
 * Authentication Gate Middleware.
 * Decrypts JWT and binds user profile context claims to active requests.
 */
export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    // 1. Check if Authorization header is set with standard Bearer schema
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Please provide a bearer token.', 401);
    }

    const token = authHeader.split(' ')[1];

    // 2. Decrypt token securely (utilizes verifyToken utility to parse/catch expirations)
    const decodedClaims = verifyToken(token);
    const user = await userRepository.findById(decodedClaims.id);
    if (!user || user.status !== 'ACTIVE') {
      throw new AppError('This account is suspended or no longer active.', 403);
    }

    const companyId = decodedClaims.companyId ?? user.company_id ?? null;
    if (companyId && ['COMPANY_ADMIN', 'DRIVER', 'INSPECTOR'].includes(user.role)) {
      const company = await companyRepository.findById(companyId);
      if (!company || company.status !== 'ACTIVE') {
        throw new AppError('Company access is suspended or awaiting approval.', 403);
      }
    }

    // 3. Hydrate request context for downstream services/controllers
    req.user = {
      id: user.id,
      role: user.role,
      passengerId: decodedClaims.passengerId ?? null, // Null if user is staff/admin
      companyId,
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
