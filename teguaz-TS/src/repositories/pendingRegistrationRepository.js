import pool from '../config/db.js';

export const pendingRegistrationRepository = {
  async findByEmail(email, client = pool) {
    const { rows } = await client.query(
      `SELECT id, full_name, email, phone_number, password_hash, otp_hash,
              expires_at, attempts, max_attempts, status
       FROM pending_registrations
       WHERE email = $1 AND status = 'pending'
       ORDER BY created_at DESC LIMIT 1`,
      [email],
    );
    return rows[0] || null;
  },

  async deleteWithLatestFailedSms(email, client = pool) {
    await client.query(
      `DELETE FROM pending_registrations pr
       WHERE pr.email = $1 AND pr.status = 'pending'
         AND EXISTS (
           SELECT 1
           FROM sms_jobs job
           WHERE job.id = (
             SELECT latest.id
             FROM sms_jobs latest
             WHERE latest.pending_registration_id = pr.id
             ORDER BY latest.created_at DESC
             LIMIT 1
           )
             AND job.status = 'failed'
         )`,
      [email],
    );
  },

  async findByIdForUpdate(id, client) {
    const { rows } = await client.query(
      `SELECT id, full_name, email, phone_number, password_hash, otp_hash,
              expires_at, attempts, max_attempts, status
       FROM pending_registrations
       WHERE id = $1 AND status = 'pending'
       FOR UPDATE`,
      [id],
    );
    return rows[0] || null;
  },

  async create({ full_name, email, phone_number, password_hash, otp_hash, expires_at, max_attempts }, client) {
    const { rows } = await client.query(
      `INSERT INTO pending_registrations
         (full_name, email, phone_number, password_hash, otp_hash, expires_at, max_attempts)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, full_name, email, phone_number, expires_at`,
      [full_name, email, phone_number, password_hash, otp_hash, expires_at, max_attempts],
    );
    return rows[0];
  },

  async updateAttempt(id, attempts, client) {
    await client.query('UPDATE pending_registrations SET attempts = $2 WHERE id = $1', [id, attempts]);
  },

  async markVerified(id, client) {
    await client.query(`UPDATE pending_registrations SET status = 'verified' WHERE id = $1`, [id]);
  },

  async deleteById(id, client) {
    await client.query('DELETE FROM pending_registrations WHERE id = $1', [id]);
  },
};
