import pool from '../config/db.js';

// Columns returned by every query — centralised so SELECT lists stay in sync.
const COLS = `id, user_id, title, message, type, is_read, delivery_status, idempotency_key, created_at`;

export const notificationRepository = {
  /**
   * Insert a notification unconditionally.
   * Use createOrSkip() when the caller can supply an idempotency_key.
   */
  async create({ user_id, title, message, type = 'SYSTEM' }, client = pool) {
    const { rows } = await client.query(
      `INSERT INTO notifications (user_id, title, message, type)
       VALUES ($1, $2, $3, $4)
       RETURNING ${COLS}`,
      [user_id, title, message, type],
    );
    return rows[0];
  },

  /**
   * Insert a notification, skipping silently if idempotency_key already exists.
   *
   * Returns the existing row (or null) when skipped, the new row on insert.
   * This prevents duplicate notifications when the same logical event fires
   * more than once (e.g. repeated Chapa webhooks, worker retries).
   *
   * @param {{ user_id, title, message, type?, idempotency_key }} params
   * @param {object} [client]
   * @returns {Promise<object|null>} — the notification row, or null if skipped and
   *   no matching row is retrievable (should not happen in practice).
   */
  async createOrSkip({ user_id, title, message, type = 'SYSTEM', idempotency_key }, client = pool) {
    if (!idempotency_key) {
      // No key supplied — fall back to plain insert (matches legacy behaviour).
      return this.create({ user_id, title, message, type }, client);
    }

    const { rows } = await client.query(
      `INSERT INTO notifications (user_id, title, message, type, idempotency_key)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING ${COLS}`,
      [user_id, title, message, type, idempotency_key],
    );

    if (rows[0]) return rows[0]; // freshly inserted

    // Row was skipped (conflict). Return the existing record so callers can
    // inspect it without a second round-trip in the common case.
    const existing = await client.query(
      `SELECT ${COLS} FROM notifications WHERE idempotency_key = $1 LIMIT 1`,
      [idempotency_key],
    );
    return existing.rows[0] ?? null;
  },

  async findForUser(userId, { unreadOnly = false, limit = 50 } = {}, client = pool) {
    const { rows } = await client.query(
      `SELECT ${COLS}
       FROM notifications
       WHERE user_id = $1
         ${unreadOnly ? 'AND is_read = FALSE' : ''}
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, Math.min(Math.max(Number(limit) || 50, 1), 100)],
    );
    return rows;
  },

  async markRead(id, userId, client = pool) {
    const { rows } = await client.query(
      `UPDATE notifications
       SET is_read = TRUE
       WHERE id = $1 AND user_id = $2
       RETURNING id, is_read`,
      [id, userId],
    );
    return rows[0] ?? null;
  },

  /**
   * Mark a notification as failed so it can be retried.
   * Sets delivery_status = 'FAILED' without touching is_read.
   */
  async markFailed(id, client = pool) {
    const { rows } = await client.query(
      `UPDATE notifications
       SET delivery_status = 'FAILED'
       WHERE id = $1
       RETURNING id, delivery_status`,
      [id],
    );
    return rows[0] ?? null;
  },

  /**
   * Returns notifications that failed delivery and are eligible for a retry.
   * Ordered oldest-first so long-pending failures are retried before recent ones.
   *
   * @param {number} [limit=50]
   * @param {object} [client]
   */
  async findRetryable(limit = 50, client = pool) {
    const { rows } = await client.query(
      `SELECT ${COLS}
       FROM notifications
       WHERE delivery_status = 'FAILED'
       ORDER BY created_at ASC
       LIMIT $1`,
      [Math.min(limit, 200)],
    );
    return rows;
  },

  /**
   * Reset delivery_status to 'DELIVERED' after a successful retry.
   */
  async markDelivered(id, client = pool) {
    const { rows } = await client.query(
      `UPDATE notifications
       SET delivery_status = 'DELIVERED'
       WHERE id = $1
       RETURNING id, delivery_status`,
      [id],
    );
    return rows[0] ?? null;
  },
};
