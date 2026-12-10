import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import app from './app.js';
import { env } from './config/env.js';
import pool from './config/db.js';
import { seedSuperAdmin } from './config/initDb.js';

// 1. HANDLE UNCAUGHT SYNCHRONOUS EXCEPTIONS
process.on('uncaughtException', (err) => {
  console.error('❌ UNCAUGHT EXCEPTION! Shutting down...');
  console.error(err.name, ':', err.message);
  console.error(err.stack);
  process.exit(1);
});

import { bookingService } from './services/bookingService.js';
import { startPaymentWorker } from './services/paymentWorker.js';

let server;
let paymentWorkerTimer = null;

// ── Migration startup guard ──────────────────────────────────────────────────
//
// Runs `node scripts/migrate.js --check` synchronously before the API accepts
// any traffic.  If there are unapplied migrations the check exits with code 1,
// causing the server to refuse to start rather than serve requests against a
// stale schema.
//
// Opt out by setting SKIP_MIGRATION_CHECK=true (e.g. in a two-phase deploy
// where you apply migrations in a pre-start hook and do not want the server
// process to repeat the check).
function assertMigrationsApplied() {
  if (process.env.SKIP_MIGRATION_CHECK === 'true') {
    console.log('ℹ️  SKIP_MIGRATION_CHECK=true — skipping startup migration check.');
    return;
  }
  const migrateScript = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../scripts/migrate.js',
  );
  try {
    execFileSync(process.execPath, [migrateScript, '--check'], {
      stdio: 'inherit',
      env: process.env,
    });
  } catch {
    console.error('❌ Startup aborted: unapplied database migrations detected.');
    console.error('   Run `node scripts/migrate.js` to apply them, then restart the server.');
    process.exit(1);
  }
}

assertMigrationsApplied();

// 2. BOOTSTRAP — start API and worker after guard passes
async function bootstrap() {
  try {
    await pool.query('SELECT 1');
    await seedSuperAdmin();
    if (env.booking.enablePaymentWorker) {
      paymentWorkerTimer = startPaymentWorker(
        (reference) => bookingService.confirmChapaPayment(reference),
      );
      console.log('🔄 Payment & refund reconciliation worker started');
    } else {
      console.log('ℹ️  Payment worker disabled on this instance (ENABLE_PAYMENT_WORKER=false)');
    }
    server = app.listen(env.port, () => {
      console.log(`🚀 Teguzh System running in [${env.nodeEnv}] mode on port ${env.port}`);
    });
  } catch (error) {
    console.error('❌ CRITICAL ERROR: System failed to bootstrap!', error.message);
    process.exit(1);
  }
}

bootstrap();

// 3. HANDLE UNHANDLED PROMISE REJECTIONS
process.on('unhandledRejection', (err) => {
  console.error('❌ UNHANDLED REJECTION! Shutting down...');
  console.error(err.name, ':', err.message);
  console.error(err.stack);
  if (paymentWorkerTimer) clearInterval(paymentWorkerTimer);
  if (server) {
    server.close(() => process.exit(1));
  } else {
    process.exit(1);
  }
});

// 4. GRACEFUL SHUTDOWN — drain in-flight requests before exiting (Docker/Kubernetes)
const shutdown = (signal) => {
  console.log(`\n${signal} received. Closing HTTP server gracefully...`);
  if (paymentWorkerTimer) clearInterval(paymentWorkerTimer);
  if (server) {
    server.close((err) => {
      if (err) {
        console.error('Error during server close:', err.message);
        process.exit(1);
      }
      console.log('✅ HTTP server closed. Process exiting.');
      process.exit(0);
    });
    // Force-kill if shutdown takes longer than 15 seconds
    setTimeout(() => {
      console.error('⚠️  Forced shutdown after timeout.');
      process.exit(1);
    }, 15_000).unref();
  } else {
    process.exit(0);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
