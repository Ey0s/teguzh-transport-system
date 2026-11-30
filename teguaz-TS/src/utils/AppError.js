/**
 * Custom operational error class for standardizing error handling.
 * Inherits from built-in Error class.
 * 
 * Operational errors are expected errors (like invalid inputs, resource not found).
 * Programming/unhandled errors are unexpected bugs.
 */
export class AppError extends Error {
  /**
   * @param {string} message - Error description
   * @param {number} statusCode - HTTP status codeok
   */
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode || 500;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    
    // Mark this error as operational so we can distinguish it from unhandled system crashes
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}
