import dotenv from 'dotenv';

dotenv.config();

/**
 * Fail-fast: validate all required environment variables before the server starts.
 */
const requiredEnvVars = ['JWT_SECRET', 'DB_NAME', 'DB_HOST', 'DB_USER', 'DB_PASSWORD'];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.error(`❌ CRITICAL CONFIG ERROR: Environment variable "${envVar}" is missing.`);
    process.exit(1);
  }
}

// JWT_SECRET must be at least 32 characters to resist brute-force attacks
if ((process.env.JWT_SECRET || '').length < 32) {
  console.error('❌ CRITICAL CONFIG ERROR: JWT_SECRET must be at least 32 characters long.');
  process.exit(1);
}

if (process.env.NODE_ENV === 'production' && (process.env.SMS_PROVIDER || 'console') === 'console') {
  console.error('CRITICAL CONFIG ERROR: SMS_PROVIDER=console is development-only and cannot run in production.');
  process.exit(1);
}

if (process.env.NODE_ENV === 'production' && !process.env.CHAPA_SECRET_KEY) {
  console.error('CRITICAL CONFIG ERROR: CHAPA_SECRET_KEY is required in production.');
  process.exit(1);
}

export const env = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  db: {
    user:     process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host:     process.env.DB_HOST,
    port:     parseInt(process.env.DB_PORT || '5432', 10),
    name:     process.env.DB_NAME,
    ssl:      process.env.DB_SSL === 'true',
    sslRejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false', // default: enforce cert
    poolMax:  parseInt(process.env.DB_POOL_MAX || '20', 10),
  },
  jwt: {
    secret:    process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  },
  // Default to '' (empty) — app.js will throw if production and corsOrigin is '*'
  corsOrigin:   process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'),
  corsOrigins:  (process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  aiModuleUrl:  process.env.AI_MODULE_URL || 'http://127.0.0.1:8001',
  aiModuleApiKey: process.env.AI_MODULE_API_KEY || '',
  chapa: {
    secretKey: process.env.CHAPA_SECRET_KEY || '',
    baseUrl: process.env.CHAPA_BASE_URL || 'https://api.chapa.co/v1',
    // POST /v1/refund/<tx_ref> — initiates a refund against a payment tx_ref.
    refundPath: process.env.CHAPA_REFUND_PATH || '/refund',
    // GET /v1/transaction/verify/<ref_id> — verify ANY reference (payment or refund).
    verifyPath: process.env.CHAPA_VERIFY_PATH || '/transaction/verify',
    returnUrl: process.env.CHAPA_RETURN_URL || 'http://localhost:5173/?payment=return',
    mobileReturnUrl: process.env.MOBILE_PAYMENT_RETURN_URL || '',
    mobileReturnDeepLink: process.env.MOBILE_PAYMENT_RETURN_DEEP_LINK || 'teguzh://payment-return',
    callbackUrl: process.env.CHAPA_CALLBACK_URL || 'http://localhost:5000/api/v1/bookings/payments/webhook',
    timeoutMs: parseInt(process.env.CHAPA_TIMEOUT_MS || '10000', 10),
  },
  booking: {
    checkoutWindowMs: parseInt(process.env.BOOKING_CHECKOUT_WINDOW_MS || '600000', 10),
    reconciliationIntervalMs: parseInt(process.env.PAYMENT_RECONCILIATION_INTERVAL_MS || '60000', 10),
    enablePaymentWorker: process.env.ENABLE_PAYMENT_WORKER !== 'false',
  },
  sms: {
    provider: process.env.SMS_PROVIDER || 'console',
    smsethiopiaApiKey: process.env.SMSETHIOPIA_API_KEY || '',
    androidGatewayUrl: process.env.ANDROID_SMS_GATEWAY_URL || 'http://127.0.0.1:8080/message',
    androidGatewayUsername: process.env.ANDROID_SMS_GATEWAY_USERNAME || '',
    androidGatewayPassword: process.env.ANDROID_SMS_GATEWAY_PASSWORD || '',
    timeoutMs: parseInt(process.env.SMS_GATEWAY_TIMEOUT_MS || '8000', 10),
    otpHashSecret: process.env.OTP_HASH_SECRET || process.env.JWT_SECRET,
    otpTtlMs: parseInt(process.env.OTP_TTL_MS || '300000', 10),
    maxOtpAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
    requestWindowMs: parseInt(process.env.SMS_REQUEST_WINDOW_MS || '900000', 10),
    requestCooldownMs: parseInt(process.env.SMS_REQUEST_COOLDOWN_MS || '60000', 10),
    maxRequestsPerWindow: parseInt(process.env.SMS_MAX_REQUESTS_PER_WINDOW || '3', 10),
    defaultCountryCode: process.env.DEFAULT_COUNTRY_CODE || '251',
  },
};
