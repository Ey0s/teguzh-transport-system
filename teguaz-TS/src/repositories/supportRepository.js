import pool from '../config/db.js';

export const supportRepository = {
  async create({ userId, subject, description }) {
    const { rows } = await pool.query(`INSERT INTO support_requests (user_id, subject, description) VALUES ($1, $2, $3) RETURNING id, user_id, subject, description, status, created_at`, [userId, subject, description]);
    return rows[0];
  },
  async findById(id) {
    const { rows } = await pool.query(`SELECT s.id, s.user_id, s.subject, s.description, s.status, s.created_at, s.resolved_at, u.company_id FROM support_requests s INNER JOIN users u ON u.id = s.user_id WHERE s.id = $1`, [id]);
    return rows[0] || null;
  },
  async list({ userId = null, companyId = null } = {}) {
    const values = [];
    const filters = [];
    if (userId) { values.push(userId); filters.push(`s.user_id = $${values.length}`); }
    if (companyId) { values.push(companyId); filters.push(`u.company_id = $${values.length}`); }
    const { rows } = await pool.query(`SELECT s.id, s.user_id, s.subject, s.description, s.status, s.created_at, s.resolved_at, u.full_name, u.email, u.company_id FROM support_requests s INNER JOIN users u ON u.id = s.user_id ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''} ORDER BY s.created_at DESC`, values);
    return rows;
  },
  async updateStatus(id, status) {
    const { rows } = await pool.query(`UPDATE support_requests SET status = $2, resolved_at = CASE WHEN $2 IN ('RESOLVED', 'CLOSED') THEN CURRENT_TIMESTAMP ELSE NULL END WHERE id = $1 RETURNING id, status, resolved_at`, [id, status]);
    return rows[0] || null;
  },
};