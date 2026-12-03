import pool from '../config/db.js';

/**
 * UserRepository - Database access layer for the 'users' table.
 */
export const userRepository = {
  /**
   * Inserts a new user record.
   * Supports execution inside a shared transaction client context.
   * 
   * @param {Object} userData - User profiles payload
   * @param {Object} [client] - Optional transactional database client
   * @returns {Promise<Object>} Created user entity row
   */
  async create({ full_name, email, phone, password_hash, role, status = 'ACTIVE' }, client = pool) {
    const sql = `
      INSERT INTO users (full_name, email, phone, password_hash, role, status)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, full_name, email, phone, role, status, force_password_change, phone_verified_at, profile_image, created_at, updated_at;
    `;
    const values = [full_name, email, phone, password_hash, role, status];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Inserts a new user record with a company_id (for COMPANY_ADMIN / INSPECTOR).
   */
  async createWithCompany({ full_name, email, phone, password_hash, role, company_id, status = 'ACTIVE' }, client = pool) {
    const sql = `
      INSERT INTO users (full_name, email, phone, password_hash, role, company_id, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, full_name, email, phone, role, company_id, status, force_password_change, phone_verified_at, profile_image, created_at, updated_at;
    `;
    const values = [full_name, email, phone, password_hash, role, company_id, status];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },
  async findByEmail(email, client = pool) {
    const sql = `
      SELECT id, full_name, email, phone, password_hash, role, status, company_id, force_password_change, phone_verified_at, profile_image, created_at, updated_at
      FROM users
      WHERE email = $1 AND status != 'SUSPENDED'
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [email]);
    return rows[0] || null;
  },

  async findByPhone(phone, client = pool) {
    const sql = `
      SELECT id, full_name, email, phone, password_hash, role, status, company_id, force_password_change, phone_verified_at, profile_image, created_at, updated_at
      FROM users
      WHERE (
        phone = $1
        OR regexp_replace(phone, '\\D', '', 'g') = regexp_replace($1, '\\D', '', 'g')
        OR regexp_replace(phone, '\\D', '', 'g') = '0' || right(regexp_replace($1, '\\D', '', 'g'), 9)
      ) AND status != 'SUSPENDED'
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [phone]);
    return rows[0] || null;
  },

  async findStaffByCompany(companyId, client = pool) {
    const { rows } = await client.query(`
      SELECT u.id, u.full_name, u.email, u.phone, u.role, u.status,
             u.force_password_change, u.created_at,
             COALESCE(u.company_id, d.company_id) AS company_id,
             d.id AS driver_id, d.license_number, d.license_expiry, d.status AS driver_status
      FROM users u
      LEFT JOIN drivers d ON d.user_id = u.id
      WHERE (u.company_id = $1 OR d.company_id = $1)
        AND u.role IN ('COMPANY_ADMIN', 'INSPECTOR', 'DRIVER')
      ORDER BY u.role, u.full_name
    `, [companyId]);
    return rows;
  },

  async findStaffByIdForCompany(id, companyId, client = pool) {
    const { rows } = await client.query(`
      SELECT u.id, u.role, u.status, COALESCE(u.company_id, d.company_id) AS company_id
      FROM users u
      LEFT JOIN drivers d ON d.user_id = u.id
      WHERE u.id = $1
        AND (u.company_id = $2 OR d.company_id = $2)
        AND u.role IN ('COMPANY_ADMIN', 'INSPECTOR', 'DRIVER')
      LIMIT 1
      FOR UPDATE OF u
    `, [id, companyId]);
    return rows[0] || null;
  },

  async updateStaffStatus(id, companyId, status, client = pool) {
    const { rows } = await client.query(`
      UPDATE users u
      SET status = $3, updated_at = CURRENT_TIMESTAMP
      WHERE u.id = $1
        AND (u.company_id = $2 OR EXISTS (
          SELECT 1 FROM drivers d WHERE d.user_id = u.id AND d.company_id = $2
        ))
        AND u.role IN ('COMPANY_ADMIN', 'INSPECTOR', 'DRIVER')
      RETURNING u.id, u.full_name, u.role, u.status, u.company_id
    `, [id, companyId, status]);
    return rows[0] || null;
  },

  async findById(id, client = pool) {
    const sql = `
      SELECT id, full_name, email, phone, role, status, company_id, force_password_change, phone_verified_at, profile_image, created_at, updated_at
      FROM users
      WHERE id = $1 AND status != 'SUSPENDED'
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  }
  ,
  async findAuthById(id, client = pool) {
    const { rows } = await client.query(`SELECT id, email, password_hash, role, company_id, force_password_change FROM users WHERE id = $1 AND status != 'SUSPENDED' LIMIT 1`, [id]);
    return rows[0] || null;
  },
  async updatePassword(id, passwordHash, client = pool) {
    const { rows } = await client.query(
      `UPDATE users SET password_hash = $2, force_password_change = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id, role, company_id, force_password_change`,
      [id, passwordHash],
    );
    return rows[0] || null;
  },
  async resetPassword(id, passwordHash, client = pool) {
    const { rows } = await client.query(
      `UPDATE users SET password_hash = $2, force_password_change = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id, role`,
      [id, passwordHash],
    );
    return rows[0] || null;
  },
};
