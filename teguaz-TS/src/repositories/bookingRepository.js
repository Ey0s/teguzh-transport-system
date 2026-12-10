import pool from '../config/db.js';

/**
 * BookingRepository - Database access layer for 'bookings' table.
 *
 * SEAT CONCURRENCY GUARANTEE
 * ─────────────────────────
 * Double-booking is prevented at two levels:
 *
 * 1. Application-level optimistic check (isSeatOccupied) — fast path that
 *    rejects obviously occupied seats before entering the transaction.
 *
 * 2. Database-level unique index — the authoritative guard:
 *
 *      UNIQUE (trip_id, seat_number) on booking_seats
 *
 *    This index is created in the fresh-install schema (initDb.js) and restored
 *    by migration 006_restore_booking_seat_constraint.sql if it was ever dropped.
 *    Any two concurrent INSERT statements for the same (trip_id, seat_number)
 *    will race to acquire an exclusive lock on the index page; exactly one will
 *    succeed and the other will receive a unique-constraint violation (PG error
 *    code 23505). bookingService.createBooking() catches code 23505 and converts
 *    it to a 409 "Concurrent seat booking conflict" response.
 *
 *    The constraint is intentionally on booking_seats rather than bookings so
 *    that EXPIRED/CANCELLED bookings are automatically released when
 *    releaseSeats() deletes those rows, making the seats available again.
 */
export const bookingRepository = {
  /**
   * Reserves a seat on a trip.
   */
  async create({ passenger_id, trip_id, seat_number, boarding_city, total_price, booking_status = 'PENDING', expires_at = null, booking_reference, idempotency_key = null }, client = pool) {
    const sql = `
      INSERT INTO bookings (passenger_id, trip_id, seat_number, boarding_city, total_price, booking_status, expires_at, booking_reference, idempotency_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id, passenger_id, trip_id, seat_number, boarding_city, total_price, booking_status, booking_date, expires_at, booking_reference, idempotency_key, created_at, updated_at;
    `;
    const values = [passenger_id, trip_id, seat_number, boarding_city, total_price, booking_status, expires_at, booking_reference, idempotency_key];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  async findByIdempotencyKey(passengerId, idempotencyKey, client = pool) {
    const { rows } = await client.query(
      'SELECT id, passenger_id, trip_id, seat_number, boarding_city, total_price, booking_status, booking_date, expires_at, booking_reference, idempotency_key FROM bookings WHERE passenger_id = $1 AND idempotency_key = $2 LIMIT 1',
      [passengerId, idempotencyKey],
    );
    return rows[0] || null;
  },

  /**
   * Finds a booking by ID.
   */
  async findById(id, client = pool, forUpdate = false) {
    const sql = `
            SELECT b.id, b.passenger_id, b.trip_id, b.seat_number,
              COALESCE((SELECT json_agg(bs.seat_number ORDER BY bs.seat_number) FROM booking_seats bs WHERE bs.booking_id = b.id), json_build_array(b.seat_number)) AS seat_numbers,
              b.booking_status, b.booking_date, b.expires_at, b.booking_reference, b.boarding_city, b.total_price, b.created_at, b.updated_at,
                  p.user_id as passenger_user_id, u.full_name as passenger_name, u.email as passenger_email, u.phone as passenger_phone,
                  (SELECT pay.payment_method FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_method,
                  (SELECT pay.payment_status FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_status,
                  (SELECT pay.transaction_reference FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS transaction_reference,
                  (SELECT pay.paid_at FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS paid_at,
                  t.trip_date, t.trip_status, s.departure_time, s.arrival_time,
                  r.origin, r.destination, bc.company_name, bc.id AS company_id
      FROM bookings b
      INNER JOIN passengers p ON b.passenger_id = p.id
      INNER JOIN users u ON p.user_id = u.id
                INNER JOIN trips t ON b.trip_id = t.id
                INNER JOIN schedules s ON t.schedule_id = s.id
                INNER JOIN routes r ON s.route_id = r.id
                INNER JOIN buses bs ON t.bus_id = bs.id
                INNER JOIN bus_companies bc ON bs.company_id = bc.id
      WHERE b.id = $1
      LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''};
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Retrieves all bookings for a passenger.
   */
  async findByPassengerId(passengerId, client = pool) {
    const sql = `
            SELECT b.id, b.passenger_id, b.trip_id, b.seat_number,
              COALESCE((SELECT json_agg(bs.seat_number ORDER BY bs.seat_number) FROM booking_seats bs WHERE bs.booking_id = b.id), json_build_array(b.seat_number)) AS seat_numbers,
               b.booking_status, b.booking_date, b.booking_reference, b.boarding_city, b.total_price, b.created_at,
               (SELECT tk.ticket_number FROM tickets tk WHERE tk.booking_id = b.id LIMIT 1) AS ticket_number,
               (SELECT tk.status FROM tickets tk WHERE tk.booking_id = b.id LIMIT 1) AS ticket_status,
              (SELECT pay.payment_method FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_method,
              (SELECT pay.payment_status FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_status,
              (SELECT pay.transaction_reference FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS transaction_reference,
              (SELECT pay.paid_at FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS paid_at,
             t.trip_date, t.trip_status,
             s.departure_time, s.arrival_time,
             r.origin, r.destination,
             bc.company_name
      FROM bookings b
      INNER JOIN trips t ON b.trip_id = t.id
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses bs ON t.bus_id = bs.id
      INNER JOIN bus_companies bc ON bs.company_id = bc.id
      WHERE b.passenger_id = $1
      ORDER BY b.created_at DESC;
    `;
    const { rows } = await client.query(sql, [passengerId]);
    return rows;
  },

  /**
   * Checks if a seat on a specific trip is occupied/reserved.
   */
  async isSeatOccupied(tripId, seatNumber, client = pool) {
    const sql = `
      SELECT bs.id
      FROM booking_seats bs
      INNER JOIN bookings b ON b.id = bs.booking_id
      WHERE bs.trip_id = $1
        AND bs.seat_number = $2
        AND b.booking_status IN ('PENDING', 'CONFIRMED')
        AND (b.booking_status = 'CONFIRMED' OR b.expires_at IS NULL OR b.expires_at > CURRENT_TIMESTAMP)
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [tripId, seatNumber]);
    return rows.length > 0;
  },

  async reserveSeats({ booking_id, trip_id, seat_numbers }, client = pool) {
    const values = [];
    const rows = seat_numbers.map((seatNumber, index) => {
      const offset = index * 3;
      values.push(booking_id, trip_id, seatNumber);
      return `($${offset + 1}, $${offset + 2}, $${offset + 3})`;
    });
    await client.query(
      `INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ${rows.join(', ')}`,
      values,
    );
  },

  async expirePending(client = pool) {
    const { rows } = await client.query(`
      UPDATE bookings
      SET booking_status = 'EXPIRED', updated_at = CURRENT_TIMESTAMP
      WHERE booking_status = 'PENDING' AND expires_at IS NOT NULL AND expires_at <= CURRENT_TIMESTAMP
      RETURNING id
    `);
    return rows;
  },

  async releaseSeats(bookingId, client = pool) {
    await client.query('DELETE FROM booking_seats WHERE booking_id = $1', [bookingId]);
  },

  /**
   * Updates booking status (e.g., CONFIRMED, CANCELLED, EXPIRED).
   */
  async updateStatus(id, status, client = pool) {
    const sql = `
      UPDATE bookings
      SET booking_status = $2,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, passenger_id, trip_id, seat_number, booking_status, total_price, updated_at;
    `;
    const { rows } = await client.query(sql, [id, status]);
    return rows[0] || null;
  },

  /**
   * Paginated booking history for a passenger.
   */
  async findByPassengerIdPaginated(passengerId, { page = 1, limit = 20 } = {}, client = pool) {
    const offset = (Math.max(1, page) - 1) * Math.min(limit, 100);
    const countSql = `SELECT COUNT(*) FROM bookings WHERE passenger_id = $1`;
    const dataSql = `
            SELECT b.id, b.passenger_id, b.trip_id, b.seat_number,
              COALESCE((SELECT json_agg(bs.seat_number ORDER BY bs.seat_number) FROM booking_seats bs WHERE bs.booking_id = b.id), json_build_array(b.seat_number)) AS seat_numbers,
              b.booking_status, b.booking_date, b.boarding_city, b.total_price, b.created_at,
             (SELECT pay.payment_method FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_method,
             (SELECT pay.payment_status FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_status,
             (SELECT pay.transaction_reference FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS transaction_reference,
             (SELECT pay.paid_at FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS paid_at,
             t.trip_date, t.trip_status, s.departure_time, s.arrival_time,
             r.origin, r.destination, bc.company_name
      FROM bookings b
      INNER JOIN trips t ON b.trip_id = t.id
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses bs ON t.bus_id = bs.id
      INNER JOIN bus_companies bc ON bs.company_id = bc.id
      WHERE b.passenger_id = $1
      ORDER BY b.created_at DESC
      LIMIT $2 OFFSET $3;
    `;
    const [{ rows: [{ count }] }, { rows }] = await Promise.all([
      client.query(countSql, [passengerId]),
      client.query(dataSql, [passengerId, Math.min(limit, 100), offset]),
    ]);
    const total = parseInt(count, 10);
    return {
      data: rows,
      pagination: { total, page: Math.max(1, page), limit: Math.min(limit, 100), pages: Math.ceil(total / limit) },
    };
  },

  /**
   * Paginated admin booking search with optional filters.
   */
  async findAllPaginated({ company_id, trip_id, passenger_id, status, page = 1, limit = 20 } = {}, client = pool) {
    const safeLimit  = Math.min(parseInt(limit, 10) || 20, 100);
    const safePage   = Math.max(parseInt(page, 10) || 1, 1);
    const offset     = (safePage - 1) * safeLimit;
    const values     = [];
    let   paramIndex = 1;
    let   where      = 'WHERE 1=1';

    if (company_id)   { where += ` AND bc.id = $${paramIndex++}`;           values.push(company_id); }
    if (trip_id)      { where += ` AND b.trip_id = $${paramIndex++}`;        values.push(trip_id); }
    if (passenger_id) { where += ` AND b.passenger_id = $${paramIndex++}`;   values.push(passenger_id); }
    if (status)       { where += ` AND b.booking_status = $${paramIndex++}`; values.push(status); }

    const baseFrom = `
      FROM bookings b
      INNER JOIN passengers p ON b.passenger_id = p.id
      INNER JOIN users u ON p.user_id = u.id
      INNER JOIN trips t ON b.trip_id = t.id
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses bs ON t.bus_id = bs.id
      INNER JOIN bus_companies bc ON bs.company_id = bc.id
      ${where}
    `;
    const countSql = `SELECT COUNT(*) ${baseFrom}`;
    const dataSql  = `
      SELECT b.id, b.passenger_id, b.trip_id, b.seat_number, b.boarding_city, b.booking_status, b.booking_date, b.total_price, b.created_at,
             u.full_name as passenger_name, u.phone as passenger_phone,
             (SELECT pay.payment_method FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_method,
             (SELECT pay.payment_status FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS payment_status,
             (SELECT pay.transaction_reference FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS transaction_reference,
             (SELECT pay.paid_at FROM payments pay WHERE pay.booking_id = b.id LIMIT 1) AS paid_at,
             t.trip_date, s.departure_time, r.origin, r.destination,
             bc.company_name, bc.id as company_id
      ${baseFrom}
      ORDER BY b.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1};
    `;
    const [{ rows: [{ count }] }, { rows }] = await Promise.all([
      client.query(countSql, values),
      client.query(dataSql, [...values, safeLimit, offset]),
    ]);
    const total = parseInt(count, 10);
    return {
      data: rows,
      pagination: { total, page: safePage, limit: safeLimit, pages: Math.ceil(total / safeLimit) },
    };
}};
