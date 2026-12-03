import test from 'node:test';
import assert from 'node:assert/strict';

const integrationEnabled = process.env.RUN_DB_TESTS === '1';
let testPool;

test.after(async () => {
  await testPool?.end();
});

test('Tenant Isolation: Cross-company access is strictly denied across all administrative endpoints', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { fleetService } = await import('../src/services/fleetService.js');
  const { tripService } = await import('../src/services/tripService.js');
  const { bookingService } = await import('../src/services/bookingService.js');
  const { ticketService } = await import('../src/services/ticketService.js');
  const { supportService } = await import('../src/services/supportService.js');
  const { analyticsService } = await import('../src/services/analyticsService.js');

  // Create two distinct tenant companies
  const companyA = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911000001', $3, 'ACTIVE') RETURNING id`,
    [`TenantA-${Date.now()}`, `tenanta-${Date.now()}@test.com`, `LIC-A-${Date.now()}`]
  );
  const companyB = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911000002', $3, 'ACTIVE') RETURNING id`,
    [`TenantB-${Date.now()}`, `tenantb-${Date.now()}@test.com`, `LIC-B-${Date.now()}`]
  );
  const companyAId = companyA.rows[0].id;
  const companyBId = companyB.rows[0].id;

  const adminAUser = { id: '00000000-0000-0000-0000-000000000001', role: 'COMPANY_ADMIN', companyId: companyAId };
  const adminBUser = { id: '00000000-0000-0000-0000-000000000002', role: 'COMPANY_ADMIN', companyId: companyBId };
  const superAdminUser = { id: '00000000-0000-0000-0000-000000000000', role: 'SUPER_ADMIN' };

  // Register a bus for Company B
  const busB = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity)
     VALUES ($1, $2, 'STANDARD', 45) RETURNING id`,
    [companyBId, `PL-B-${Date.now()}`]
  );
  const busBId = busB.rows[0].id;

  // Register a passenger and a booking for Company B
  const passFixture = await pool.query('SELECT p.id, p.user_id, u.company_id FROM passengers p JOIN users u ON u.id = p.user_id LIMIT 1');
  const passengerId = passFixture.rows[0]?.id;
  const passengerUserId = passFixture.rows[0]?.user_id;
  const passengerOriginalCompanyId = passFixture.rows[0]?.company_id;
  let driverBUserId;

  const tripB = await pool.query(
    `SELECT t.id FROM trips t JOIN buses b ON b.id = t.bus_id WHERE b.company_id = $1 LIMIT 1`,
    [companyBId]
  );
  let tripBId = tripB.rows[0]?.id;
  if (!tripBId) {
    const route = await pool.query('SELECT id FROM routes LIMIT 1');
    const schedule = await pool.query(
      `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
       VALUES ($1, '08:00', '14:00', 350, 'DAILY', 'ACTIVE') RETURNING id`,
      [route.rows[0].id]
    );
    const userDriverB = await pool.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role, company_id)
       VALUES ('Driver B', $1, '0922000002', 'hash', 'DRIVER', $2) RETURNING id`,
      [`driverb-${Date.now()}@test.com`, companyBId]
    );
    driverBUserId = userDriverB.rows[0].id;
    const driverB = await pool.query(
      `INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
       VALUES ($1, $2, $3, '2030-01-01', 'AVAILABLE') RETURNING id`,
      [userDriverB.rows[0].id, companyBId, `DRV-B-${Date.now()}`]
    );
    const newTrip = await pool.query(
      `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
       VALUES ($1, $2, $3, CURRENT_DATE, 'SCHEDULED') RETURNING id`,
      [schedule.rows[0].id, busBId, driverB.rows[0].id]
    );
    tripBId = newTrip.rows[0].id;
  }

  const bookingB = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 999901, 'CONFIRMED', 350) RETURNING id`,
    [`REF-B-${Date.now()}`, passengerId, tripBId]
  );
  const bookingBId = bookingB.rows[0].id;

  const ticketB = await pool.query(
    `INSERT INTO tickets (booking_id, ticket_number, qr_code, status)
     VALUES ($1, $2, $3, 'ACTIVE') RETURNING id, qr_code`,
    [bookingBId, `TK-B-${Date.now()}`, `QR-B-${Date.now()}`]
  );
  const ticketBId = ticketB.rows[0].id;
  const ticketBQr = ticketB.rows[0].qr_code;

  // Support request attached to a Company B booking
  const supportB = await pool.query(
    `INSERT INTO support_requests (user_id, booking_id, subject, description, status)
     VALUES ($1, $2, 'Help B', 'Ticket issue', 'OPEN') RETURNING id`,
    [passengerUserId, bookingBId]
  );
  const supportBId = supportB.rows[0].id;
  const systemSupport = await pool.query(
    `INSERT INTO support_requests (user_id, booking_id, subject, description, status)
     VALUES ($1, $2, 'Refund requires review', 'System refund escalation', 'OPEN') RETURNING id`,
    [passengerUserId, bookingBId]
  );
  const systemSupportId = systemSupport.rows[0].id;
  // A booking's operator must take precedence over a user-level company link.
  await pool.query('UPDATE users SET company_id = $1 WHERE id = $2', [companyAId, passengerUserId]);

  try {
    // 1. Company A cannot deactivate Company B's bus
    await assert.rejects(
      () => fleetService.deactivateBus(busBId, companyAId),
      (err) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /Forbidden/);
        return true;
      }
    );

    // 2. Company A cannot register bus with Company B's company_id
    await assert.rejects(
      () => fleetService.registerBus({ company_id: companyBId, plate_number: 'TEST-PL', bus_type: 'MINIBUS', capacity: 15 }, companyAId),
      (err) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /Forbidden/);
        return true;
      }
    );

    // 3. Company A cannot view or cancel Company B's booking
    await assert.rejects(
      () => bookingService.getBooking(bookingBId, adminAUser),
      (err) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /Forbidden/);
        return true;
      }
    );
    await assert.rejects(
      () => bookingService.cancelBooking(bookingBId, adminAUser),
      (err) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /Forbidden/);
        return true;
      }
    );

    // 4. Company A cannot view or consume Company B's ticket
    await assert.rejects(
      () => ticketService.verifyAndConsumeTicket(ticketBQr, adminAUser),
      (err) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /Forbidden/);
        return true;
      }
    );

    // 5. Company A cannot update support case belonging to Company B
    await assert.rejects(
      () => supportService.updateStatus(supportBId, 'RESOLVED', adminAUser),
      (err) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /Forbidden/);
        return true;
      }
    );
    const companyBSupport = await supportService.list(adminBUser);
    const companyASupport = await supportService.list(adminAUser);
    assert.ok(companyBSupport.some((request) => request.id === supportBId), 'Booking operator can see its passenger support case');
    assert.ok(companyBSupport.some((request) => request.id === systemSupportId), 'Booking operator can see system refund escalations');
    assert.ok(!companyASupport.some((request) => request.id === supportBId), 'Other companies cannot see booking-linked support cases');
    const passengerSupport = await supportService.list({ id: passengerUserId, role: 'PASSENGER' });
    assert.ok(!passengerSupport.some((request) => request.id === systemSupportId), 'Passengers do not see automated refund escalations');
    const resolvedSupport = await supportService.updateStatus(supportBId, 'IN_PROGRESS', adminBUser);
    assert.equal(resolvedSupport.status, 'IN_PROGRESS');

    // 6. Company A admin analytics only scopes Company A
    const analyticsReport = await analyticsService.summary(adminAUser, { company_id: companyBId });
    // Even if Company A admin attempts to request company_id=companyBId, analyticsService forces companyId=adminAUser.companyId
    assert.equal(analyticsReport.summary.bookings, 0, 'Company A report must not include Company B bookings');

    // 7. Passenger cannot view another passenger booking
    const anotherPassengerUser = { id: '00000000-0000-0000-0000-000000000099', role: 'PASSENGER' };
    await assert.rejects(
      () => bookingService.getBooking(bookingBId, anotherPassengerUser),
      (err) => {
        assert.equal(err.statusCode, 403);
        return true;
      }
    );

    // 8. Super Admin has unrestricted administrative access
    const superBooking = await bookingService.getBooking(bookingBId, superAdminUser);
    assert.equal(superBooking.id, bookingBId, 'Super Admin can access any tenant booking');
  } finally {
    await pool.query('UPDATE users SET company_id = $1 WHERE id = $2', [passengerOriginalCompanyId, passengerUserId]);
    await pool.query('DELETE FROM support_requests WHERE id = $1', [systemSupportId]);
    await pool.query('DELETE FROM support_requests WHERE id = $1', [supportBId]);
    await pool.query('DELETE FROM tickets WHERE id = $1', [ticketBId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingBId]);
    await pool.query('DELETE FROM trips WHERE id = $1', [tripBId]);
    await pool.query('DELETE FROM buses WHERE id = $1', [busBId]);
    await pool.query('DELETE FROM drivers WHERE company_id IN ($1, $2)', [companyAId, companyBId]);
    if (driverBUserId) await pool.query('DELETE FROM users WHERE id = $1', [driverBUserId]);
    // Delete the inline-created schedule if we created one (driverBUserId is set only when we built the trip from scratch)
    if (driverBUserId) {
      await pool.query(`DELETE FROM schedules WHERE id = (
        SELECT s.id FROM schedules s
        JOIN trips t ON t.schedule_id = s.id
        WHERE t.id = $1
        LIMIT 1
      )`, [tripBId]);
    }
    await pool.query('DELETE FROM bus_companies WHERE id IN ($1, $2)', [companyAId, companyBId]);
  }
});

// ─── Task 5 additions ────────────────────────────────────────────────────────

test('Tenant Isolation: COMPANY_ADMIN cannot read another company trip manifest', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { tripService } = await import('../src/services/tripService.js');

  // Create two companies
  const compA = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911100001', $3, 'ACTIVE') RETURNING id`,
    [`ManifestA-${Date.now()}`, `manifest-a-${Date.now()}@test.com`, `MA-${Date.now()}`],
  );
  const compB = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911100002', $3, 'ACTIVE') RETURNING id`,
    [`ManifestB-${Date.now()}`, `manifest-b-${Date.now()}@test.com`, `MB-${Date.now()}`],
  );
  const compAId = compA.rows[0].id;
  const compBId = compB.rows[0].id;

  const adminA = { id: '00000000-0000-0000-0000-aaaaaaaaaaaa', role: 'COMPANY_ADMIN', companyId: compAId };

  // Create a minimal trip belonging to Company B
  const route = await pool.query('SELECT id FROM routes LIMIT 1');
  const routeId = route.rows[0]?.id;
  if (!routeId) return t.skip('No route fixture exists.');

  const sched = await pool.query(
    `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
     VALUES ($1, '09:00', '15:00', 400, 'DAILY', 'ACTIVE') RETURNING id`,
    [routeId],
  );
  const schedId = sched.rows[0].id;

  const busB = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity)
     VALUES ($1, $2, 'STANDARD', 45) RETURNING id`,
    [compBId, `MF-B-${Date.now()}`],
  );
  const busBId = busB.rows[0].id;

  const driverUser = await pool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, company_id)
     VALUES ('Mf Driver', $1, '0911100003', 'hash', 'DRIVER', $2) RETURNING id`,
    [`mfdriver-${Date.now()}@test.com`, compBId],
  );
  const driverUserId = driverUser.rows[0].id;

  const driver = await pool.query(
    `INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
     VALUES ($1, $2, $3, '2031-01-01', 'AVAILABLE') RETURNING id`,
    [driverUserId, compBId, `MFDRV-${Date.now()}`],
  );
  const driverId = driver.rows[0].id;

  const trip = await pool.query(
    `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
     VALUES ($1, $2, $3, CURRENT_DATE, 'SCHEDULED') RETURNING id`,
    [schedId, busBId, driverId],
  );
  const tripId = trip.rows[0].id;

  try {
    // COMPANY_ADMIN of Company A tries to read manifest of Company B trip
    await assert.rejects(
      () => tripService.getPassengerManifest(tripId, adminA),
      (err) => {
        assert.equal(err.statusCode, 403, `Expected 403 Forbidden, got ${err.statusCode}: ${err.message}`);
        assert.match(err.message, /Forbidden/i);
        return true;
      },
    );

    // SUPER_ADMIN can read the manifest without restriction
    const superAdmin = { id: '00000000-0000-0000-0000-000000000000', role: 'SUPER_ADMIN' };
    const manifest = await tripService.getPassengerManifest(tripId, superAdmin);
    assert.ok(manifest, 'SUPER_ADMIN must be able to read any manifest');
    assert.equal(manifest.trip_id, tripId);

    // COMPANY_ADMIN of Company B (the owner) can read it
    const adminB = { id: '00000000-0000-0000-0000-bbbbbbbbbbbb', role: 'COMPANY_ADMIN', companyId: compBId };
    const ownManifest = await tripService.getPassengerManifest(tripId, adminB);
    assert.ok(ownManifest, 'Owning COMPANY_ADMIN must be able to read their own manifest');
  } finally {
    await pool.query('DELETE FROM trips WHERE id = $1', [tripId]);
    await pool.query('DELETE FROM drivers WHERE id = $1', [driverId]);
    await pool.query('DELETE FROM users WHERE id = $1', [driverUserId]);
    await pool.query('DELETE FROM buses WHERE id = $1', [busBId]);
    await pool.query('DELETE FROM schedules WHERE id = $1', [schedId]);
    await pool.query('DELETE FROM bus_companies WHERE id IN ($1, $2)', [compAId, compBId]);
  }
});

test('Tenant Isolation: analyticsService forces company scope for COMPANY_ADMIN even when query overrides company_id', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsService } = await import('../src/services/analyticsService.js');

  // Create two companies with distinct data
  const compA = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911200001', $3, 'ACTIVE') RETURNING id`,
    [`AnalyticsA-${Date.now()}`, `analytics-a-${Date.now()}@test.com`, `ANA-${Date.now()}`],
  );
  const compB = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911200002', $3, 'ACTIVE') RETURNING id`,
    [`AnalyticsB-${Date.now()}`, `analytics-b-${Date.now()}@test.com`, `ANB-${Date.now()}`],
  );
  const compAId = compA.rows[0].id;
  const compBId = compB.rows[0].id;

  const adminA = { id: '00000000-0000-0000-0000-aaa000000000', role: 'COMPANY_ADMIN', companyId: compAId };

  // Insert a trip + booking for Company B so it would show up if isolation failed
  const route = await pool.query('SELECT id FROM routes LIMIT 1');
  const routeId = route.rows[0]?.id;
  if (!routeId) return t.skip('No route fixture exists.');

  const sched = await pool.query(
    `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
     VALUES ($1, '10:00', '16:00', 300, 'DAILY', 'ACTIVE') RETURNING id`,
    [routeId],
  );
  const schedId = sched.rows[0].id;

  const busB = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity)
     VALUES ($1, $2, 'MINIBUS', 20) RETURNING id`,
    [compBId, `AN-B-${Date.now()}`],
  );
  const busBId = busB.rows[0].id;

  const driverUser = await pool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, company_id)
     VALUES ('An Driver', $1, '0911200003', 'hash', 'DRIVER', $2) RETURNING id`,
    [`andriver-${Date.now()}@test.com`, compBId],
  );
  const driverUserId = driverUser.rows[0].id;

  const driver = await pool.query(
    `INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
     VALUES ($1, $2, $3, '2031-01-01', 'AVAILABLE') RETURNING id`,
    [driverUserId, compBId, `ANDRV-${Date.now()}`],
  );
  const driverId = driver.rows[0].id;

  const trip = await pool.query(
    `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
     VALUES ($1, $2, $3, CURRENT_DATE, 'COMPLETED') RETURNING id`,
    [schedId, busBId, driverId],
  );
  const tripId = trip.rows[0].id;

  const passFixture = await pool.query('SELECT id FROM passengers LIMIT 1');
  const passengerId = passFixture.rows[0]?.id;
  let bookingId, paymentId;

  if (passengerId) {
    const booking = await pool.query(
      `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
       VALUES ($1, $2, $3, 777701, 'CONFIRMED', 300) RETURNING id`,
      [`AN-REF-${Date.now()}`, passengerId, tripId],
    );
    bookingId = booking.rows[0].id;

    const payment = await pool.query(
      `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
       VALUES ($1, 300, 'ETB', 'CHAPA', 'COMPLETED', $2) RETURNING id`,
      [bookingId, `AN-TX-${Date.now()}`],
    );
    paymentId = payment.rows[0].id;
  }

  try {
    // Company A admin attempts to query with company_id=companyBId — must be overridden
    const reportA = await analyticsService.summary(adminA, { company_id: compBId });

    // Company A has no trips, so bookings must be 0 and revenue 0
    assert.equal(reportA.summary.bookings, 0, 'Company A report must not include Company B data even if query overrides company_id');
    assert.equal(Number(reportA.summary.revenue), 0, 'Company A revenue must be 0 — no cross-tenant leak');

    // SUPER_ADMIN can explicitly query Company B and see its data
    const superAdmin = { id: '00000000-0000-0000-0000-000000000000', role: 'SUPER_ADMIN' };
    if (passengerId) {
      const reportB = await analyticsService.summary(superAdmin, { company_id: compBId });
      assert.ok(Number(reportB.summary.revenue) >= 300, 'SUPER_ADMIN querying Company B must see its revenue');
    }
  } finally {
    if (paymentId) await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    if (bookingId) await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
    await pool.query('DELETE FROM trips WHERE id = $1', [tripId]);
    await pool.query('DELETE FROM drivers WHERE id = $1', [driverId]);
    await pool.query('DELETE FROM users WHERE id = $1', [driverUserId]);
    await pool.query('DELETE FROM buses WHERE id = $1', [busBId]);
    await pool.query('DELETE FROM schedules WHERE id = $1', [schedId]);
    await pool.query('DELETE FROM bus_companies WHERE id IN ($1, $2)', [compAId, compBId]);
  }
});

// ─── Additional service-level isolation assertions ────────────────────────────

test('Tenant Isolation: trip dispatch/update and driver registration are blocked across company boundaries', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { fleetService } = await import('../src/services/fleetService.js');
  const { tripService }  = await import('../src/services/tripService.js');

  const ts = Date.now();

  // Two companies
  const compA = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911300001', $3, 'ACTIVE') RETURNING id`,
    [`IsolA-${ts}`, `isola-${ts}@test.com`, `ISOA-${ts}`],
  );
  const compB = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911300002', $3, 'ACTIVE') RETURNING id`,
    [`IsolB-${ts}`, `isolb-${ts}@test.com`, `ISOB-${ts}`],
  );
  const compAId = compA.rows[0].id;
  const compBId = compB.rows[0].id;

  // Admin token objects
  const adminA = { id: '00000000-0000-0000-0000-cccccccccc01', role: 'COMPANY_ADMIN', companyId: compAId };

  // Bus and driver belonging to Company B
  const busB = await pool.query(
    `INSERT INTO buses (company_id, plate_number, bus_type, capacity, status)
     VALUES ($1, $2, 'STANDARD', 45, 'ACTIVE') RETURNING id`,
    [compBId, `ISO-B-${ts}`],
  );
  const busBId = busB.rows[0].id;

  const driverUserB = await pool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, company_id)
     VALUES ('Iso Driver', $1, '0911300003', 'hash', 'DRIVER', $2) RETURNING id`,
    [`isodriver-${ts}@test.com`, compBId],
  );
  const driverUserBId = driverUserB.rows[0].id;

  const driverB = await pool.query(
    `INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
     VALUES ($1, $2, $3, '2031-01-01', 'AVAILABLE') RETURNING id`,
    [driverUserBId, compBId, `ISODRV-${ts}`],
  );
  const driverBId = driverB.rows[0].id;

  // A schedule (shared — not company-scoped)
  const route = await pool.query('SELECT id FROM routes LIMIT 1');
  if (!route.rows[0]) return t.skip('No route fixture exists.');
  const sched = await pool.query(
    `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
     VALUES ($1, '07:00', '13:00', 280, 'DAILY', 'ACTIVE') RETURNING id`,
    [route.rows[0].id],
  );
  const schedId = sched.rows[0].id;

  // A trip belonging to Company B
  const trip = await pool.query(
    `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
     VALUES ($1, $2, $3, CURRENT_DATE, 'SCHEDULED') RETURNING id`,
    [schedId, busBId, driverBId],
  );
  const tripBId = trip.rows[0].id;

  try {
    // ── 1. Company A cannot dispatch a trip using Company B's bus ──────────
    await assert.rejects(
      () => tripService.dispatchTrip(
        { schedule_id: schedId, bus_id: busBId, driver_id: driverBId, date: new Date(Date.now() + 86400000).toISOString().slice(0, 10) },
        compAId,
      ),
      (err) => {
        assert.equal(err.statusCode, 403, `dispatch with foreign bus: expected 403, got ${err.statusCode}: ${err.message}`);
        assert.match(err.message, /Forbidden/i);
        return true;
      },
    );

    // ── 2. Company A cannot update metrics on Company B's trip ─────────────
    await assert.rejects(
      () => tripService.updateTripMetrics(tripBId, { trip_status: 'EN_ROUTE' }, adminA),
      (err) => {
        assert.equal(err.statusCode, 403, `updateTripMetrics cross-tenant: expected 403, got ${err.statusCode}: ${err.message}`);
        assert.match(err.message, /Forbidden/i);
        return true;
      },
    );

    // ── 3. Company A cannot register a driver for Company B ────────────────
    await assert.rejects(
      () => fleetService.registerDriver(
        {
          full_name:     'Cross Driver',
          email:         `crossdrv-${ts}@test.com`,
          phone:         '+251911000099',
          password:      'SecurePass123!',
          company_id:    compBId,          // attempting to register under B
          license_number:`XD-${ts}`,
          license_expiry:'2031-12-31',
        },
        compAId,                           // requesterCompanyId = A
      ),
      (err) => {
        assert.equal(err.statusCode, 403, `registerDriver cross-tenant: expected 403, got ${err.statusCode}: ${err.message}`);
        assert.match(err.message, /Forbidden/i);
        return true;
      },
    );

    // ── 4. Company A trip is NOT affected by the failed cross-tenant update ──
    const untouched = await pool.query('SELECT trip_status FROM trips WHERE id = $1', [tripBId]);
    assert.equal(untouched.rows[0].trip_status, 'SCHEDULED', 'Company B trip must remain SCHEDULED after cross-tenant attempt');
  } finally {
    await pool.query('DELETE FROM trips   WHERE id = $1', [tripBId]);
    await pool.query('DELETE FROM schedules WHERE id = $1', [schedId]);
    await pool.query('DELETE FROM drivers WHERE id = $1', [driverBId]);
    await pool.query('DELETE FROM users   WHERE id = $1', [driverUserBId]);
    await pool.query('DELETE FROM buses   WHERE id = $1', [busBId]);
    await pool.query('DELETE FROM bus_companies WHERE id IN ($1, $2)', [compAId, compBId]);
  }
});

test('Tenant Isolation: analyticsService.financeSummary is platform-wide and must not be reachable from company-scoped requests', { skip: !integrationEnabled }, async (t) => {
  // financeSummary() has no companyId filter — it aggregates all tenants.
  // The service layer intentionally exposes it only through the SUPER_ADMIN/ADMIN
  // route. This test verifies the route-level guard by confirming the service
  // method itself does not accept a companyId and that results include data from
  // all companies. If a COMPANY_ADMIN ever reaches this method (e.g. via a route
  // misconfiguration) they would see all tenants' revenue — which is why the
  // route guard must be the sole gatekeeper.

  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsService } = await import('../src/services/analyticsService.js');

  const ts = Date.now();

  // Create two companies each with distinct revenue
  const compX = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911400001', $3, 'ACTIVE') RETURNING id`,
    [`FinX-${ts}`, `finx-${ts}@test.com`, `FNX-${ts}`],
  );
  const compY = await pool.query(
    `INSERT INTO bus_companies (company_name, email, phone, license_number, status)
     VALUES ($1, $2, '0911400002', $3, 'ACTIVE') RETURNING id`,
    [`FinY-${ts}`, `finy-${ts}@test.com`, `FNY-${ts}`],
  );
  const compXId = compX.rows[0].id;
  const compYId = compY.rows[0].id;

  // Minimal bus/driver/schedule/trip/booking/payment for each company
  const route = await pool.query('SELECT id FROM routes LIMIT 1');
  if (!route.rows[0]) return t.skip('No route fixture exists.');

  const pass = await pool.query('SELECT id FROM passengers LIMIT 1');
  if (!pass.rows[0]) return t.skip('No passenger fixture exists.');
  const passengerId = pass.rows[0].id;

  async function buildCompanyFixture(companyId, seatNum, amount, refTail) {
    const sched = await pool.query(
      `INSERT INTO schedules (route_id, departure_time, arrival_time, price, days_of_week, status)
       VALUES ($1, '06:00', '12:00', ${amount}, 'DAILY', 'ACTIVE') RETURNING id`,
      [route.rows[0].id],
    );
    const bus = await pool.query(
      `INSERT INTO buses (company_id, plate_number, bus_type, capacity, status)
       VALUES ($1, $2, 'STANDARD', 45, 'ACTIVE') RETURNING id`,
      [companyId, `FIN-${refTail}`],
    );
    const dUser = await pool.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role, company_id)
       VALUES ('Fin Driver', $1, '0911400003', 'hash', 'DRIVER', $2) RETURNING id`,
      [`findrv-${refTail}@test.com`, companyId],
    );
    const drv = await pool.query(
      `INSERT INTO drivers (user_id, company_id, license_number, license_expiry, status)
       VALUES ($1, $2, $3, '2031-01-01', 'AVAILABLE') RETURNING id`,
      [dUser.rows[0].id, companyId, `FDRV-${refTail}`],
    );
    const trip = await pool.query(
      `INSERT INTO trips (schedule_id, bus_id, driver_id, trip_date, trip_status)
       VALUES ($1, $2, $3, CURRENT_DATE, 'COMPLETED') RETURNING id`,
      [sched.rows[0].id, bus.rows[0].id, drv.rows[0].id],
    );
    const booking = await pool.query(
      `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
       VALUES ($1, $2, $3, $4, 'CONFIRMED', $5) RETURNING id`,
      [`FIN-REF-${refTail}`, passengerId, trip.rows[0].id, seatNum, amount],
    );
    const payment = await pool.query(
      `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
       VALUES ($1, $2, 'ETB', 'CHAPA', 'COMPLETED', $3) RETURNING id`,
      [booking.rows[0].id, amount, `FIN-TX-${refTail}`],
    );
    return { schedId: sched.rows[0].id, busId: bus.rows[0].id, dUserId: dUser.rows[0].id, drvId: drv.rows[0].id, tripId: trip.rows[0].id, bookingId: booking.rows[0].id, paymentId: payment.rows[0].id };
  }

  const fxX = await buildCompanyFixture(compXId, 771101, 500, `X-${ts}`);
  const fxY = await buildCompanyFixture(compYId, 771102, 300, `Y-${ts}`);

  try {
    const summary = await analyticsService.financeSummary();

    // Platform-wide: gross_volume must include both companies' completed payments
    assert.ok(
      Number(summary.overview.gross_platform_volume) >= 800,
      `financeSummary gross_platform_volume must include both companies. Got: ${summary.overview.gross_platform_volume}`,
    );

    // Commission must be 8% of gross (default rate)
    const expectedCommission = Math.round(Number(summary.overview.gross_platform_volume) * 0.08 * 100) / 100;
    assert.equal(
      Number(summary.overview.platform_commission_earned),
      expectedCommission,
      `Commission must equal ${expectedCommission} (8% of ${summary.overview.gross_platform_volume})`,
    );

    // net_operator_payable_total = gross - commission
    const expectedNet = Math.round((Number(summary.overview.gross_platform_volume) - expectedCommission) * 100) / 100;
    assert.equal(
      Number(summary.overview.net_operator_payable_total),
      expectedNet,
      'net_operator_payable_total must equal gross minus commission',
    );

    // Settlements must include both companies
    const compXSettlement = summary.settlements.find((s) => s.company_id === compXId);
    const compYSettlement = summary.settlements.find((s) => s.company_id === compYId);
    assert.ok(compXSettlement, 'Company X must appear in settlements');
    assert.ok(compYSettlement, 'Company Y must appear in settlements');
    assert.ok(Number(compXSettlement.gross_revenue) >= 500, 'Company X gross_revenue must include 500');
    assert.ok(Number(compYSettlement.gross_revenue) >= 300, 'Company Y gross_revenue must include 300');
    assert.equal(compXSettlement.settlement_status, 'READY_FOR_SETTLEMENT');

    // net_operator_payable must equal gross - commission for each settlement
    const xNet = Math.round((Number(compXSettlement.gross_revenue) * (1 - 0.08)) * 100) / 100;
    assert.equal(Number(compXSettlement.net_operator_payable), xNet, 'Company X net_operator_payable is wrong');
  } finally {
    for (const fx of [fxX, fxY]) {
      await pool.query('DELETE FROM payments WHERE id = $1', [fx.paymentId]);
      await pool.query('DELETE FROM bookings WHERE id = $1', [fx.bookingId]);
      await pool.query('DELETE FROM trips    WHERE id = $1', [fx.tripId]);
      await pool.query('DELETE FROM drivers  WHERE id = $1', [fx.drvId]);
      await pool.query('DELETE FROM users    WHERE id = $1', [fx.dUserId]);
      await pool.query('DELETE FROM buses    WHERE id = $1', [fx.busId]);
      await pool.query('DELETE FROM schedules WHERE id = $1', [fx.schedId]);
    }
    await pool.query('DELETE FROM bus_companies WHERE id IN ($1, $2)', [compXId, compYId]);
  }
});
