import test from 'node:test';
import assert from 'node:assert/strict';

const integrationEnabled = process.env.RUN_DB_TESTS === '1';
let testPool;

test.after(async () => {
  await testPool?.end();
});

test('booking_seats rejects two active reservations for the same trip and seat', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const first = await client.query(`INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price) VALUES (gen_random_uuid()::text, $1, $2, 999999, 'PENDING', 1) RETURNING id`, [fixture.rows[0].passenger_id, fixture.rows[0].trip_id]);
    const second = await client.query(`INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price) VALUES (gen_random_uuid()::text, $1, $2, 999998, 'PENDING', 1) RETURNING id`, [fixture.rows[0].passenger_id, fixture.rows[0].trip_id]);
    await client.query('INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 999999)', [first.rows[0].id, fixture.rows[0].trip_id]);
    await assert.rejects(client.query('INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 999999)', [second.rows[0].id, fixture.rows[0].trip_id]), { code: '23505' });
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('analytics revenue equals completed payment totals, not seat-multiplied totals', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsRepository } = await import('../src/repositories/analyticsRepository.js');
  const direct = await pool.query(`SELECT COALESCE(SUM(amount), 0) AS revenue FROM payments WHERE payment_status = 'COMPLETED'`);
  const report = await analyticsRepository.summary({});
  assert.equal(Number(report.summary.revenue), Number(direct.rows[0].revenue));
  if (!direct.rows[0]) return t.skip('No payment fixture exists.');
});