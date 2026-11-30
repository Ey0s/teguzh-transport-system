import { AppError } from '../utils/AppError.js';

/**
 * Role Authorization Filter Middleware Factory.
 * RESTRICTS route access to specified roles only.
 * 
 * @param {...string} allowedRoles - List of authorized roles (e.g., 'ADMIN', 'SUPER_ADMIN')
 * @returns {Function} Express middleware handler
 */
export const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    // 1. Check if auth context is loaded (failsafe check)
    if (!req.user) {
      return next(new AppError('Authentication context missing. Please ensure authenticateToken is called first.', 500));
    }

    // 2. Validate user's role against permissions matrix whitelist
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Access Denied: You do not have permission to perform this action.', 403));
    }

    next();
  };
};
