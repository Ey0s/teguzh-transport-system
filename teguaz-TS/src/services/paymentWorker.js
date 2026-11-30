import pool, { transaction } from '../config/db.js';
import { bookingRepository } from '../repositories/bookingRepository.js';
import { paymentRepository } from '../repositories/paymentRepository.js';
import { refundRepository } from '../repositories/refundRepository.js';
import { refundService } from './refundService.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { raiseAlert } from '../utils/alerts.js';

// ─────────────────────────────────────────────────────────────────────────────
// Worker metrics
//
// Lightweight in-process counters emitted on every cycle summary.
// Pipe these to your observability platform (Datadog, Grafana, CloudWatch, …)
// by replacing the logger.info call in logCycleSummary() with your metric
// client's gauge/increment API.
// ─────────────────────────────────────────────────────────────────────────────
export const workerMetrics = {
  cyclesCompleted:     0,
  paymentsReconciled:  0,
  paymentsFailed:      0,
  paymentsNeedsReview: 0,
  refundsReconciled:   0,
  refundsFailed:       0,
  refundsNeedsReview:  0,
  bookingsExpired:     0,
  lastCycleAt:         null,
  lastCycleDurationMs: null,
};

// How many cycles to skip between stale-detection scans (default: every 5 cycles
// = every 5 minutes with the default 60-second interval).
const STALE_CHECK_EVERY_N_CYCLES =
  parseInt(process.env.WORKER_STALE_CHECK_CYCLES || '5', 10);

// How long a payment/refund must be stuck before it triggers a STALE alert.
const STALE_PAYMENT_THRESHOLD_MINS =
  parseInt(process.env.WORKER_STALE_PAYMENT_MINS || '30', 10);
const STALE_REFUND_THRESHOLD_MINS =
  parseInt(process.env.WORKER_STALE_REFUND_MINS  || '60', 10);

// ─────────────────────────────────────────────────────────────────────────────
// Stale record detection
//
// These queries run outside the hot-path reconciliation loop so they do not add
// latency to every cycle.  They produce actionable alerts that escape the
// application log when a custom channel is registered via setAlertChannel().
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Finds payments that have been in an unresolved state for longer than
 * STALE_PAYMENT_THRESHOLD_MINS without being claimed by the reconciler.
 * These are payments the worker is failing to pick up — possibly because
 * reconciliation_claimed_at was never released, or because the status is
 * something the candidate query does not return.
 */
async function detectStalePayments() {
  try {
    const { rows } = await pool.query(`
      SELECT id, booking_id, payment_status, transaction_reference,
             reconciliation_claimed_at, created_at
      FROM payments
      WHERE payment_status IN ('INITIATED', 'INITIATION_UNKNOWN', 'INITIALIZING', 'PENDING')
        AND transaction_reference IS NOT NULL
        AND created_at < CURRENT_TIMESTAMP - ($1 || ' minutes')::interval
      ORDER BY created_at ASC
      LIMIT 20
    `, [String(STALE_PAYMENT_THRESHOLD_MINS)]);

    if (rows.length > 0) {
      raiseAlert('STALE_PAYMENTS_DETECTED', {
        count: rows.length,
        threshold_mins: STALE_PAYMENT_THRESHOLD_MINS,
        payment_ids: rows.map((r) => r.id),
        message: `${rows.length} payment(s) have been unresolved for over ${STALE_PAYMENT_THRESHOLD_MINS} minutes and were not picked up by the reconciler.`,
      });
    }
  } catch (err) {
    logger.warn('detectStalePayments query failed', { error: err.message });
  }
}

/**
 * Finds refunds that have been in PENDING/RETRY/PROCESSING status for longer
 * than STALE_REFUND_THRESHOLD_MINS.  This catches refunds whose retry schedule
 * has slipped or whose worker crashed without releasing the claim.
 */
async function detectStaleRefunds() {
  try {
    const { rows } = await pool.query(`
      SELECT id, payment_id, booking_id, status, attempt_count,
             last_attempt_at, next_attempt_at, created_at
      FROM refunds
      WHERE status IN ('PENDING', 'RETRY', 'PROCESSING')
        AND created_at < CURRENT_TIMESTAMP - ($1 || ' minutes')::interval
      ORDER BY created_at ASC
      LIMIT 20
    `, [String(STALE_REFUND_THRESHOLD_MINS)]);

    if (rows.length > 0) {
      raiseAlert('STALE_REFUNDS_DETECTED', {
        count: rows.length,
        threshold_mins: STALE_REFUND_THRESHOLD_MINS,
        refund_ids: rows.map((r) => r.id),
        message: `${rows.length} refund(s) have been unresolved for over ${STALE_REFUND_THRESHOLD_MINS} minutes.`,
      });
    }
  } catch (err) {
    logger.warn('detectStaleRefunds query failed', { error: err.message });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Cycle summary
// ─────────────────────────────────────────────────────────────────────────────

function logCycleSummary(durationMs, { expired, reconciled, refundResults }) {
  const needsReviewPayments = reconciled.filter((r) => r?.payment_status === 'PAYMENT_EXCEPTION').length;
  const failedPayments      = reconciled.filter((r) => r instanceof Error).length;
  const refundsDone         = refundResults.filter((r) => r?.status === 'REFUNDED').length;
  const refundsNeedsReview  = refundResults.filter((r) => r?.status === 'NEEDS_REVIEW').length;
  const refundsFailed       = refundResults.filter((r) => r instanceof Error).length;

  workerMetrics.cyclesCompleted     += 1;
  workerMetrics.bookingsExpired     += expired;
  workerMetrics.paymentsReconciled  += reconciled.length;
  workerMetrics.paymentsFailed      += failedPayments;
  workerMetrics.paymentsNeedsReview += needsReviewPayments;
  workerMetrics.refundsReconciled   += refundResults.length;
  workerMetrics.refundsFailed       += refundsFailed;
  workerMetrics.refundsNeedsReview  += refundsNeedsReview;
  workerMetrics.lastCycleAt         = new Date().toISOString();
  workerMetrics.lastCycleDurationMs = durationMs;

  logger.info('Payment worker cycle complete', {
    duration_ms:           durationMs,
    bookings_expired:      expired,
    payments_reconciled:   reconciled.length,
    payments_failed:       failedPayments,
    payments_needs_review: needsReviewPayments,
    refunds_reconciled:    refundResults.length,
    refunds_completed:     refundsDone,
    refunds_needs_review:  refundsNeedsReview,
    refunds_failed:        refundsFailed,
    totals: { ...workerMetrics },
  });

  // Per-cycle actionable alerts
  if (needsReviewPayments > 0) {
    raiseAlert('PAYMENTS_NEED_REVIEW', {
      count: needsReviewPayments,
      message: `${needsReviewPayments} payment(s) exceeded max reconciliation attempts and require manual review.`,
    });
  }
  if (refundsNeedsReview > 0) {
    raiseAlert('REFUNDS_NEED_REVIEW', {
      count: refundsNeedsReview,
      message: `${refundsNeedsReview} refund(s) are stuck and require manual review.`,
    });
  }
  if (failedPayments > 0) {
    raiseAlert('PAYMENT_RECONCILIATION_ERRORS', {
      count: failedPayments,
      message: `${failedPayments} payment reconciliation attempt(s) threw an unexpected error.`,
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Public task functions (exported for testing)
// ─────────────────────────────────────────────────────────────────────────────

export async function expireUnpaidBookings() {
  return transaction(async (client) => {
    const expired = await bookingRepository.expirePending(client);
    for (const booking of expired) await bookingRepository.releaseSeats(booking.id, client);
    return expired;
  });
}

export async function reconcilePendingPayments(confirmPayment) {
  if (!env.chapa.secretKey) return [];
  const candidates = await paymentRepository.findReconciliationCandidates();
  const results = [];

  for (const candidate of candidates.filter((c) => c.payment_status !== 'REFUND_PENDING')) {
    // Atomic claim — prevents duplicate processing across worker replicas.
    const payment = await paymentRepository.claimForReconciliation(candidate.id);
    if (!payment) continue;

    // Retry-limit guard: after 5+ failed initialization attempts, move to PAYMENT_EXCEPTION.
    if (
      payment.initialization_attempts >= 5 &&
      ['INITIALIZING', 'INITIATION_UNKNOWN'].includes(payment.payment_status)
    ) {
      await paymentRepository.updateStatus(payment.id, { payment_status: 'PAYMENT_EXCEPTION' });
      await paymentRepository.addAudit({
        payment_id:         payment.id,
        event_type:         'INITIALIZATION_MAX_ATTEMPTS_EXCEEDED',
        provider_reference: payment.transaction_reference,
        payload: { message: 'Payment exceeded maximum initialization attempts.' },
      });
      raiseAlert('PAYMENT_MAX_ATTEMPTS_EXCEEDED', {
        payment_id:             payment.id,
        transaction_reference:  payment.transaction_reference,
        initialization_attempts: payment.initialization_attempts,
        message: 'Payment requires manual verification — max initialization attempts exceeded.',
      });
      results.push({ payment_status: 'PAYMENT_EXCEPTION', payment_id: payment.id });
      continue;
    }

    try {
      results.push(await confirmPayment(payment.transaction_reference));
    } catch (error) {
      results.push(error);
      logger.error('Payment reconciliation attempt failed', {
        payment_id:            payment.id,
        transaction_reference: payment.transaction_reference,
        error:                 error.message,
      });
      await paymentRepository.addAudit({
        payment_id:         payment.id,
        event_type:         'RECONCILIATION_FAILED',
        provider_reference: payment.transaction_reference,
        payload: { message: error.message },
      });
      // Release the lease immediately so the next cycle can retry without
      // waiting for the 2-minute window to expire naturally.
      await paymentRepository.releaseReconciliationLease(payment.id).catch((leaseErr) => {
        logger.warn('Failed to release reconciliation lease after error', {
          payment_id: payment.id,
          error:      leaseErr.message,
        });
      });
    }
  }
  return results;
}

export async function reconcilePendingRefunds() {
  if (!env.chapa.secretKey) return [];
  const refunds = await refundRepository.findDue();
  const settled = await Promise.allSettled(refunds.map((r) => refundService.process(r.id)));
  return settled.map((r) => (r.status === 'fulfilled' ? r.value : r.reason));
}

// ─────────────────────────────────────────────────────────────────────────────
// Worker loop
// ─────────────────────────────────────────────────────────────────────────────

export function startPaymentWorker(confirmPayment) {
  let isRunning = false;

  const run = async () => {
    if (isRunning) {
      logger.warn('Payment worker cycle skipped: previous cycle still active');
      return;
    }
    isRunning = true;
    const cycleStart = Date.now();

    let expired      = 0;
    let reconciled   = [];
    let refundResults = [];

    try {
      try {
        const expiredBookings = await expireUnpaidBookings();
        expired = expiredBookings.length;
      } catch (err) {
        logger.error('Payment worker task failed: expireUnpaidBookings', { error: err.message });
      }

      try {
        reconciled = await reconcilePendingPayments(confirmPayment);
      } catch (err) {
        logger.error('Payment worker task failed: reconcilePendingPayments', { error: err.message });
      }

      try {
        refundResults = await reconcilePendingRefunds();
      } catch (err) {
        logger.error('Payment worker task failed: reconcilePendingRefunds', { error: err.message });
      }

      // Run stale-detection scans on a slower cadence to avoid noisy alerts.
      if (workerMetrics.cyclesCompleted % STALE_CHECK_EVERY_N_CYCLES === 0) {
        await detectStalePayments().catch((err) =>
          logger.warn('detectStalePayments failed', { error: err.message }));
        await detectStaleRefunds().catch((err) =>
          logger.warn('detectStaleRefunds failed', { error: err.message }));
      }
    } finally {
      isRunning = false;
      logCycleSummary(Date.now() - cycleStart, { expired, reconciled, refundResults });
    }
  };

  const timer = setInterval(
    () => run().catch((err) => logger.error('Payment worker unexpected loop error', { error: err.message })),
    env.booking.reconciliationIntervalMs,
  );
  timer.unref?.();
  return timer;
}
