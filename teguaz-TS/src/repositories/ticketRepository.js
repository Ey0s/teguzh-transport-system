import pool from '../config/db.js';

/**
 * TicketRepository - Database access layer for 'tickets' table.
 */
export const ticketRepository = {
  /**
   * Spawns an official ticket record.
   */
  async create({ booking_id, ticket_number, qr_code, status = 'ACTIVE' }, client = pool) {
    const sql = `
      INSERT INTO tickets (booking_id, ticket_number, qr_code, status)
      VALUES ($1, $2, $3, $4)
      RETURNING id, booking_id, ticket_number, qr_code, status, issued_at, created_at;
    `;
    const values = [booking_id, ticket_number, qr_code, status];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Retrieves a ticket by its ID.
   */
  async findById(id, client = pool) {
    const sql = `
      SELECT t.id, t.booking_id, t.ticket_number, t.qr_code, t.status, t.issued_at, t.created_at,
             b.seat_number, b.boarding_city, b.total_price, b.booking_status,
             p.user_id as passenger_user_id, u.full_name as passenger_name, u.phone as passenger_phone,
             tr.trip_date, tr.trip_status,
             s.departure_time, s.arrival_time,
             r.origin, r.destination,
             bc.company_name, bc.id AS company_id
      FROM tickets t
      INNER JOIN bookings b ON t.booking_id = b.id
      INNER JOIN passengers p ON b.passenger_id = p.id
      INNER JOIN users u ON p.user_id = u.id
      INNER JOIN trips tr ON b.trip_id = tr.id
      INNER JOIN schedules s ON tr.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses bs ON tr.bus_id = bs.id
      INNER JOIN bus_companies bc ON bs.company_id = bc.id
      WHERE t.id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Retrieves a ticket by booking ID.
   */
  async findByBookingId(bookingId, client = pool) {
    const sql = `
      SELECT id, booking_id, ticket_number, qr_code, status, issued_at, created_at
      FROM tickets
      WHERE booking_id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [bookingId]);
    return rows[0] || null;
  },

  /**
   * Retrieves a ticket by its unique QR code cryptographic verification hash.
   */
  async findByQrCode(qrCode, client = pool, forUpdate = false) {
    const sql = `
      SELECT t.id, t.booking_id, t.ticket_number, t.qr_code, t.status, t.issued_at, t.created_at,
             b.seat_number,
             COALESCE((SELECT json_agg(bs.seat_number ORDER BY bs.seat_number) FROM booking_seats bs WHERE bs.booking_id = b.id), json_build_array(b.seat_number)) AS seat_numbers,
             b.total_price, b.boarding_city,
             u.full_name as passenger_name, u.phone as passenger_phone,
             tr.id as trip_id, tr.inspector_id, tr.trip_date, tr.trip_status,
             s.departure_time, s.arrival_time,
             r.origin, r.destination,
             bc.company_name, bc.id as company_id
      FROM tickets t
      INNER JOIN bookings b ON t.booking_id = b.id
      INNER JOIN passengers p ON b.passenger_id = p.id
      INNER JOIN users u ON p.user_id = u.id
      INNER JOIN trips tr ON b.trip_id = tr.id
      INNER JOIN schedules s ON tr.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses bs ON tr.bus_id = bs.id
      INNER JOIN bus_companies bc ON bs.company_id = bc.id
      WHERE t.qr_code = $1
      LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''};
    `;
    const { rows } = await client.query(sql, [qrCode]);
    return rows[0] || null;
  },

  /**
   * Updates a ticket's status (e.g., CANCELLED, EXPIRED).
   */
  async updateStatus(id, status, client = pool) {
    const sql = `
      UPDATE tickets
      SET status = $2
      WHERE id = $1
      RETURNING id, booking_id, ticket_number, status, issued_at, used_at;
    `;
    const { rows } = await client.query(sql, [id, status]);
    return rows[0] || null;
  },

  /**
   * Marks a ticket as USED and records the scan timestamp.
   * Always call inside a transaction to prevent race conditions on concurrent scans.
   */
  async markUsed(id, client = pool) {
    const sql = `
      UPDATE tickets
      SET status = 'USED', used_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND status = 'ACTIVE'
      RETURNING id, booking_id, ticket_number, status, issued_at, used_at;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Retrieves passenger ticket history.
   */
  async findByPassengerUserId(userId, client = pool) {
    const sql = `
      SELECT t.id, t.booking_id, t.ticket_number, t.qr_code, t.status, t.issued_at,
             b.seat_number,
             COALESCE((SELECT json_agg(bs.seat_number ORDER BY bs.seat_number) FROM booking_seats bs WHERE bs.booking_id = b.id), json_build_array(b.seat_number)) AS seat_numbers,
             b.total_price, b.boarding_city,
             tr.trip_date, s.departure_time, s.arrival_time,
             r.origin, r.destination,
             bc.company_name
      FROM tickets t
      INNER JOIN bookings b ON t.booking_id = b.id
      INNER JOIN passengers p ON b.passenger_id = p.id
      INNER JOIN trips tr ON b.trip_id = tr.id
      INNER JOIN schedules s ON tr.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses bs ON tr.bus_id = bs.id
      INNER JOIN bus_companies bc ON bs.company_id = bc.id
      WHERE p.user_id = $1
      ORDER BY t.issued_at DESC;
    `;
    const { rows } = await client.query(sql, [userId]);
    return rows;
  }
};
