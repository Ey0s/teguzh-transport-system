import pool from '../src/config/db.js';
import { bookingService } from '../src/services/bookingService.js';
import { startPaymentWorker } from '../src/services/paymentWorker.js';
import { logger } from '../src/utils/logger.js';

console.log('🔄 Starting standalone payment & refund reconciliation worker...');

try {
  await pool.query('SELECT 1');
  const timer = startPaymentWorker((reference) => bookingService.confirmChapaPayment(reference));
  console.log('✅ Worker running. Press Ctrl+C to stop.');

  const shutdown = () => {
    console.log('\n🛑 Stopping worker gracefully...');
    clearInterval(timer);
    pool.end().then(() => {
      console.log('Worker exited.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} catch (error) {
  logger.error('Worker bootstrap failed', { error: error.message });
  process.exit(1);
}
