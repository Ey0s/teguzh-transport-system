const sensitiveKeys = new Set(['password', 'password_hash', 'authorization', 'secret', 'token', 'otp', 'chapa_secret_key']);

function sanitize(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sanitize);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sensitiveKeys.has(key.toLowerCase()) ? '[REDACTED]' : sanitize(item)]));
}

function write(level, message, metadata = {}) {
  process.stdout.write(`${JSON.stringify({ timestamp: new Date().toISOString(), level, message, ...sanitize(metadata) })}\n`);
}

export const logger = {
  info: (message, metadata) => write('info', message, metadata),
  warn: (message, metadata) => write('warn', message, metadata),
  error: (message, metadata) => write('error', message, metadata),
};