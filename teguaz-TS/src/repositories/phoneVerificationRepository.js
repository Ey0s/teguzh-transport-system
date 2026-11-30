import pool from '../config/db.js';

export const phoneVerificationRepository = {
  async countRecentRequests(phoneNumber, since, client = pool) {
    const { rows } = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM sms_jobs
       WHERE phone_number = $1 AND created_at >= $2`,
      [phoneNumber, since],
    );
    return rows[0].count;
  },

  async expireActiveForUser(userId, client = pool) {
    await client.query(
      `UPDATE phone_verifications
       SET status = 'expired'
       WHERE user_id = $1 AND status = 'pending'`,
      [userId],
    );
  },

  async create({ user_id, phone_number, otp_hash, expires_at, max_attempts }, client = pool) {
    const { rows } = await client.query(
      `INSERT INTO phone_verifications
         (user_id, phone_number, otp_hash, expires_at, max_attempts)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, phone_number, expires_at, attempts, max_attempts, status, created_at`,
      [user_id, phone_number, otp_hash, expires_at, max_attempts],
    );
    return rows[0];
  },

  async findPendingForUpdate(userId, phoneNumber, client) {
    const { rows } = await client.query(
      `SELECT id, user_id, phone_number, otp_hash, expires_at, attempts, max_attempts, status
       FROM phone_verifications
       WHERE user_id = $1 AND phone_number = $2 AND status = 'pending'
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [userId, phoneNumber],
    );
    return rows[0] || null;
  },

  async recordFailedAttempt(id, attempts, client) {
    await client.query(
      `UPDATE phone_verifications SET attempts = $2 WHERE id = $1`,
      [id, attempts],
    );
  },

  async markVerified(id, userId, client) {
    await client.query(
      `UPDATE phone_verifications
       SET status = 'verified', used_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [id],
    );
    await client.query(
      `UPDATE users
       SET phone_verified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [userId],
    );
  },
};
