import pool from '../config/db.js';

export const supportRepository = {
  async create({ userId, bookingId = null, companyId = null, subject, description }) {
    const { rows } = await pool.query(`
      INSERT INTO support_requests (user_id, booking_id, company_id, subject, description)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, user_id, booking_id, company_id, subject, description, status, created_at
    `, [userId, bookingId, companyId, subject, description]);
    return rows[0];
  },
  async findPassengerBooking(bookingId, userId) {
    const { rows } = await pool.query(`
      SELECT b.id, support_bus.company_id
      FROM bookings b
      INNER JOIN passengers p ON p.id = b.passenger_id
      INNER JOIN trips support_trip ON support_trip.id = b.trip_id
      INNER JOIN buses support_bus ON support_bus.id = support_trip.bus_id
      WHERE b.id = $1 AND p.user_id = $2
      LIMIT 1
    `, [bookingId, userId]);
    return rows[0] || null;
  },
  async findById(id) {
    const { rows } = await pool.query(`
      SELECT s.id, s.user_id, s.booking_id, s.refund_id, s.subject, s.description,
             s.status, s.created_at, s.resolved_at,
             COALESCE(support_bus.company_id, s.company_id, u.company_id) AS company_id,
             r.status AS refund_status, r.amount AS refund_amount, r.attempt_count AS refund_attempt_count
      FROM support_requests s
      INNER JOIN users u ON u.id = s.user_id
      LEFT JOIN bookings support_booking ON support_booking.id = s.booking_id
      LEFT JOIN trips support_trip ON support_trip.id = support_booking.trip_id
      LEFT JOIN buses support_bus ON support_bus.id = support_trip.bus_id
      LEFT JOIN refunds r ON r.id = s.refund_id
      WHERE s.id = $1
    `, [id]);
    return rows[0] || null;
  },
  async list({ userId = null, companyId = null } = {}) {
    const values = [];
    const filters = [];
    if (userId) {
      values.push(userId);
      filters.push(`s.user_id = $${values.length}`);
      filters.push(`s.subject <> 'Refund requires review'`);
    }
    if (companyId) { values.push(companyId); filters.push(`COALESCE(support_bus.company_id, s.company_id, u.company_id) = $${values.length}`); }
    const { rows } = await pool.query(`
      SELECT s.id, s.user_id, s.booking_id, s.refund_id, s.subject, s.description,
             s.status, s.created_at, s.resolved_at, u.full_name, u.email,
             COALESCE(support_bus.company_id, s.company_id, u.company_id) AS company_id,
             support_company.company_name,
             r.status AS refund_status, r.amount AS refund_amount, r.attempt_count AS refund_attempt_count
      FROM support_requests s
      INNER JOIN users u ON u.id = s.user_id
      LEFT JOIN bookings support_booking ON support_booking.id = s.booking_id
      LEFT JOIN trips support_trip ON support_trip.id = support_booking.trip_id
      LEFT JOIN buses support_bus ON support_bus.id = support_trip.bus_id
      LEFT JOIN bus_companies support_company ON support_company.id = COALESCE(support_bus.company_id, s.company_id, u.company_id)
      LEFT JOIN refunds r ON r.id = s.refund_id
      ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
      ORDER BY s.created_at DESC
    `, values);
    return rows;
  },
  async assignCompany(id, companyId, userId) {
    const { rows } = await pool.query(`
      UPDATE support_requests
      SET company_id = $2
      WHERE id = $1 AND user_id = $3 AND booking_id IS NULL AND company_id IS NULL
      RETURNING id, user_id, booking_id, company_id, status, created_at
    `, [id, companyId, userId]);
    return rows[0] || null;
  },
  async updateStatus(id, status) {
    const resolvesCase = status === 'RESOLVED' || status === 'CLOSED';
    const { rows } = await pool.query(`
      UPDATE support_requests
      SET status = $2,
          resolved_at = CASE WHEN $3::boolean THEN CURRENT_TIMESTAMP ELSE NULL END
      WHERE id = $1
      RETURNING id, status, resolved_at
    `, [id, status, resolvesCase]);
    return rows[0] || null;
  },
};