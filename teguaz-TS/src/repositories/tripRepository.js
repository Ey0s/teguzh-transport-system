import pool from '../config/db.js';

/**
 * TripRepository - Database access layer for 'trips' table (executions of schedules).
 */
export const tripRepository = {
  async findPassengerManifest(tripId, client = pool) {
    const { rows } = await client.query(`
      SELECT b.id AS booking_id, b.booking_reference, b.boarding_city, b.booking_status,
             u.id AS passenger_user_id, u.full_name AS passenger_name, u.phone AS passenger_phone,
             p.id AS passenger_id, pay.payment_status,
             t.id AS ticket_id, t.ticket_number, t.status AS ticket_status, t.used_at,
             COALESCE(json_agg(bs.seat_number ORDER BY bs.seat_number) FILTER (WHERE bs.seat_number IS NOT NULL), '[]'::json) AS seat_numbers
      FROM bookings b
      INNER JOIN passengers p ON p.id = b.passenger_id
      INNER JOIN users u ON u.id = p.user_id
      LEFT JOIN payments pay ON pay.booking_id = b.id
      LEFT JOIN tickets t ON t.booking_id = b.id
      LEFT JOIN booking_seats bs ON bs.booking_id = b.id
      WHERE b.trip_id = $1
        AND b.booking_status = 'CONFIRMED'
      GROUP BY b.id, u.id, p.id, pay.payment_status, t.id, t.ticket_number, t.status, t.used_at
      ORDER BY MIN(bs.seat_number), u.full_name
    `, [tripId]);
    return rows;
  },

  async findSeatMap(id, client = pool) {
    const { rows } = await client.query(`
      SELECT t.id AS trip_id, b.capacity,
             COALESCE(json_agg(json_build_object('seat_number', seats.seat_number, 'status', seats.status) ORDER BY seats.seat_number) FILTER (WHERE seats.seat_number IS NOT NULL), '[]'::json) AS seats
      FROM trips t
      INNER JOIN buses b ON t.bus_id = b.id
      LEFT JOIN (
        SELECT bs.trip_id, bs.seat_number,
          CASE WHEN bk.booking_status = 'CONFIRMED' THEN 'CONFIRMED' ELSE 'HELD' END AS status
        FROM booking_seats bs
        INNER JOIN bookings bk ON bk.id = bs.booking_id
        WHERE bk.booking_status IN ('PENDING', 'CONFIRMED')
          AND (bk.booking_status = 'CONFIRMED' OR bk.expires_at IS NULL OR bk.expires_at > CURRENT_TIMESTAMP)
      ) seats ON seats.trip_id = t.id
      WHERE t.id = $1
      GROUP BY t.id, b.capacity
    `, [id]);
    if (!rows[0]) return null;
    const occupied = new Map(rows[0].seats.map((seat) => [seat.seat_number, seat.status]));
    return {
      trip_id: rows[0].trip_id,
      capacity: rows[0].capacity,
      seats: Array.from({ length: rows[0].capacity }, (_, index) => ({
        seat_number: index + 1,
        status: occupied.get(index + 1) || 'AVAILABLE',
      })),
    };
  },

  async findTracking(id, client = pool) {
    const { rows } = await client.query(`
      SELECT t.id AS trip_id, t.trip_status, t.trip_date, t.current_latitude, t.current_longitude, t.current_speed,
             t.actual_departure, t.actual_arrival, t.updated_at,
             r.origin, r.destination, r.distance, r.estimated_duration,
             s.departure_time, s.arrival_time, s.price,
             b.plate_number, b.bus_type, b.capacity, b.company_id,
             c.company_name, c.logo AS logo_url,
             u.full_name AS driver_name, u.phone AS driver_phone,
             d.id AS driver_id, d.user_id AS driver_user_id,
             i.id AS inspector_id, i.full_name AS inspector_name
      FROM trips t
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses b ON t.bus_id = b.id
      INNER JOIN bus_companies c ON b.company_id = c.id
      LEFT JOIN drivers d ON t.driver_id = d.id
      LEFT JOIN users u ON d.user_id = u.id
      LEFT JOIN users i ON t.inspector_id = i.id
      WHERE t.id = $1
      LIMIT 1
    `, [id]);
    return rows[0] || null;
  },

  async hasPassengerBooking(userId, passengerId, tripId, client = pool) {
    const sql = `
      SELECT 1
      FROM bookings b
      INNER JOIN passengers p ON b.passenger_id = p.id
      WHERE (p.user_id = $1 OR b.passenger_id = $2)
        AND b.trip_id = $3
        AND b.booking_status IN ('CONFIRMED', 'PENDING')
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [
      userId,
      passengerId || '00000000-0000-0000-0000-000000000000',
      tripId
    ]);
    return rows.length > 0;
  },

  async findTrackableTripsForUser(user, client = pool) {
    if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
      const sql = `
        SELECT t.id AS trip_id, t.trip_status, t.trip_date, t.current_latitude, t.current_longitude,
               t.actual_departure, t.actual_arrival,
               r.origin, r.destination, s.departure_time, s.arrival_time,
               b.plate_number, b.bus_type, c.company_name, b.company_id,
               u.full_name AS driver_name
        FROM trips t
        INNER JOIN schedules s ON t.schedule_id = s.id
        INNER JOIN routes r ON s.route_id = r.id
        INNER JOIN buses b ON t.bus_id = b.id
        INNER JOIN bus_companies c ON b.company_id = c.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        LEFT JOIN users u ON d.user_id = u.id
        WHERE t.trip_status IN ('EN_ROUTE', 'BOARDING', 'SCHEDULED', 'DELAYED')
        ORDER BY t.trip_date ASC, s.departure_time ASC
      `;
      const { rows } = await client.query(sql);
      return rows;
    }

    if (user.role === 'COMPANY_ADMIN') {
      const sql = `
        SELECT t.id AS trip_id, t.trip_status, t.trip_date, t.current_latitude, t.current_longitude,
               t.actual_departure, t.actual_arrival,
               r.origin, r.destination, s.departure_time, s.arrival_time,
               b.plate_number, b.bus_type, c.company_name, b.company_id,
               u.full_name AS driver_name
        FROM trips t
        INNER JOIN schedules s ON t.schedule_id = s.id
        INNER JOIN routes r ON s.route_id = r.id
        INNER JOIN buses b ON t.bus_id = b.id
        INNER JOIN bus_companies c ON b.company_id = c.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        LEFT JOIN users u ON d.user_id = u.id
        WHERE b.company_id = $1
          AND t.trip_status IN ('EN_ROUTE', 'BOARDING', 'SCHEDULED', 'DELAYED')
        ORDER BY t.trip_date ASC, s.departure_time ASC;
      `;
      const { rows } = await client.query(sql, [user.companyId]);
      return rows;
    }

    if (user.role === 'INSPECTOR') {
      const sql = `
        SELECT t.id AS trip_id, t.trip_status, t.trip_date, t.current_latitude, t.current_longitude,
               t.actual_departure, t.actual_arrival,
               r.origin, r.destination, s.departure_time, s.arrival_time,
               b.plate_number, b.bus_type, c.company_name, b.company_id,
               u.full_name AS driver_name
        FROM trips t
        INNER JOIN schedules s ON t.schedule_id = s.id
        INNER JOIN routes r ON s.route_id = r.id
        INNER JOIN buses b ON t.bus_id = b.id
        INNER JOIN bus_companies c ON b.company_id = c.id
        LEFT JOIN drivers d ON t.driver_id = d.id
        LEFT JOIN users u ON d.user_id = u.id
        WHERE t.inspector_id = $1
          AND t.trip_status IN ('EN_ROUTE', 'BOARDING', 'SCHEDULED', 'DELAYED')
        ORDER BY t.trip_date ASC, s.departure_time ASC;
      `;
      const { rows } = await client.query(sql, [user.id]);
      return rows;
    }

    // PASSENGER / Person
    const sql = `
      SELECT DISTINCT t.id AS trip_id, t.trip_status, t.trip_date, t.current_latitude, t.current_longitude,
             t.actual_departure, t.actual_arrival,
             r.origin, r.destination, s.departure_time, s.arrival_time,
             b.plate_number, b.bus_type, c.company_name, b.company_id,
             u.full_name AS driver_name,
             bk.id AS booking_id, bk.booking_reference, bk.seat_number, bk.boarding_city, bk.booking_status
      FROM trips t
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses b ON t.bus_id = b.id
      INNER JOIN bus_companies c ON b.company_id = c.id
      LEFT JOIN drivers d ON t.driver_id = d.id
      LEFT JOIN users u ON d.user_id = u.id
      INNER JOIN bookings bk ON bk.trip_id = t.id
      INNER JOIN passengers p ON bk.passenger_id = p.id
      WHERE (p.user_id = $1 OR bk.passenger_id = $2)
        AND bk.booking_status IN ('CONFIRMED', 'PENDING')
        AND t.trip_status IN ('EN_ROUTE', 'BOARDING', 'SCHEDULED', 'DELAYED', 'COMPLETED')
      ORDER BY t.trip_date DESC, s.departure_time ASC;
    `;
    const { rows } = await client.query(sql, [
      user.id,
      user.passengerId || '00000000-0000-0000-0000-000000000000'
    ]);
    return rows;
  },

  /**
   * Spawns a physical trip.
   */
  async create({ schedule_id, bus_id, driver_id, inspector_id, trip_date, trip_status = 'SCHEDULED' }, client = pool) {
    const sql = `
      INSERT INTO trips (schedule_id, bus_id, driver_id, inspector_id, trip_date, trip_status)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, schedule_id, bus_id, driver_id, inspector_id, trip_date, trip_status, created_at, updated_at;
    `;
    const values = [schedule_id, bus_id, driver_id, inspector_id, trip_date, trip_status];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Retrieves detail information for a single trip.
   * Auto-joins schedules, routes, buses, and companies.
   */
  async findById(id, client = pool) {
    const sql = `
      SELECT t.id, t.trip_date, t.schedule_id, t.bus_id, t.driver_id, t.inspector_id, t.trip_status, 
             t.actual_departure, t.actual_arrival, t.current_latitude, t.current_longitude,
             s.departure_time, s.arrival_time, s.price, s.days_of_week,
             r.origin, r.destination, r.distance, r.estimated_duration,
             b.plate_number, b.bus_type, b.capacity,
             c.id AS company_id, c.company_name, c.logo as company_logo
      FROM trips t
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses b ON t.bus_id = b.id
      INNER JOIN bus_companies c ON b.company_id = c.id
      WHERE t.id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Performs high-performance passenger search with dynamic criteria filters.
   * Joins routes, schedules, buses, and companies.
   */
  async findAll({ origin, destination, trip_status, date }, client = pool) {
    let sql = `
      SELECT t.id, t.trip_status, t.trip_date,
             s.departure_time, s.arrival_time, s.price,
             r.origin, r.destination, r.distance, r.estimated_duration,
             b.plate_number, b.bus_type, b.capacity,
             c.company_name, c.logo as company_logo,
             (b.capacity - COALESCE((SELECT COUNT(*) FROM booking_seats occupied_count
                                    INNER JOIN bookings occupied_booking ON occupied_booking.id = occupied_count.booking_id
                                    WHERE occupied_count.trip_id = t.id AND occupied_booking.booking_status IN ('PENDING', 'CONFIRMED')
                                      AND (occupied_booking.booking_status = 'CONFIRMED' OR occupied_booking.expires_at IS NULL OR occupied_booking.expires_at > CURRENT_TIMESTAMP)), 0)) as available_seats,
             COALESCE((SELECT json_agg(occupied.seat_number ORDER BY occupied.seat_number)
                       FROM booking_seats occupied
                       INNER JOIN bookings occupied_booking ON occupied_booking.id = occupied.booking_id
                       WHERE occupied.trip_id = t.id AND occupied_booking.booking_status IN ('PENDING', 'CONFIRMED')
                         AND (occupied_booking.booking_status = 'CONFIRMED' OR occupied_booking.expires_at IS NULL OR occupied_booking.expires_at > CURRENT_TIMESTAMP)), '[]'::json) AS occupied_seats
      FROM trips t
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses b ON t.bus_id = b.id
      INNER JOIN bus_companies c ON b.company_id = c.id
      WHERE t.trip_date >= CURRENT_DATE
    `;
    const values = [];
    let paramIndex = 1;

    if (origin) {
      sql += ` AND LOWER(TRIM(r.origin)) = LOWER(TRIM($${paramIndex}))`;
      values.push(origin.trim());
      paramIndex++;
    }

    if (destination) {
      sql += ` AND LOWER(TRIM(r.destination)) = LOWER(TRIM($${paramIndex}))`;
      values.push(destination.trim());
      paramIndex++;
    }

    if (trip_status) {
      sql += ` AND t.trip_status = $${paramIndex}`;
      values.push(trip_status);
      paramIndex++;
    }

    if (date) {
      // Filters for trips dispatched on a specific calendar date (matching trip_date column)
      sql += ` AND t.trip_date = $${paramIndex}::DATE`;
      values.push(date);
      paramIndex++;
    }

    sql += ` ORDER BY s.departure_time ASC;`;

    const { rows } = await client.query(sql, values);
    return rows;
  },

  async findOperations({ companyId, driverId, inspectorId, statuses }, client = pool) {
    const values = [];
    const filters = [];
    if (companyId) {
      values.push(companyId);
      filters.push(`b.company_id = $${values.length}`);
    }
    if (driverId) {
      values.push(driverId);
      filters.push(`d.id = $${values.length}`);
    }
    if (inspectorId) {
      values.push(inspectorId);
      filters.push(`t.inspector_id = $${values.length}`);
    }
    if (statuses?.length) {
      values.push(statuses);
      filters.push(`t.trip_status = ANY($${values.length}::varchar[])`);
    }

    const sql = `
      SELECT t.id, t.trip_date, t.trip_status, t.actual_departure, t.actual_arrival,
             t.current_latitude, t.current_longitude, t.updated_at,
             s.departure_time, s.arrival_time,
             r.origin, r.destination,
             b.id AS bus_id, b.plate_number, b.bus_type, b.capacity,
             d.id AS driver_id, u.full_name AS driver_name,
             i.id AS inspector_id, i.full_name AS inspector_name,
             c.id AS company_id, c.company_name,
             (b.capacity - COALESCE((SELECT COUNT(*) FROM bookings bk
              WHERE bk.trip_id = t.id AND bk.booking_status IN ('PENDING', 'CONFIRMED')
                AND (bk.booking_status = 'CONFIRMED' OR bk.expires_at IS NULL OR bk.expires_at > CURRENT_TIMESTAMP)), 0)) AS available_seats
      FROM trips t
      INNER JOIN schedules s ON t.schedule_id = s.id
      INNER JOIN routes r ON s.route_id = r.id
      INNER JOIN buses b ON t.bus_id = b.id
      INNER JOIN drivers d ON t.driver_id = d.id
      INNER JOIN users u ON d.user_id = u.id
      LEFT JOIN users i ON t.inspector_id = i.id
      INNER JOIN bus_companies c ON b.company_id = c.id
      ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
      ORDER BY t.trip_date DESC, s.departure_time ASC;
    `;
    const { rows } = await client.query(sql, values);
    return rows;
  },

  /**
   * Returns true when a driver has at least one trip that is currently active
   * (not COMPLETED or CANCELLED). Used to detect stale ON_TRIP status.
   */
  async hasActiveTrip(driverId, client = pool) {
    const { rows } = await client.query(`
      SELECT 1
      FROM trips
      WHERE driver_id = $1
        AND trip_status NOT IN ('COMPLETED', 'CANCELLED')
        AND trip_date >= CURRENT_DATE
      LIMIT 1
    `, [driverId]);
    return rows.length > 0;
  },

  /**
   * Checks if a resource (driver or bus) is already assigned to another active trip on a specific date 
   * whose schedule departure and arrival times overlap with the proposed times.
   * 
   * Uses standard time intersection: (StartA < EndB) AND (EndA > StartB)
   * 
   * @returns {Promise<boolean>} True if there is an overlapping trip, false otherwise
   */
  async hasScheduleOverlap({ resourceField, resourceId, date, departureTime, arrivalTime }, client = pool) {
    // Validate field name to avoid query building issues
    const fieldColumn = resourceField === 'driver_id' || resourceField === 'inspector_id'
      ? resourceField
      : 'bus_id';

    const sql = `
      SELECT t.id 
      FROM trips t
      INNER JOIN schedules s ON t.schedule_id = s.id
      WHERE t.${fieldColumn} = $1
        AND t.trip_status != 'CANCELLED'
        AND t.trip_date = $2::DATE
        AND (s.departure_time < $4 AND s.arrival_time > $3)
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [resourceId, date, departureTime, arrivalTime]);
    return rows.length > 0;
  },

  /**
   * Updates a trip's status (e.g., EN_ROUTE, DELAYED, COMPLETED) and optional actual times.
   */
  async updateStatus(id, { trip_status, actual_departure, actual_arrival, current_latitude, current_longitude, current_speed }, client = pool) {
    const sql = `
      UPDATE trips
      SET trip_status = COALESCE($2, trip_status),
          actual_departure = COALESCE($3, actual_departure),
          actual_arrival = COALESCE($4, actual_arrival),
          current_latitude = COALESCE($5, current_latitude),
          current_longitude = COALESCE($6, current_longitude),
          current_speed = COALESCE($7, current_speed),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
      RETURNING id, trip_status, actual_departure, actual_arrival, current_latitude, current_longitude, updated_at;
    `;
    const values = [id, trip_status, actual_departure, actual_arrival, current_latitude, current_longitude, current_speed];
    const { rows } = await client.query(sql, values);
    return rows[0] || null;
  }
};
