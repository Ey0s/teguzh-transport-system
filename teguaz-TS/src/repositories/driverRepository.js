import pool from '../config/db.js';

/**
 * DriverRepository - Database access layer for the 'drivers' table.
 */
export const driverRepository = {
  /**
   * Links a user record to a driver profile under a specific company (tenant).
   * 
   * @param {Object} driverData - Licensing and tenant link info
   * @param {Object} [client] - Optional transactional database client
   * @returns {Promise<Object>} Created driver profile row
   */
  async create({ user_id, company_id, license_number, license_expiry }, client = pool) {
    const sql = `
      INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
      VALUES ($1, $2, $3, $4, 'AVAILABLE')
      RETURNING id, user_id, company_id, license_number, license_expiry, status, created_at, updated_at;
    `;
    const values = [user_id, company_id, license_number, license_expiry];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Retrieves a driver profile by primary key ID.
   * Joins user details automatically to return standard profile payloads.
   * 
   * @param {string} id - UUID primary key
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Driver profile joined with User name/phone or null if not found
   */
  async findById(id, client = pool) {
    const sql = `
      SELECT d.id, d.user_id, d.company_id, d.license_number, d.license_expiry, d.status,
             u.full_name, u.email, u.phone, u.profile_image
      FROM drivers d
      INNER JOIN users u ON d.user_id = u.id
      WHERE d.id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Retrieves a driver profile by their associated user_id.
   * 
   * @param {string} userId - UUID of the user account
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Driver profile row or null if not found
   */
  async findByUserId(userId, client = pool) {
    const sql = `
      SELECT id, user_id, company_id, license_number, license_expiry, status, created_at, updated_at
      FROM drivers
      WHERE user_id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [userId]);
    return rows[0] || null;
  },

  /**
   * Retrieves a driver profile by license number (useful for uniqueness check).
   * 
   * @param {string} license_number - Driver license string
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Driver profile row or null if not found
   */
  async findByLicenseNumber(license_number, client = pool) {
    const sql = `
      SELECT id, user_id, company_id, license_number, status
      FROM drivers
      WHERE license_number = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [license_number]);
    return rows[0] || null;
  },

  /**
   * Lists all drivers employed by a specific company with pagination.
   */
  async findAllByCompanyIdPaginated(companyId, { page = 1, limit = 20 } = {}, client = pool) {
    const offset = (Math.max(1, page) - 1) * Math.min(limit, 100);
    await client.query(`
      UPDATE drivers d
      SET status = 'AVAILABLE', updated_at = CURRENT_TIMESTAMP
      WHERE d.company_id = $1
        AND d.status = 'ON_TRIP'
        AND NOT EXISTS (
          SELECT 1
          FROM trips t
          WHERE t.driver_id = d.id
            AND t.trip_status NOT IN ('COMPLETED', 'CANCELLED')
            AND t.trip_date >= CURRENT_DATE
        )
    `, [companyId]);
    const countSql = `SELECT COUNT(*) FROM drivers WHERE company_id = $1`;
    const dataSql = `
      SELECT d.id, d.user_id, d.company_id, d.license_number, d.license_expiry, d.status,
             u.full_name, u.email, u.phone, u.profile_image, d.created_at
      FROM drivers d
      INNER JOIN users u ON d.user_id = u.id
      WHERE d.company_id = $1
      ORDER BY u.full_name ASC
      LIMIT $2 OFFSET $3;
    `;
    const [{ rows: [{ count }] }, { rows }] = await Promise.all([
      client.query(countSql, [companyId]),
      client.query(dataSql, [companyId, Math.min(limit, 100), offset]),
    ]);
    const total = parseInt(count, 10);
    return {
      data: rows,
      pagination: { total, page: Math.max(1, page), limit: Math.min(limit, 100), pages: Math.ceil(total / limit) },
    };
  },

  /**
   * Updates a driver's operational status (e.g., AVAILABLE, ON_TRIP, INACTIVE).
   * 
   * @param {string} id - UUID primary key
   * @param {string} status - New operational status code
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Updated driver row
   */
  async updateStatus(id, status, client = pool) {
    const sql = `
      UPDATE drivers
      SET status = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, user_id, company_id, status, updated_at;
    `;
    const { rows } = await client.query(sql, [id, status]);
    return rows[0] || null;
  },

  async claimAvailable(id, client = pool) {
    const { rows } = await client.query(`
      UPDATE drivers
      SET status = 'ON_TRIP', updated_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND status = 'AVAILABLE'
      RETURNING id, user_id, company_id, status, updated_at
    `, [id]);
    return rows[0] || null;
  }
};
