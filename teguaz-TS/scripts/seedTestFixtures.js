import 'dotenv/config';
import pg from 'pg';

const { Client } = pg;
const testDatabase = process.env.TEST_DB_NAME;

if (process.env.NODE_ENV === 'production') throw new Error('Refusing test fixtures in production.');
if (!testDatabase || process.env.DB_NAME !== testDatabase) {
  throw new Error('Set DB_NAME to TEST_DB_NAME before seeding test fixtures.');
}

const client = new Client({
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: testDatabase,
});

await client.connect();
try {
  await client.query('BEGIN');
  const company = await client.query(`
    INSERT INTO bus_companies (company_name, email, phone, license_number, status)
    VALUES ('Test Transit Company', 'fixture-company@teguaz.test', '0900000000', 'FIXTURE-LICENSE', 'ACTIVE')
    ON CONFLICT (email) DO UPDATE SET status = 'ACTIVE'
    RETURNING id
  `);
  const companyId = company.rows[0].id;

  const route = await client.query(`
    INSERT INTO routes (origin, destination, distance, estimated_duration, status)
    VALUES ('Fixture Origin', 'Fixture Destination', 100, 120, 'ACTIVE')
    RETURNING id
  `);
  const routeId = route.rows[0].id;

  const schedule = await client.query(`
    INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
    VALUES ($1, '08:00', '10:00', 250, 'DAILY', 'ACTIVE')
    RETURNING id
  `, [routeId]);

  const passengerUser = await client.query(`
    INSERT INTO users (full_name, email, phone, password_hash, role, company_id, status)
    VALUES ('Fixture Passenger', 'fixture-passenger@teguaz.test', '0900000001', 'fixture-hash', 'PASSENGER', NULL, 'ACTIVE')
    ON CONFLICT (email) DO UPDATE SET status = 'ACTIVE'
    RETURNING id
  `);
  await client.query(`
    INSERT INTO passengers (user_id)
    VALUES ($1)
    ON CONFLICT (user_id) DO NOTHING
  `, [passengerUser.rows[0].id]);

  const driverUser = await client.query(`
    INSERT INTO users (full_name, email, phone, password_hash, role, company_id, status)
    VALUES ('Fixture Driver', 'fixture-driver@teguaz.test', '0900000002', 'fixture-hash', 'DRIVER', $1, 'ACTIVE')
    ON CONFLICT (email) DO UPDATE SET company_id = EXCLUDED.company_id, status = 'ACTIVE'
    RETURNING id
  `, [companyId]);
  const driver = await client.query(`
    INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
    VALUES ($1, $2, 'FIXTURE-DRIVER-LICENSE', '2035-01-01', 'AVAILABLE')
    ON CONFLICT (user_id) DO UPDATE SET company_id = EXCLUDED.company_id, status = 'AVAILABLE'
    RETURNING id
  `, [driverUser.rows[0].id, companyId]);

  const bus = await client.query(`
    INSERT INTO buses (company_id, plate_number, bus_type, capacity, status)
    VALUES ($1, 'FIXTURE-BUS-001', 'STANDARD', 45, 'ACTIVE')
    ON CONFLICT (plate_number) DO UPDATE SET company_id = EXCLUDED.company_id, status = 'ACTIVE'
    RETURNING id
  `, [companyId]);
  await client.query(`
    INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
    VALUES ($1, $2, $3, CURRENT_DATE, 'SCHEDULED')
  `, [schedule.rows[0].id, bus.rows[0].id, driver.rows[0].id]);

  await client.query('COMMIT');
  console.log(`Seeded isolated fixtures in ${testDatabase}.`);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}