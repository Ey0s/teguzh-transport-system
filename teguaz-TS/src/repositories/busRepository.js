import pool from '../config/db.js';

/**
 * BusRepository - Database access layer for 'buses' table (fleet).
 */
export const busRepository = {
  /**
   * Registers a new physical vehicle in the database.
   * 
   * @param {Object} busData - Bus asset metrics
   * @param {Object} [client] - Optional transactional database client
   * @returns {Promise<Object>} Created bus row
   */
  async create({ company_id, plate_number, bus_type, capacity, manufacture_year }, client = pool) {
    const sql = `
      INSERT INTO buses (company_id, plate_number, bus_type, capacity, manufacture_year, status)
      VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
      RETURNING id, company_id, plate_number, bus_type, capacity, manufacture_year, status, created_at, updated_at;
    `;
    const values = [company_id, plate_number, bus_type, capacity, manufacture_year];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Retrieves a bus by primary key ID.
   * 
   * @param {string} id - UUID primary key
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Bus row or null if not found
   */
  async findById(id, client = pool) {
    const sql = `
      SELECT id, company_id, plate_number, bus_type, capacity, manufacture_year, status, created_at, updated_at
      FROM buses
      WHERE id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Retrieves a bus by plate number (useful for uniqueness checks).
   * 
   * @param {string} plate_number - License plate code
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Bus row or null if not found
   */
  async findByPlateNumber(plate_number, client = pool) {
    const sql = `
      SELECT id, company_id, plate_number, bus_type, capacity, status
      FROM buses
      WHERE plate_number = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [plate_number]);
    return rows[0] || null;
  },

  /**
   * Lists all buses owned by a specific company with pagination.
   */
  async findAllByCompanyIdPaginated(companyId, { page = 1, limit = 20 } = {}, client = pool) {
    const offset = (Math.max(1, page) - 1) * Math.min(limit, 100);
    const countSql = `SELECT COUNT(*) FROM buses WHERE company_id = $1`;
    const dataSql = `
      SELECT id, company_id, plate_number, bus_type, capacity, manufacture_year, status, created_at, updated_at
      FROM buses
      WHERE company_id = $1
      ORDER BY plate_number ASC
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

  async updateStatus(id, status, client = pool) {
    const sql = `
      UPDATE buses
      SET status = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, company_id, plate_number, bus_type, capacity, manufacture_year, status, updated_at;
    `;
    const { rows } = await client.query(sql, [id, status]);
    return rows[0] || null;
  },

  /**
   * Soft-deletes (deactivates) a bus from operations.
   * 
   * @param {string} id - UUID primary key
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Deactivated bus row
   */
  async deactivate(id, client = pool) {
    const sql = `
      UPDATE buses
      SET status = 'OUT_OF_SERVICE', updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, plate_number, status, updated_at;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  }
};
