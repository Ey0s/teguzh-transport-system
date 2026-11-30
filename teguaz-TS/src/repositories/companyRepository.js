import pool from '../config/db.js';

/**
 * CompanyRepository - Database access layer for 'bus_companies' table.
 */
export const companyRepository = {
  /**
   * Creates a new Bus Company record.
   * 
   * @param {Object} companyData - Company information
   * @param {Object} [client] - Optional transactional database client
   * @returns {Promise<Object>} Created company row
   */
  async create({ company_name, email, phone, address, license_number, logo, license_document }, client = pool) {
    const sql = `
      INSERT INTO bus_companies (company_name, email, phone, address, license_number, logo, license_document, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')
      RETURNING id, company_name, email, phone, address, license_number, logo, license_document, status, created_at, updated_at;
    `;
    const values = [company_name, email, phone, address, license_number, logo, license_document];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Retrieves a company record by primary key ID.
   * 
   * @param {string} id - UUID primary key
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Company row or null if not found
   */
  async findById(id, client = pool) {
    const sql = `
      SELECT id, company_name, email, phone, address, license_number, logo, status, created_at, updated_at
      FROM bus_companies
      WHERE id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Retrieves a company record by license number.
   * Useful for duplicates checking before onboarding.
   * 
   * @param {string} license_number - Registration license ID
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Company row or null if not found
   */
  async findByLicenseNumber(license_number, client = pool) {
    const sql = `
      SELECT id, company_name, email, phone, license_number, status
      FROM bus_companies
      WHERE license_number = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [license_number]);
    return rows[0] || null;
  },

  /**
   * Lists all companies. Support status filters.
   * 
   * @param {string} [status] - Optional company status filter
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Array>} List of company rows
   */
  async findAll(status, client = pool) {
    let sql = `
      SELECT id, company_name, email, phone, address, license_number, logo, status, created_at, updated_at
      FROM bus_companies
    `;
    const values = [];

    if (status) {
      sql += ` WHERE status = $1`;
      values.push(status);
    }

    sql += ` ORDER BY company_name ASC;`;

    const { rows } = await client.query(sql, values);
    return rows;
  },

  /**
   * Updates a company status (e.g., ACTIVE, SUSPENDED).
   * 
   * @param {string} id - UUID primary key
   * @param {string} status - New status code
   * @param {Object} [client] - Optional database client
   * @returns {Promise<Object|null>} Updated company row
   */
  async updateStatus(id, status, client = pool) {
    const sql = `
      UPDATE bus_companies
      SET status = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, company_name, email, phone, status, updated_at;
    `;
    const { rows } = await client.query(sql, [id, status]);
    return rows[0] || null;
  }
};
