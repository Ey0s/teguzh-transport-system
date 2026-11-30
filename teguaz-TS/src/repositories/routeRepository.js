import pool from '../config/db.js';

/**
 * RouteRepository - Database access layer for 'routes' table.
 */
export const routeRepository = {
  /**
   * Defines a new travel route.
   */
  async create({ origin, destination, distance, estimated_duration, company_id = null }, client = pool) {
    const sql = `
      INSERT INTO routes (origin, destination, distance, estimated_duration, company_id, status)
      VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
      RETURNING id, company_id, origin, destination, distance, estimated_duration, status, created_at, updated_at;
    `;
    const values = [origin, destination, distance, estimated_duration, company_id];
    const { rows } = await client.query(sql, values);
    return rows[0];
  },

  /**
   * Retrieves a route by primary key ID.
   */
  async findById(id, client = pool) {
    const sql = `
      SELECT id, company_id, origin, destination, distance, estimated_duration, status, created_at, updated_at
      FROM routes
      WHERE id = $1
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [id]);
    return rows[0] || null;
  },

  async isUsedByCompany(routeId, companyId, client = pool) {
    const { rows } = await client.query(`
      SELECT 1
      FROM trips t
      INNER JOIN schedules s ON s.id = t.schedule_id
      INNER JOIN buses b ON b.id = t.bus_id
      WHERE s.route_id = $1 AND b.company_id = $2
      LIMIT 1
    `, [routeId, companyId]);
    return rows.length > 0;
  },

  /**
   * Retrieves a route by origin and destination (prevents duplicate maps).
   */
  async findByHubs(origin, destination, companyId = null, client = pool) {
    const sql = `
      SELECT id, origin, destination, distance, status
      FROM routes
      WHERE LOWER(origin) = LOWER($1)
        AND LOWER(destination) = LOWER($2)
        AND company_id IS NOT DISTINCT FROM $3::uuid
        AND status != 'SUSPENDED'
      LIMIT 1;
    `;
    const { rows } = await client.query(sql, [origin, destination, companyId]);
    return rows[0] || null;
  },

  /**
   * List all active routes.
   */
  async findAll(companyId = null, client = pool) {
    const sql = `
      SELECT id, company_id, origin, destination, distance, estimated_duration, status, created_at, updated_at
      FROM routes
      WHERE status = 'ACTIVE'
        AND ($1::uuid IS NULL OR company_id = $1)
      ORDER BY origin ASC, destination ASC;
    `;
    const { rows } = await client.query(sql, [companyId]);
    return rows;
  },

  async findSuggestions(query, client = pool) {
    const search = `%${query.trim()}%`;
    const sql = `
      SELECT DISTINCT value
      FROM (
        SELECT origin AS value FROM routes WHERE status = 'ACTIVE'
        UNION ALL
        SELECT destination AS value FROM routes WHERE status = 'ACTIVE'
      ) places
      WHERE value ILIKE $1
      ORDER BY value ASC
      LIMIT 8;
    `;
    const { rows } = await client.query(sql, [search]);
    return rows.map((row) => row.value);
  },

  async findPopular(client = pool) {
    const sql = `
      SELECT 
        r.id, 
        r.origin, 
        r.destination, 
        r.distance, 
        r.estimated_duration,
        COALESCE(MIN(s.price), 350.00) AS price,
        ROUND(r.estimated_duration / 60) AS duration_hours,
        COUNT(DISTINCT t.id) AS active_trips_count
      FROM routes r
      LEFT JOIN schedules s ON s.route_id = r.id AND s.status = 'ACTIVE'
      LEFT JOIN trips t ON t.schedule_id = s.id AND t.trip_status IN ('SCHEDULED', 'BOARDING', 'EN_ROUTE')
      WHERE r.status = 'ACTIVE'
      GROUP BY r.id, r.origin, r.destination, r.distance, r.estimated_duration
      ORDER BY 
        CASE 
          WHEN r.origin ILIKE '%Addis Ababa%' AND r.destination ILIKE '%Hawassa%' THEN 1
          WHEN r.origin ILIKE '%Addis Ababa%' AND r.destination ILIKE '%Bahir Dar%' THEN 2
          WHEN r.origin ILIKE '%Addis Ababa%' AND r.destination ILIKE '%Dire Dawa%' THEN 3
          WHEN r.origin ILIKE '%Addis Ababa%' AND r.destination ILIKE '%Gondar%' THEN 4
          WHEN r.origin ILIKE '%Addis Ababa%' AND r.destination ILIKE '%Mekelle%' THEN 5
          WHEN r.origin ILIKE '%Addis Ababa%' AND r.destination ILIKE '%Jimma%' THEN 6
          ELSE 7
        END,
        r.origin ASC
      LIMIT 12;
    `;
    const { rows } = await client.query(sql);
    return rows.map((r) => ({
      ...r,
      price: parseFloat(r.price) || 350,
      duration: parseInt(r.estimated_duration, 10) || 240,
    }));
  }
};
