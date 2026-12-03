import pool from '../config/db.js';

export const refundRepository = {
  async create({ paymentId, bookingId, amount, currency, providerReference, providerIdempotencyKey }, client = pool) {
    const { rows } = await client.query(`
      INSERT INTO refunds (payment_id, booking_id, amount, currency, provider_reference, provider_idempotency_key)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (payment_id) DO UPDATE SET updated_at = refunds.updated_at
      RETURNING id, payment_id, booking_id, amount, currency, provider_reference, provider_idempotency_key, chapa_refund_ref, status, attempt_count, next_attempt_at
    `, [paymentId, bookingId, amount, currency, providerReference, providerIdempotencyKey]);
    return rows[0];
  },
  async findById(id, client = pool, forUpdate = false) {
    const { rows } = await client.query(`SELECT id, payment_id, booking_id, amount, currency, provider_reference, provider_idempotency_key, chapa_refund_ref, status, attempt_count, next_attempt_at, last_attempt_at, last_error FROM refunds WHERE id = $1 LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''}`, [id]);
    return rows[0] || null;
  },
  async saveChapaRefundRef(id, chapaRefundRef, client = pool) {
    const { rows } = await client.query(
      `UPDATE refunds SET chapa_refund_ref = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id, chapa_refund_ref`,
      [id, chapaRefundRef],
    );
    return rows[0] || null;
  },
  async findDue(limit = 50, client = pool) {
    const { rows } = await client.query(`
      SELECT id, payment_id, booking_id, amount, currency, provider_reference, provider_idempotency_key, status, attempt_count, next_attempt_at, last_attempt_at, last_error
      FROM refunds
      WHERE (status IN ('PENDING', 'RETRY') AND next_attempt_at <= CURRENT_TIMESTAMP)
         OR (status = 'PROCESSING' AND last_attempt_at < CURRENT_TIMESTAMP - INTERVAL '5 minutes')
      ORDER BY next_attempt_at ASC
      LIMIT $1
    `, [limit]);
    return rows;
  },
  async claimAttempt(id, client = pool) {
    const { rows } = await client.query(`
      UPDATE refunds
      SET status = 'PROCESSING',
          attempt_count = attempt_count + 1,
          last_attempt_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND (
          status IN ('PENDING', 'RETRY')
          OR (status = 'PROCESSING' AND last_attempt_at < CURRENT_TIMESTAMP - INTERVAL '5 minutes')
        )
      RETURNING *
    `, [id]);
    return rows[0] || null;
  },
  async markAttempt(id, client = pool) {
    return this.claimAttempt(id, client);
  },
  async markResult(id, { status, error = null, retryAt = null }, client = pool) {
    const { rows } = await client.query(`UPDATE refunds SET status = $2::varchar, last_error = $3, next_attempt_at = COALESCE($4, next_attempt_at), resolved_at = CASE WHEN $2::varchar = 'REFUNDED' THEN CURRENT_TIMESTAMP ELSE resolved_at END, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`, [id, status, error, retryAt]);
    return rows[0] || null;
  },
  async createEscalation(refundId, client = pool) {
    await client.query(`
      INSERT INTO support_requests (user_id, booking_id, refund_id, subject, description)
      SELECT p.user_id, r.booking_id, r.id, 'Refund requires review',
             CONCAT('Refund ', r.id, ' for booking ', r.booking_id,
                    ' remains unresolved after ', r.attempt_count, ' attempts.')
      FROM refunds r
      JOIN bookings b ON b.id = r.booking_id
      JOIN passengers p ON p.id = b.passenger_id
      WHERE r.id = $1
      ON CONFLICT (refund_id) WHERE refund_id IS NOT NULL DO NOTHING
    `, [refundId]);
  },
};