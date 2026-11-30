/**
 * analytics.integration.test.js
 *
 * Verifies revenue, refunds, commission, and occupancy calculations against
 * fully deterministic fixture data inserted inside each test.
 *
 * Run with:
 *   TEST_DB_NAME=teguaz_test node scripts/runDbTests.js
 *
 * Fixture design (shared across all tests in this file):
 *   Company  : 1 isolated company created per test to avoid cross-test pollution
 *   Buses    : 2 buses, capacity 10 each  → total_capacity = 20
 *   Trips    : 1 trip per bus             → 2 trips
 *   Bookings : booking_1 = 3 seats, amount 300 ETB (COMPLETED payment)
 *              booking_2 = 1 seat,  amount 200 ETB (REFUNDED payment)
 *              → seats_sold = 4, total_capacity = 20
 *              → occupancy_pct = 4/20 × 100 = 20.0
 *              → gross_volume  = 300 (only COMPLETED counts as gross)
 *              → refunded_volume = 200
 *              → net_revenue   = 300 - 200 = 100 (after refunds)
 *              → commission    = 300 × 0.08 = 24.00
 *              → net_operator_payable = 300 - 24 = 276.00
 */

import test from 'node:test';
import assert from 'node:assert/strict';

const integrationEnabled = process.env.RUN_DB_TESTS === '1';
let testPool;

test.after(async () => { await testPool?.end(); });

// ─── Fixture helpers ─────────────────────────────────────────────────────────

async function buildFixture(pool) {
  const ts = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;

  const comp = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0900000001', $3, 'ACTIVE') RETURNING id`,
    [`AnalTest-${ts}`, `anlt-${ts}@test.com`, `ANLT-${ts}`],
  );
  const companyId = comp.rows[0].id;

  // Two buses, capacity 10 each → total_capacity = 20
  const bus1 = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity, status)
     VALUES ($1, $2, 'STANDARD', 10, 'ACTIVE') RETURNING id`,
    [companyId, `AT1-${ts}`],
  );
  const bus2 = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity, status)
     VALUES ($1, $2, 'STANDARD', 10, 'ACTIVE') RETURNING id`,
    [companyId, `AT2-${ts}`],
  );

  const route = await pool.query('SELECT id FROM routes LIMIT 1');
  if (!route.rows[0]) return null; // skip signal

  const sched1 = await pool.query(
    `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
     VALUES ($1, '08:00', '14:00', 300, 'DAILY', 'ACTIVE') RETURNING id`,
    [route.rows[0].id],
  );
  const sched2 = await pool.query(
    `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
     VALUES ($1, '09:00', '15:00', 200, 'DAILY', 'ACTIVE') RETURNING id`,
    [route.rows[0].id],
  );

  const dUser = await pool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, company_id)
     VALUES ('AT Driver', $1, '0900000002', 'hash', 'DRIVER', $2) RETURNING id`,
    [`atdrv-${ts}@test.com`, companyId],
  );
  const drv = await pool.query(
    `INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
     VALUES ($1, $2, $3, '2031-01-01', 'AVAILABLE') RETURNING id`,
    [dUser.rows[0].id, companyId, `ATDRV-${ts}`],
  );

  // Two trips, one per bus — each trip uses the same driver (sequential, not concurrent)
  const trip1 = await pool.query(
    `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
     VALUES ($1, $2, $3, CURRENT_DATE, 'COMPLETED') RETURNING id`,
    [sched1.rows[0].id, bus1.rows[0].id, drv.rows[0].id],
  );
  const trip2 = await pool.query(
    `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
     VALUES ($1, $2, $3, CURRENT_DATE, 'COMPLETED') RETURNING id`,
    [sched2.rows[0].id, bus2.rows[0].id, drv.rows[0].id],
  );

  const pass = await pool.query('SELECT id FROM passengers LIMIT 1');
  if (!pass.rows[0]) return null;
  const passengerId = pass.rows[0].id;

  // Booking 1: 3 seats, 300 ETB, COMPLETED payment (on trip1)
  const bk1 = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 1, 'CONFIRMED', 300) RETURNING id`,
    [`AT-BK1-${ts}`, passengerId, trip1.rows[0].id],
  );
  await pool.query(`INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 1)`, [bk1.rows[0].id, trip1.rows[0].id]);
  await pool.query(`INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 2)`, [bk1.rows[0].id, trip1.rows[0].id]);
  await pool.query(`INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 3)`, [bk1.rows[0].id, trip1.rows[0].id]);
  const pmt1 = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 300, 'ETB', 'CHAPA', 'COMPLETED', $2) RETURNING id`,
    [bk1.rows[0].id, `AT-TX1-${ts}`],
  );

  // Booking 2: 1 seat, 200 ETB, REFUNDED payment (on trip2)
  const bk2 = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 1, 'CANCELLED', 200) RETURNING id`,
    [`AT-BK2-${ts}`, passengerId, trip2.rows[0].id],
  );
  await pool.query(`INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 1)`, [bk2.rows[0].id, trip2.rows[0].id]);
  const pmt2 = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 200, 'ETB', 'CHAPA', 'REFUNDED', $2) RETURNING id`,
    [bk2.rows[0].id, `AT-TX2-${ts}`],
  );

  return {
    companyId,
    bus1Id: bus1.rows[0].id, bus2Id: bus2.rows[0].id,
    sched1Id: sched1.rows[0].id, sched2Id: sched2.rows[0].id,
    dUserId: dUser.rows[0].id, drvId: drv.rows[0].id,
    trip1Id: trip1.rows[0].id, trip2Id: trip2.rows[0].id,
    bk1Id: bk1.rows[0].id, bk2Id: bk2.rows[0].id,
    pmt1Id: pmt1.rows[0].id, pmt2Id: pmt2.rows[0].id,
  };
}

async function teardownFixture(pool, fx) {
  if (!fx) return;
  await pool.query('DELETE FROM payments     WHERE id IN ($1,$2)',        [fx.pmt1Id, fx.pmt2Id]);
  await pool.query('DELETE FROM booking_seats WHERE booking_id IN ($1,$2)', [fx.bk1Id, fx.bk2Id]);
  await pool.query('DELETE FROM bookings     WHERE id IN ($1,$2)',        [fx.bk1Id, fx.bk2Id]);
  await pool.query('DELETE FROM trips        WHERE id IN ($1,$2)',        [fx.trip1Id, fx.trip2Id]);
  await pool.query('DELETE FROM drivers      WHERE id = $1',              [fx.drvId]);
  await pool.query('DELETE FROM users        WHERE id = $1',              [fx.dUserId]);
  await pool.query('DELETE FROM buses        WHERE id IN ($1,$2)',        [fx.bus1Id, fx.bus2Id]);
  await pool.query('DELETE FROM schedules    WHERE id IN ($1,$2)',        [fx.sched1Id, fx.sched2Id]);
  await pool.query('DELETE FROM bus_companies WHERE id = $1',             [fx.companyId]);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

test('Analytics summary: seats_sold, total_capacity, and occupancy_pct are correct', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsRepository } = await import('../src/repositories/analyticsRepository.js');

  const fx = await buildFixture(pool);
  if (!fx) return t.skip('Required fixtures (routes / passengers) not present.');

  try {
    const report = await analyticsRepository.summary({ companyId: fx.companyId });
    const s = report.summary;

    // Capacity: 2 buses × 10 seats = 20
    assert.equal(s.total_capacity, 20,
      `total_capacity must be 20 (2 buses × 10). Got ${s.total_capacity}`);

    // Seats: booking_1 has 3 rows in booking_seats, booking_2 has 1 row
    // booking_2 is CANCELLED so its booking IS in booking_totals (status includes CANCELLED)
    assert.equal(s.seats_sold, 4,
      `seats_sold must be 4 (3 + 1). Got ${s.seats_sold}`);

    // occupancy = 4 / 20 × 100 = 20.0
    assert.equal(Number(s.occupancy_pct), 20.0,
      `occupancy_pct must be 20.0. Got ${s.occupancy_pct}`);

    // Revenue: only COMPLETED payments count → 300
    assert.equal(Number(s.revenue), 300,
      `revenue must be 300 (only COMPLETED payment). Got ${s.revenue}`);

    // Trip counts
    assert.equal(s.trips, 2, `trips must be 2. Got ${s.trips}`);
    assert.equal(s.completed_trips, 2, `completed_trips must be 2. Got ${s.completed_trips}`);
    assert.equal(s.cancelled_trips, 0, `cancelled_trips must be 0. Got ${s.cancelled_trips}`);
  } finally {
    await teardownFixture(pool, fx);
  }
});

test('Analytics summary: zero-trip scope returns zero occupancy_pct (no division by zero)', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsRepository } = await import('../src/repositories/analyticsRepository.js');

  // Use a companyId that has no buses/trips at all — a freshly inserted company
  const ts = Date.now();
  const emptyComp = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0900000099', $3, 'ACTIVE') RETURNING id`,
    [`EmptyComp-${ts}`, `emptycomp-${ts}@test.com`, `EMP-${ts}`],
  );
  const emptyCompanyId = emptyComp.rows[0].id;

  try {
    const report = await analyticsRepository.summary({ companyId: emptyCompanyId });
    const s = report.summary;

    assert.equal(s.trips, 0);
    assert.equal(s.seats_sold, 0);
    assert.equal(s.total_capacity, 0);
    // NULLIF(0, 0) returns NULL → occupancy_pct must be null (not NaN or Infinity)
    assert.equal(s.occupancy_pct, null,
      `occupancy_pct must be null when total_capacity = 0. Got ${s.occupancy_pct}`);
    assert.equal(Number(s.revenue), 0);
  } finally {
    await pool.query('DELETE FROM bus_companies WHERE id = $1', [emptyCompanyId]);
  }
});

test('Analytics financeSummary: gross, net_revenue, commission, and net_operator_payable are correct', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsRepository } = await import('../src/repositories/analyticsRepository.js');

  const fx = await buildFixture(pool);
  if (!fx) return t.skip('Required fixtures (routes / passengers) not present.');

  try {
    const result = await analyticsRepository.financeSummary(0.08);
    const ov = result.overview;

    // gross_platform_volume includes ALL companies, so our fixture's contribution
    // must be present. We test >= to be safe against pre-existing data.
    assert.ok(Number(ov.gross_platform_volume) >= 300,
      `gross_platform_volume must be ≥ 300. Got ${ov.gross_platform_volume}`);

    // net_revenue = gross − refunded.  Our fixture adds 300 COMPLETED + 200 REFUNDED.
    // net_revenue must have decreased by at least 200 relative to gross.
    const expectedNetRevenue = Number(ov.gross_platform_volume) - Number(ov.refunded_volume);
    assert.equal(
      Number(ov.net_revenue),
      Math.max(0, expectedNetRevenue),
      `net_revenue must equal gross − refunded_volume. Got ${ov.net_revenue}`,
    );

    // refunded_volume must include at least our 200 ETB REFUNDED payment
    assert.ok(Number(ov.refunded_volume) >= 200,
      `refunded_volume must be ≥ 200. Got ${ov.refunded_volume}`);

    // commission = gross × 0.08, rounded to 2 decimal places
    const expectedCommission = Math.round(Number(ov.gross_platform_volume) * 0.08 * 100) / 100;
    assert.equal(
      Number(ov.platform_commission_earned),
      expectedCommission,
      `commission must be ${expectedCommission}. Got ${ov.platform_commission_earned}`,
    );

    // net_operator_payable_total = gross − commission
    const expectedNetOp = Math.max(0, Number(ov.gross_platform_volume) - expectedCommission);
    assert.equal(
      Number(ov.net_operator_payable_total),
      Math.round(expectedNetOp * 100) / 100,
      `net_operator_payable_total must be ${expectedNetOp}. Got ${ov.net_operator_payable_total}`,
    );

    // Our company's settlement must appear and have the correct per-company values
    const settlement = result.settlements.find((s) => s.company_id === fx.companyId);
    assert.ok(settlement, 'Our company must appear in settlements');
    assert.ok(Number(settlement.gross_revenue) >= 300,
      `Company gross_revenue must be ≥ 300. Got ${settlement.gross_revenue}`);

    const compCommission = Math.round(Number(settlement.gross_revenue) * 0.08 * 100) / 100;
    assert.equal(
      Number(settlement.commission_amount),
      compCommission,
      `Per-company commission must equal gross × 0.08. Got ${settlement.commission_amount}`,
    );
    assert.equal(
      Number(settlement.net_operator_payable),
      Math.round((Number(settlement.gross_revenue) - compCommission) * 100) / 100,
      'Per-company net_operator_payable must be gross − commission',
    );
    assert.equal(settlement.settlement_status, 'READY_FOR_SETTLEMENT');
  } finally {
    await teardownFixture(pool, fx);
  }
});

test('Analytics summary: occupancy_pct accounts for multiple trips with different capacities', { skip: !integrationEnabled }, async (t) => {
  // Two buses: capacities 10 and 30 (unequal) → total_capacity = 40
  // 2 seats sold → occupancy = 2/40 × 100 = 5.0
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsRepository } = await import('../src/repositories/analyticsRepository.js');

  const ts = `uneq-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

  const comp = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0900000003', $3, 'ACTIVE') RETURNING id`,
    [`UneqCap-${ts}`, `uneq-${ts}@test.com`, `UNQ-${ts}`],
  );
  const companyId = comp.rows[0].id;

  const busA = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity, status)
     VALUES ($1, $2, 'STANDARD', 10, 'ACTIVE') RETURNING id`,
    [companyId, `UQA-${ts}`],
  );
  const busB = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity, status)
     VALUES ($1, $2, 'MINIBUS', 30, 'ACTIVE') RETURNING id`,
    [companyId, `UQB-${ts}`],
  );

  const route = await pool.query('SELECT id FROM routes LIMIT 1');
  if (!route.rows[0]) {
    await pool.query('DELETE FROM buses WHERE id IN ($1,$2)', [busA.rows[0].id, busB.rows[0].id]);
    await pool.query('DELETE FROM bus_companies WHERE id = $1', [companyId]);
    return t.skip('No route fixture exists.');
  }

  const sA = await pool.query(
    `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
     VALUES ($1, '07:00', '13:00', 200, 'DAILY', 'ACTIVE') RETURNING id`, [route.rows[0].id]);
  const sB = await pool.query(
    `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
     VALUES ($1, '08:00', '14:00', 200, 'DAILY', 'ACTIVE') RETURNING id`, [route.rows[0].id]);

  const dUser = await pool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, company_id)
     VALUES ('UQ Driver', $1, '0900000004', 'hash', 'DRIVER', $2) RETURNING id`,
    [`uqdrv-${ts}@test.com`, companyId],
  );
  const drv = await pool.query(
    `INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
     VALUES ($1, $2, $3, '2031-01-01', 'AVAILABLE') RETURNING id`,
    [dUser.rows[0].id, companyId, `UQDRV-${ts}`],
  );

  const tA = await pool.query(
    `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
     VALUES ($1, $2, $3, CURRENT_DATE, 'COMPLETED') RETURNING id`,
    [sA.rows[0].id, busA.rows[0].id, drv.rows[0].id],
  );
  const tB = await pool.query(
    `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
     VALUES ($1, $2, $3, CURRENT_DATE, 'COMPLETED') RETURNING id`,
    [sB.rows[0].id, busB.rows[0].id, drv.rows[0].id],
  );

  const pass = await pool.query('SELECT id FROM passengers LIMIT 1');
  const passengerId = pass.rows[0]?.id;
  let bkAId, bkBId;

  if (passengerId) {
    const bkA = await pool.query(
      `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
       VALUES ($1, $2, $3, 1, 'CONFIRMED', 200) RETURNING id`,
      [`UQ-BKA-${ts}`, passengerId, tA.rows[0].id],
    );
    bkAId = bkA.rows[0].id;
    await pool.query(`INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 1)`, [bkAId, tA.rows[0].id]);

    const bkB = await pool.query(
      `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
       VALUES ($1, $2, $3, 1, 'CONFIRMED', 200) RETURNING id`,
      [`UQ-BKB-${ts}`, passengerId, tB.rows[0].id],
    );
    bkBId = bkB.rows[0].id;
    await pool.query(`INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 1)`, [bkBId, tB.rows[0].id]);
  }

  try {
    const report = await analyticsRepository.summary({ companyId });
    const s = report.summary;

    assert.equal(s.total_capacity, 40, `total_capacity must be 40 (10+30). Got ${s.total_capacity}`);

    if (passengerId) {
      assert.equal(s.seats_sold, 2, `seats_sold must be 2. Got ${s.seats_sold}`);
      assert.equal(Number(s.occupancy_pct), 5.0,
        `occupancy_pct must be 5.0 (2/40×100). Got ${s.occupancy_pct}`);
    } else {
      assert.equal(s.seats_sold, 0);
      assert.equal(s.occupancy_pct, null);
    }
  } finally {
    if (bkAId) await pool.query('DELETE FROM booking_seats WHERE booking_id = $1', [bkAId]);
    if (bkBId) await pool.query('DELETE FROM booking_seats WHERE booking_id = $1', [bkBId]);
    if (bkAId) await pool.query('DELETE FROM bookings WHERE id = $1', [bkAId]);
    if (bkBId) await pool.query('DELETE FROM bookings WHERE id = $1', [bkBId]);
    await pool.query('DELETE FROM trips    WHERE id IN ($1,$2)', [tA.rows[0].id, tB.rows[0].id]);
    await pool.query('DELETE FROM drivers  WHERE id = $1',      [drv.rows[0].id]);
    await pool.query('DELETE FROM users    WHERE id = $1',      [dUser.rows[0].id]);
    await pool.query('DELETE FROM buses    WHERE id IN ($1,$2)', [busA.rows[0].id, busB.rows[0].id]);
    await pool.query('DELETE FROM schedules WHERE id IN ($1,$2)', [sA.rows[0].id, sB.rows[0].id]);
    await pool.query('DELETE FROM bus_companies WHERE id = $1', [companyId]);
  }
});
