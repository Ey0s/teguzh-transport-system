import pool from '../config/db.js';

export const smsJobRepository = {
  async create({ verification_id = null, pending_registration_id = null, phone_number, message }, client = pool) {
    const { rows } = await client.query(
      `INSERT INTO sms_jobs (verification_id, pending_registration_id, phone_number, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, verification_id, phone_number, status, attempts, created_at`,
      [verification_id, pending_registration_id, phone_number, message],
    );
    return rows[0];
  },

  async getPendingRequestStats(pendingRegistrationId, windowStart, client = pool) {
    const { rows } = await client.query(
      `SELECT COUNT(*) FILTER (WHERE created_at >= $2)::integer AS request_count,
              MAX(created_at) AS last_requested_at
       FROM sms_jobs
       WHERE pending_registration_id = $1`,
      [pendingRegistrationId, windowStart],
    );
    return rows[0];
  },

  async markProcessing(id, client = pool) {
    const { rows } = await client.query(
      `UPDATE sms_jobs
       SET status = 'processing', attempts = attempts + 1, processing_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, attempts`,
      [id],
    );
    return rows[0];
  },

  async markSent(id, client = pool) {
    await client.query(
      `UPDATE sms_jobs SET status = 'sent', sent_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [id],
    );
  },

  async markFailed(id, errorMessage, client = pool) {
    await client.query(
      `UPDATE sms_jobs SET status = 'failed', error_message = $2 WHERE id = $1`,
      [id, errorMessage],
    );
  },
};
