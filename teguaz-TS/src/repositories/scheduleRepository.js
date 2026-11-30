import pool from '../config/db.js';

/**
 * ScheduleRepository - Database access layer for 'schedules' table.
 */
export const scheduleRepository = {
  /**
   * Defines a recurring route schedule template.
   */
  async create({ route_id, departure_time, arrival_time, price, days_of_week }, client = pool) {
    const sql = `
      INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
      VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
      RETURNING id, route_id, departure_time, arrival_time, price, days_of_week, status, created_at, updated_at;
    `;
    const values = [route_id, departure_time, arrival_time, price, days_of_week];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  async findActiveDuplicate({ route_id, departure_time, arrival_time }, client = pool) {
    const { rows } = await client.query(`
      SELECT id, route_id, departure_time, arrival_time, price, days_of_week, status
      FROM schedules
      WHERE route_id = $1
        AND departure_time = $2
        AND arrival_time = $3
        AND status = 'ACTIVE'
      LIMIT 1
    `, [route_id, departure_time, arrival_time]);
    return rows[0] || null;
  },

  /**
   * Retrieves a schedule template by primary key ID.
   * Auto joins route parameters (origin, destination) for layout details.
   */
  async findById(id, client = pool) {
    const sql = `
      SELECT s.id, s.route_id, s.departure_time, s.arrival_time, s.price, s.days_of_week, s.status,
             r.company_id, r.origin, r.destination, r.distance, r.estimated_duration
      FROM schedules s
      INNER JOIN routes r ON s.route_id = r.id
      WHERE s.id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  /**
   * Lists all active schedule templates belonging to a route.
   */
  async findAllByRouteId(routeId, client = pool) {
    const sql = `
      SELECT DISTINCT ON (route_id, departure_time, arrival_time)
             id, route_id, departure_time, arrival_time, price, days_of_week, status, created_at, updated_at
      FROM schedules
      WHERE route_id = $1 AND status = 'ACTIVE'
      ORDER BY route_id, departure_time, arrival_time, created_at ASC;
    `;
    const { rows } = await client.query(sql, [routeId]);
    return rows;
  },

  /**
   * List all schedule templates in the database.
   */
  async findAll(companyId = null, client = pool) {
    const sql = `
      SELECT DISTINCT ON (s.route_id, s.departure_time, s.arrival_time)
             s.id, s.route_id, s.departure_time, s.arrival_time, s.price, s.days_of_week, s.status,
             r.company_id, r.origin, r.destination
      FROM schedules s
      INNER JOIN routes r ON s.route_id = r.id
      WHERE s.status = 'ACTIVE'
        AND ($1::uuid IS NULL OR r.company_id = $1)
      ORDER BY s.route_id, s.departure_time, s.arrival_time, s.created_at ASC;
    `;
    const { rows } = await client.query(sql, [companyId]);
    return rows;
  }
};
