import pool from '../config/db.js';

export const feedbackRepository = {
  async create({ passengerId, tripId, rating, message }) {
    const { rows } = await pool.query(`INSERT INTO feedback (passenger_id, trip_id, rating, message) SELECT $1, $2, $3, $4 WHERE EXISTS (SELECT 1 FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.passenger_id = $1 AND b.trip_id = $2 AND b.booking_status = 'CONFIRMED' AND t.trip_status = 'COMPLETED') RETURNING id, passenger_id, trip_id, rating, message, created_at`, [passengerId, tripId, rating, message || null]);
    return rows[0] || null;
  },
  async list({ companyId = null, tripId = null } = {}) {
    const values = [];
    const filters = [];
    if (companyId) { values.push(companyId); filters.push(`bs.company_id = $${values.length}`); }
    if (tripId) { values.push(tripId); filters.push(`f.trip_id = $${values.length}`); }
    const { rows } = await pool.query(`SELECT f.id, f.trip_id, f.rating, f.message, f.created_at, u.full_name AS passenger_name, r.origin, r.destination, bs.company_id FROM feedback f INNER JOIN passengers p ON p.id = f.passenger_id INNER JOIN users u ON u.id = p.user_id INNER JOIN trips t ON t.id = f.trip_id INNER JOIN buses bs ON bs.id = t.bus_id INNER JOIN schedules s ON s.id = t.schedule_id INNER JOIN routes r ON r.id = s.route_id ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''} ORDER BY f.created_at DESC`, values);
    return rows;
  },
};