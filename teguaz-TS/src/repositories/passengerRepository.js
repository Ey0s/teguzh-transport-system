import pool from '../config/db.js';

/**
 * PassengerRepository - Database access layer for the 'passengers' table.
 */
export const passengerRepository = {
  /**
   * Inserts a new passenger record linked to a user.
   * Supports execution inside a shared transaction client context.
   * 
   * @param {Object} passengerDetails - Passenger metadata
   * @param {Object} [client] - Optional transactional database client
   * @returns {Promise<Object>} Created passenger profile row
   */
  async create({ user_id }, client = pool) {
    const sql = `
      INSERT INTO passengers (user_id)
      VALUES ($1)
      RETURNING id, user_id, created_at;
    `;
    const { rows } = await client.query(sql, [user_id]);
    return rows[0];
  },

  /**
   * Retrieves a passenger record by their associated user_id.
   * 
   * @param {string} userId - UUID of the user
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Passenger profile row or null if not found
   */
  async findByUserId(userId, client = pool) {
    const sql = `
      SELECT id, user_id, created_at
      FROM passengers
      WHERE user_id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [userId]);
    return rows[0] || null;
  }
};
