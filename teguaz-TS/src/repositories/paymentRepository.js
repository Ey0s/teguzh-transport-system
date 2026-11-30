import pool from '../config/db.js';

/**
 * PaymentRepository - Database access layer for 'payments' table.
 */
export const paymentRepository = {
  /**
   * Registers an initial payment record in the ledger.
   */
  async create({ booking_id, amount, currency = 'ETB', payment_method, payment_status = 'PENDING', transaction_reference = null }, client = pool) {
    const sql = `
      INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, booking_id, amount, currency, payment_method, payment_status, transaction_reference, created_at;
    `;
    const values = [booking_id, amount, currency, payment_method, payment_status, transaction_reference];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Retrieves payment metadata by booking ID.
   */
  async findByBookingId(bookingId, client = pool, forUpdate = false) {
    const sql = `
      SELECT id, booking_id, amount, currency, payment_method, payment_status, transaction_reference,
             checkout_url, initialization_attempts, last_initialization_at, reconciliation_claimed_at, paid_at, created_at
      FROM payments
      WHERE booking_id = $1
      LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''};
    `;
    const { rows } = await client.query(sql, [bookingId]);
    return rows[0] || null;
  },

  async findByTransactionReference(transactionReference, client = pool, forUpdate = false) {
    const sql = `
      SELECT id, booking_id, amount, currency, payment_method, payment_status, transaction_reference,
             checkout_url, initialization_attempts, last_initialization_at, reconciliation_claimed_at, paid_at, created_at
      FROM payments
      WHERE transaction_reference = $1
      LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''};
    `;
    const { rows } = await client.query(sql, [transactionReference]);
    return rows[0] || null;
  },

  /**
   * Returns payments eligible for reconciliation.
   *
   * A record is a candidate when:
   *  - It has a transaction_reference (needed to call Chapa verify)
   *  - Its status indicates the outcome is unknown (INITIATED, INITIATION_UNKNOWN,
   *    or PENDING without a confirmed result), or it is stuck INITIALIZING
   *  - It is not currently held by another worker instance — enforced by the
   *    dedicated reconciliation_claimed_at lease (see claimForReconciliation).
   *
   * The candidate query intentionally does NOT filter on reconciliation_claimed_at
   * here; the atomic claim step below does that with a row-level lock.
   */
  async findReconciliationCandidates(client = pool) {
    const { rows } = await client.query(`
      SELECT id, booking_id, amount, currency, payment_method, payment_status,
             transaction_reference, initialization_attempts, reconciliation_claimed_at
      FROM payments
      WHERE transaction_reference IS NOT NULL
        AND (
          payment_status IN ('INITIATED', 'INITIATION_UNKNOWN', 'PENDING')
          OR (payment_status = 'INITIALIZING' AND last_initialization_at < CURRENT_TIMESTAMP - INTERVAL '2 minutes')
        )
      ORDER BY created_at ASC
      LIMIT 100
    `);
    return rows;
  },

  /**
   * Atomically claims a payment record for reconciliation by writing a lease
   * timestamp into `reconciliation_claimed_at`.
   *
   * Separation of concerns:
   *  - `last_initialization_at` tracks when the *payment initialization* call
   *    was last attempted — owned by bookingService.processPayment().
   *  - `reconciliation_claimed_at` tracks when a *worker* last took ownership
   *    of this record for status reconciliation — owned here.
   *
   * Using a dedicated column prevents the reconciler from accidentally updating
   * the initialization clock, and makes the claim condition unambiguous even
   * when two worker replicas race on the same row.
   *
   * The UPDATE is the only atomic step; no separate SELECT + UPDATE is needed.
   * If two workers race, exactly one will get a row back (the other gets NULL).
   */
  async claimForReconciliation(id, client = pool) {
    const { rows } = await client.query(`
      UPDATE payments
      SET reconciliation_claimed_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND payment_status IN ('INITIATED', 'INITIATION_UNKNOWN', 'PENDING', 'INITIALIZING')
        AND (
          reconciliation_claimed_at IS NULL
          OR reconciliation_claimed_at < CURRENT_TIMESTAMP - INTERVAL '2 minutes'
        )
      RETURNING id, booking_id, amount, currency, payment_method, payment_status,
                transaction_reference, initialization_attempts, reconciliation_claimed_at
    `, [id]);
    return rows[0] || null;
  },

  async addAudit({ payment_id, event_type, provider_reference = null, provider_status = null, amount = null, currency = null, payload = {} }, client = pool) {
    const { rows } = await client.query(`
      INSERT INTO payment_audits (payment_id, event_type, provider_reference, provider_status, amount, currency, payload)
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
      ON CONFLICT (payment_id, event_type, provider_reference) DO NOTHING
      RETURNING id, created_at
    `, [payment_id, event_type, provider_reference, provider_status, amount, currency, JSON.stringify(payload)]);
    return rows[0] || null;
  },

  async updateAmount(id, amount, client = pool) {
    const { rows } = await client.query(
      `UPDATE payments SET amount = $2 WHERE id = $1 RETURNING id, booking_id, amount, currency, payment_method, payment_status, transaction_reference, paid_at, created_at`,
      [id, amount],
    );
    return rows[0] || null;
  },

  async markInitializing(id, transactionReference, client = pool) {
    const { rows } = await client.query(`UPDATE payments SET payment_status = 'INITIALIZING', transaction_reference = COALESCE(transaction_reference, $2), initialization_attempts = initialization_attempts + 1, last_initialization_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id, booking_id, amount, currency, payment_status, transaction_reference`, [id, transactionReference]);
    return rows[0] || null;
  },

  async markInitializationUnknown(id, client = pool) {
    const { rows } = await client.query(`UPDATE payments SET payment_status = 'INITIATION_UNKNOWN' WHERE id = $1 RETURNING id, payment_status, transaction_reference`, [id]);
    return rows[0] || null;
  },

  async markInitialized(id, checkoutUrl, client = pool) {
    const { rows } = await client.query(`UPDATE payments SET payment_status = 'INITIATED', checkout_url = $2 WHERE id = $1 RETURNING id, payment_status, transaction_reference, checkout_url`, [id, checkoutUrl]);
    return rows[0] || null;
  },

  /**
   * Updates payment transaction state.
   *
   * Terminal statuses (COMPLETED, PAYMENT_EXCEPTION, REFUND_PENDING, REFUNDED,
   * FAILED) also clear the reconciliation lease so the record is never
   * re-claimed after it has reached a final state.
   */
  async updateStatus(id, { payment_status, transaction_reference, paid_at = null }, client = pool) {
    // Clear the lease for any status that is definitively resolved so that the
    // 2-minute window cannot accidentally surface a finished record again.
    const TERMINAL_STATUSES = new Set([
      'COMPLETED', 'PAYMENT_EXCEPTION', 'REFUND_PENDING', 'REFUNDED', 'FAILED',
    ]);
    const clearLease = TERMINAL_STATUSES.has(payment_status);

    const sql = `
      UPDATE payments
      SET payment_status        = $2::varchar,
          transaction_reference = COALESCE($3, transaction_reference),
          paid_at               = COALESCE($4, paid_at, CASE WHEN $2 = 'COMPLETED' THEN CURRENT_TIMESTAMP ELSE NULL END),
          reconciliation_claimed_at = ${clearLease ? 'NULL' : 'reconciliation_claimed_at'}
      WHERE id = $1
      RETURNING id, booking_id, amount, currency, payment_method, payment_status,
                transaction_reference, reconciliation_claimed_at, paid_at;
    `;
    const values = [id, payment_status, transaction_reference, paid_at];
    const { rows } = await client.query(sql, values);
    return rows[0] || null;
  },

  /**
   * Explicitly releases a reconciliation lease.
   *
   * Call this after:
   *   - Successful confirmation (COMPLETED) — though updateStatus already clears it
   *   - Unhandled worker crash recovery — set reconciliation_claimed_at to NULL
   *     so the next cycle can immediately re-claim the record without waiting
   *     for the 2-minute expiry window.
   *
   * This method is also used by integration tests to reset lease state between
   * assertions without waiting for the natural expiry window.
   */
  async releaseReconciliationLease(id, client = pool) {
    const { rows } = await client.query(
      `UPDATE payments
       SET reconciliation_claimed_at = NULL
       WHERE id = $1
       RETURNING id, payment_status, reconciliation_claimed_at`,
      [id],
    );
    return rows[0] || null;
  },
};
