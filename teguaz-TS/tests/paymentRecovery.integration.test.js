import test from 'node:test';
import assert from 'node:assert/strict';

const integrationEnabled = process.env.RUN_DB_TESTS === '1';
let testPool;

test.after(async () => {
  await testPool?.end();
});

test('Issue 1: Payment on cancelled booking persists REFUND_PENDING, audit, and refund record before 409', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingService } = await import('../src/services/bookingService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-CANCEL-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888801, 'CANCELLED', 250) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id]
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 250, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef]
  );
  const paymentId = paymentRes.rows[0].id;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/transaction/verify')) {
      return {
        ok: true,
        json: async () => ({
          status: 'success',
          data: { status: 'success', amount: 250, currency: 'ETB', tx_ref: txRef },
        }),
      };
    }
    return originalFetch(url);
  };

  try {
    await assert.rejects(
      () => bookingService.confirmChapaPayment(txRef),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.match(err.message, /cancelled before payment confirmation/);
        return true;
      }
    );

    // Verify database state: Refund and audit MUST be committed, not rolled back!
    const paymentCheck = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
    assert.equal(paymentCheck.rows[0]?.payment_status, 'REFUND_PENDING', 'Payment status must be REFUND_PENDING');

    const auditCheck = await pool.query('SELECT event_type FROM payment_audits WHERE payment_id = $1', [paymentId]);
    const eventTypes = auditCheck.rows.map((r) => r.event_type);
    assert.ok(eventTypes.includes('PAYMENT_AFTER_CANCELLATION'), 'Audit event PAYMENT_AFTER_CANCELLATION must be persisted');

    const refundCheck = await pool.query('SELECT status, amount FROM refunds WHERE payment_id = $1', [paymentId]);
    assert.equal(refundCheck.rowCount, 1, 'Refund record must be created and persisted in database');
    assert.equal(Number(refundCheck.rows[0].amount), 250);
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM refunds WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Issue 2: Payment on expired reservation persists REFUND_PENDING, audit, releases seat, and creates refund record before 409', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingService } = await import('../src/services/bookingService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-EXPIRE-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const pastDate = new Date(Date.now() - 10 * 60 * 1000);
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price, expires_at)
     VALUES ($1, $2, $3, 888802, 'PENDING', 300, $4) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id, pastDate]
  );
  const bookingId = bookingRes.rows[0].id;
  await pool.query('INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 888802)', [bookingId, fixture.rows[0].trip_id]);

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 300, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef]
  );
  const paymentId = paymentRes.rows[0].id;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/transaction/verify')) {
      return {
        ok: true,
        json: async () => ({
          status: 'success',
          data: { status: 'success', amount: 300, currency: 'ETB', tx_ref: txRef },
        }),
      };
    }
    return originalFetch(url);
  };

  try {
    await assert.rejects(
      () => bookingService.confirmChapaPayment(txRef),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.match(err.message, /expired before payment confirmation/);
        return true;
      }
    );

    const bookingCheck = await pool.query('SELECT booking_status FROM bookings WHERE id = $1', [bookingId]);
    assert.equal(bookingCheck.rows[0]?.booking_status, 'EXPIRED', 'Booking status must be updated to EXPIRED');

    const paymentCheck = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
    assert.equal(paymentCheck.rows[0]?.payment_status, 'REFUND_PENDING', 'Payment status must be REFUND_PENDING');

    const auditCheck = await pool.query('SELECT event_type FROM payment_audits WHERE payment_id = $1', [paymentId]);
    const eventTypes = auditCheck.rows.map((r) => r.event_type);
    assert.ok(eventTypes.includes('PAYMENT_AFTER_EXPIRATION'), 'Audit event PAYMENT_AFTER_EXPIRATION must be persisted');

    const refundCheck = await pool.query('SELECT status, amount FROM refunds WHERE payment_id = $1', [paymentId]);
    assert.equal(refundCheck.rowCount, 1, 'Refund record must be created and persisted in database');

    const seatCheck = await pool.query('SELECT id FROM booking_seats WHERE booking_id = $1', [bookingId]);
    assert.equal(seatCheck.rowCount, 0, 'Seats must be released');
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM refunds WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM booking_seats WHERE booking_id = $1', [bookingId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Terminal Chapa failure closes a pending booking and releases its seats', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingService } = await import('../src/services/bookingService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-FAILED-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888899, 'PENDING', 200) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id],
  );
  const bookingId = bookingRes.rows[0].id;
  await pool.query(
    'INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 888899)',
    [bookingId, fixture.rows[0].trip_id],
  );
  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 200, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef],
  );
  const paymentId = paymentRes.rows[0].id;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      status: 'success',
      data: { status: 'FAILED/CANCELLED', amount: 200, currency: 'ETB', tx_ref: txRef },
    }),
  });

  try {
    const result = await bookingService.confirmChapaPayment(txRef);
    assert.equal(result.payment_status, 'FAILED');
    assert.equal(result.booking_status, 'CANCELLED');

    const paymentCheck = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
    assert.equal(paymentCheck.rows[0]?.payment_status, 'FAILED');
    const bookingCheck = await pool.query('SELECT booking_status FROM bookings WHERE id = $1', [bookingId]);
    assert.equal(bookingCheck.rows[0]?.booking_status, 'CANCELLED');
    const seatCheck = await pool.query('SELECT id FROM booking_seats WHERE booking_id = $1', [bookingId]);
    assert.equal(seatCheck.rowCount, 0);

    const auditCheck = await pool.query('SELECT event_type FROM payment_audits WHERE payment_id = $1', [paymentId]);
    assert.ok(auditCheck.rows.some((row) => row.event_type === 'VERIFICATION_FAILED'));
    assert.ok(!auditCheck.rows.some((row) => row.event_type === 'VERIFICATION_PENDING'));
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM booking_seats WHERE booking_id = $1', [bookingId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Issue 3: findReconciliationCandidates picks up stale INITIALIZING payments', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { paymentRepository } = await import('../src/repositories/paymentRepository.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-STALE-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888803, 'PENDING', 100) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id]
  );
  const bookingId = bookingRes.rows[0].id;

  const staleTime = new Date(Date.now() - 5 * 60 * 1000); // 5 mins ago
  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference, last_initialization_at)
     VALUES ($1, 100, 'ETB', 'CHAPA', 'INITIALIZING', $2, $3) RETURNING id`,
    [bookingId, txRef, staleTime]
  );
  const paymentId = paymentRes.rows[0].id;

  try {
    const candidates = await paymentRepository.findReconciliationCandidates();
    const found = candidates.find((c) => c.id === paymentId);
    assert.ok(found, 'Stale INITIALIZING payment must be returned as a reconciliation candidate');
    assert.equal(found.transaction_reference, txRef);
  } finally {
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Improvement 1: Refund worker concurrency lease ensures mutual exclusion', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { refundRepository } = await import('../src/repositories/refundRepository.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-LEASE-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888804, 'CANCELLED', 150) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id]
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 150, 'ETB', 'CHAPA', 'REFUND_PENDING', $2) RETURNING id`,
    [bookingId, txRef]
  );
  const paymentId = paymentRes.rows[0].id;

  const refund = await refundRepository.create({
    paymentId,
    bookingId,
    amount: 150,
    currency: 'ETB',
    providerReference: txRef,
    providerIdempotencyKey: `refund-lease-${paymentId}`,
  });

  try {
    // First worker instance claims the refund
    const worker1Claim = await refundRepository.claimAttempt(refund.id);
    assert.ok(worker1Claim, 'First worker must successfully claim lease');
    assert.equal(worker1Claim.status, 'PROCESSING');

    // Second worker instance tries to claim simultaneously
    const worker2Claim = await refundRepository.claimAttempt(refund.id);
    assert.equal(worker2Claim, null, 'Second concurrent worker must NOT be able to claim active lease');
  } finally {
    await pool.query('DELETE FROM refunds WHERE id = $1', [refund.id]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Improvement 2: Analytics by_route accurately sums revenue without seat multiplication or duplication', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { analyticsRepository } = await import('../src/repositories/analyticsRepository.js');

  const fixture = await pool.query(`
    SELECT t.id AS trip_id, b.company_id, r.origin, r.destination
    FROM trips t
    JOIN buses b ON b.id = t.bus_id
    JOIN schedules s ON s.id = t.schedule_id
    JOIN routes r ON r.id = s.route_id
    LIMIT 1
  `);
  if (!fixture.rows[0]) return t.skip('No trip fixture exists.');

  const passFixture = await pool.query('SELECT id FROM passengers LIMIT 1');
  const passengerId = passFixture.rows[0]?.id;
  if (!passengerId) return t.skip('No passenger fixture.');

  const txRef1 = `TEST-ANALYTICS-1-${Date.now()}`;
  const txRef2 = `TEST-ANALYTICS-2-${Date.now()}`;

  const booking1 = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888805, 'CONFIRMED', 300) RETURNING id`,
    [txRef1, passengerId, fixture.rows[0].trip_id]
  );
  const booking2 = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888806, 'CONFIRMED', 400) RETURNING id`,
    [txRef2, passengerId, fixture.rows[0].trip_id]
  );

  // Insert multiple seats for booking1 to ensure seat joins never multiply revenue
  await pool.query('INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 888805)', [booking1.rows[0].id, fixture.rows[0].trip_id]);
  await pool.query('INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 888807)', [booking1.rows[0].id, fixture.rows[0].trip_id]);

  const payment1 = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 300, 'ETB', 'CHAPA', 'COMPLETED', $2) RETURNING id`,
    [booking1.rows[0].id, txRef1]
  );
  const payment2 = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 400, 'ETB', 'CHAPA', 'COMPLETED', $2) RETURNING id`,
    [booking2.rows[0].id, txRef2]
  );

  try {
    const report = await analyticsRepository.summary({ companyId: fixture.rows[0].company_id });
    const routeRow = report.by_route.find(
      (r) => r.origin === fixture.rows[0].origin && r.destination === fixture.rows[0].destination
    );
    assert.ok(routeRow, 'Route row should exist');
    assert.ok(Number(routeRow.revenue) >= 700, 'Route revenue must accurately include completed payments');
    assert.ok(routeRow.bookings >= 2, 'Route bookings count must accurately reflect distinct bookings');
  } finally {
    await pool.query('DELETE FROM payments WHERE id IN ($1, $2)', [payment1.rows[0].id, payment2.rows[0].id]);
    await pool.query('DELETE FROM booking_seats WHERE booking_id IN ($1, $2)', [booking1.rows[0].id, booking2.rows[0].id]);
    await pool.query('DELETE FROM bookings WHERE id IN ($1, $2)', [booking1.rows[0].id, booking2.rows[0].id]);
  }
});

test('Issue 4: Refund service confirms completed status and keeps acknowledged refund pending', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { refundRepository } = await import('../src/repositories/refundRepository.js');
  const { refundService } = await import('../src/services/refundService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-REFUND-CONFIRM-${Date.now()}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888808, 'CANCELLED', 120) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id]
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 120, 'ETB', 'CHAPA', 'REFUND_PENDING', $2) RETURNING id`,
    [bookingId, txRef]
  );
  const paymentId = paymentRes.rows[0].id;

  const refund = await refundRepository.create({
    paymentId,
    bookingId,
    amount: 120,
    currency: 'ETB',
    providerReference: txRef,
    providerIdempotencyKey: `refund-confirm-${paymentId}`,
  });

  const originalFetch = globalThis.fetch;
  try {
    // 1. When gateway only acknowledges receipt:
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'success',
        data: { status: 'pending', message: 'Refund initiated' },
      }),
    });

    const ackResult = await refundService.process(refund.id);
    assert.equal(ackResult.status, 'PENDING');
    assert.equal(ackResult.acknowledged, true);

    const refundPending = await refundRepository.findById(refund.id);
    assert.equal(refundPending.status, 'PENDING');

    // Reset last_attempt_at so it can be processed again immediately
    await pool.query('UPDATE refunds SET last_attempt_at = NULL, next_attempt_at = CURRENT_TIMESTAMP WHERE id = $1', [refund.id]);

    // 2. When gateway returns confirmed completion:
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: 'success',
        data: { status: 'completed', message: 'Refund processed' },
      }),
    });

    const confirmedResult = await refundService.process(refund.id);
    assert.equal(confirmedResult.status, 'REFUNDED');

    const refundFinal = await refundRepository.findById(refund.id);
    assert.equal(refundFinal.status, 'REFUNDED');

    const paymentFinal = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
    assert.equal(paymentFinal.rows[0].payment_status, 'REFUNDED');
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM refunds WHERE id = $1', [refund.id]);
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Payment confirmation rejects mismatched transaction reference returned by provider', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingService } = await import('../src/services/bookingService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-MISMATCH-${Date.now()}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888809, 'PENDING', 200) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id]
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 200, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef]
  );
  const paymentId = paymentRes.rows[0].id;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      status: 'success',
      data: { status: 'success', amount: 200, currency: 'ETB', tx_ref: 'DIFFERENT-TX-REF-1234' },
    }),
  });

  try {
    await assert.rejects(
      () => bookingService.confirmChapaPayment(txRef),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.match(err.message, /provider transaction reference does not match/);
        return true;
      }
    );

    const paymentCheck = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
    assert.equal(paymentCheck.rows[0].payment_status, 'PAYMENT_EXCEPTION');

    const auditCheck = await pool.query('SELECT event_type FROM payment_audits WHERE payment_id = $1', [paymentId]);
    const events = auditCheck.rows.map((r) => r.event_type);
    assert.ok(events.includes('TRANSACTION_REFERENCE_MISMATCH'));
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Refund service transitions terminal provider rejection to NEEDS_REVIEW with escalation', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { refundRepository } = await import('../src/repositories/refundRepository.js');
  const { refundService } = await import('../src/services/refundService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-REFUND-REJECT-${Date.now()}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888810, 'CANCELLED', 175) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id]
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 175, 'ETB', 'CHAPA', 'REFUND_PENDING', $2) RETURNING id`,
    [bookingId, txRef]
  );
  const paymentId = paymentRes.rows[0].id;

  const refund = await refundRepository.create({
    paymentId,
    bookingId,
    amount: 175,
    currency: 'ETB',
    providerReference: txRef,
    providerIdempotencyKey: `refund-reject-${paymentId}`,
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      status: 'success',
      data: { status: 'failed', refund_status: 'rejected', message: 'Account closed by bank' },
    }),
  });

  try {
    const result = await refundService.process(refund.id);
    assert.equal(result.status, 'NEEDS_REVIEW');
    assert.equal(result.rejected, true);

    const refundCheck = await refundRepository.findById(refund.id);
    assert.equal(refundCheck.status, 'NEEDS_REVIEW');
    assert.match(refundCheck.last_error, /Provider rejected refund/);

    const auditCheck = await pool.query('SELECT event_type FROM payment_audits WHERE payment_id = $1', [paymentId]);
    const events = auditCheck.rows.map((r) => r.event_type);
    assert.ok(events.includes('REFUND_TERMINAL_FAILURE'));
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM support_requests WHERE description LIKE $1', [`%${refund.id}%`]);
    await pool.query('DELETE FROM refunds WHERE id = $1', [refund.id]);
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Concurrent worker reconciliation lease prevents two instances from reconciling the same payment', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { paymentRepository } = await import('../src/repositories/paymentRepository.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-CONCUR-PAY-${Date.now()}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888811, 'PENDING', 220) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id]
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 220, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef]
  );
  const paymentId = paymentRes.rows[0].id;

  try {
    // Instance 1 claims candidate
    const claim1 = await paymentRepository.claimForReconciliation(paymentId);
    assert.ok(claim1, 'Instance 1 must successfully claim reconciliation candidate');

    // Instance 2 tries to claim same candidate concurrently
    const claim2 = await paymentRepository.claimForReconciliation(paymentId);
    assert.equal(claim2, null, 'Instance 2 must be blocked by active lease and return null');
  } finally {
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});




test('Seat concurrency: database unique constraint prevents two simultaneous bookings for the same seat', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingRepository } = await import('../src/repositories/bookingRepository.js');

  const fixture = await pool.query(`
    SELECT p.id AS passenger_id, t.id AS trip_id
    FROM passengers p CROSS JOIN trips t
    LIMIT 1
  `);
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const { passenger_id, trip_id } = fixture.rows[0];
  const seatNumber = 999901; // unlikely to conflict with real seats

  // Create two booking rows first — we insert into booking_seats in parallel to
  // simulate two concurrent requests both trying to claim the same seat.
  const bookingRef1 = `CONC-SEAT-1-${Date.now()}`;
  const bookingRef2 = `CONC-SEAT-2-${Date.now()}`;

  const b1 = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, $4, 'PENDING', 100) RETURNING id`,
    [bookingRef1, passenger_id, trip_id, seatNumber],
  );
  const b2 = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, $4, 'PENDING', 100) RETURNING id`,
    [bookingRef2, passenger_id, trip_id, seatNumber],
  );

  const bookingId1 = b1.rows[0].id;
  const bookingId2 = b2.rows[0].id;

  try {
    // Race both seat inserts concurrently — exactly one must succeed, one must fail
    const results = await Promise.allSettled([
      bookingRepository.reserveSeats({ booking_id: bookingId1, trip_id, seat_numbers: [seatNumber] }),
      bookingRepository.reserveSeats({ booking_id: bookingId2, trip_id, seat_numbers: [seatNumber] }),
    ]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed    = results.filter((r) => r.status === 'rejected');

    assert.equal(succeeded.length, 1, 'Exactly one concurrent seat reservation must succeed');
    assert.equal(failed.length, 1,    'Exactly one concurrent seat reservation must be rejected by the DB constraint');

    // PostgreSQL unique violation is error code 23505
    const rejectionError = failed[0].reason;
    assert.ok(
      rejectionError?.code === '23505' || /unique|duplicate/i.test(rejectionError?.message),
      `Expected a unique constraint violation (23505), got: ${rejectionError?.code} — ${rejectionError?.message}`,
    );

    // Confirm only one booking_seat row exists for this seat
    const seatRows = await pool.query(
      'SELECT id FROM booking_seats WHERE trip_id = $1 AND seat_number = $2',
      [trip_id, seatNumber],
    );
    assert.equal(seatRows.rowCount, 1, 'Only one booking_seats row must exist for the contested seat');
  } finally {
    await pool.query('DELETE FROM booking_seats WHERE trip_id = $1 AND seat_number = $2', [trip_id, seatNumber]);
    await pool.query('DELETE FROM bookings WHERE id IN ($1, $2)', [bookingId1, bookingId2]);
  }
});

// ─── Task 4 additions ────────────────────────────────────────────────────────

test('Chapa verify timeout leaves payment in reconcilable state and does not commit status change', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingService } = await import('../src/services/bookingService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-TIMEOUT-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888820, 'PENDING', 180) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id],
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 180, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef],
  );
  const paymentId = paymentRes.rows[0].id;

  const originalFetch = globalThis.fetch;
  // Simulate a network timeout — AbortError propagates out of bookingService.confirmChapaPayment
  globalThis.fetch = async () => {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    throw err;
  };

  try {
    await assert.rejects(
      () => bookingService.confirmChapaPayment(txRef),
      (err) => {
        assert.ok(err.statusCode === 504 || /timed out/i.test(err.message), `Expected 504/timeout, got ${err.statusCode}: ${err.message}`);
        return true;
      },
    );

    // Payment must still be in a reconcilable status — NOT COMPLETED or FAILED.
    // The worker must be able to pick it up and retry.
    const paymentCheck = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
    const status = paymentCheck.rows[0]?.payment_status;
    assert.ok(
      ['INITIATED', 'INITIATION_UNKNOWN', 'PENDING'].includes(status),
      `After verify timeout, payment must remain reconcilable. Got: ${status}`,
    );

    // Reconciliation lease must NOT have been set (no claim was made — only
    // confirmChapaPayment ran, which does not use the lease).
    const leaseCheck = await pool.query('SELECT reconciliation_claimed_at FROM payments WHERE id = $1', [paymentId]);
    assert.equal(leaseCheck.rows[0]?.reconciliation_claimed_at, null, 'Verify timeout must not set reconciliation_claimed_at');

    // Audit event for the timeout must exist so operators can diagnose it.
    const auditCheck = await pool.query('SELECT event_type FROM payment_audits WHERE payment_id = $1', [paymentId]);
    const events = auditCheck.rows.map((r) => r.event_type);
    assert.ok(
      events.some((e) => e === 'VERIFICATION_TIMEOUT' || e === 'VERIFICATION_ERROR'),
      `Expected VERIFICATION_TIMEOUT or VERIFICATION_ERROR audit event. Got: ${events.join(', ')}`,
    );
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Repeated Chapa webhook callback is idempotent — second confirmation returns COMPLETED without re-issuing ticket', { skip: !integrationEnabled }, async (t) => {
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingService } = await import('../src/services/bookingService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id, u.id AS user_id FROM passengers p JOIN users u ON u.id = p.user_id CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-IDEM-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888821, 'PENDING', 220) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id],
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 220, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef],
  );
  const paymentId = paymentRes.rows[0].id;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/transaction/verify')) {
      return {
        ok: true,
        json: async () => ({
          status: 'success',
          data: { status: 'success', amount: 220, currency: 'ETB', tx_ref: txRef },
        }),
      };
    }
    return originalFetch(url);
  };

  try {
    // First confirmation — should succeed and issue a ticket
    const first = await bookingService.confirmChapaPayment(txRef);
    assert.equal(first.payment_status, 'COMPLETED', 'First confirmation must return COMPLETED');
    assert.ok(first.ticket, 'First confirmation must issue a ticket');
    const ticketId = first.ticket.id;

    // Confirm payment is now in COMPLETED state and lease is released
    const paymentAfterFirst = await pool.query('SELECT payment_status, reconciliation_claimed_at FROM payments WHERE id = $1', [paymentId]);
    assert.equal(paymentAfterFirst.rows[0].payment_status, 'COMPLETED');
    assert.equal(paymentAfterFirst.rows[0].reconciliation_claimed_at, null, 'Lease must be cleared after COMPLETED');

    // Second confirmation — same tx_ref arrives again (duplicate webhook)
    const second = await bookingService.confirmChapaPayment(txRef);
    assert.equal(second.payment_status, 'COMPLETED', 'Second confirmation must still return COMPLETED');
    assert.ok(second.ticket, 'Second confirmation must return the same existing ticket');
    assert.equal(second.ticket.id, ticketId, 'Second confirmation must not create a new ticket');

    // Only one ticket must exist for this booking
    const ticketCount = await pool.query('SELECT COUNT(*) FROM tickets WHERE booking_id = $1', [bookingId]);
    assert.equal(Number(ticketCount.rows[0].count), 1, 'Duplicate webhook must not produce duplicate tickets');
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM tickets WHERE booking_id = $1', [bookingId]);
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM notifications WHERE user_id = $1', [fixture.rows[0].user_id]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Late payment after user-initiated cancellation creates REFUND_PENDING and refund record', { skip: !integrationEnabled }, async (t) => {
  // Distinct from Issue 1 (which uses a pre-cancelled fixture): this test
  // starts with a CONFIRMED booking, cancels it via bookingService.cancelBooking,
  // then simulates a late Chapa callback arriving after cancellation.
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { bookingService } = await import('../src/services/bookingService.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id, u.id AS user_id FROM passengers p JOIN users u ON u.id = p.user_id CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-LATE-CANCEL-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  // Start with a CONFIRMED booking (simulates state after payment was confirmed)
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888822, 'CONFIRMED', 260) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id],
  );
  const bookingId = bookingRes.rows[0].id;

  await pool.query('INSERT INTO booking_seats (booking_id, trip_id, seat_number) VALUES ($1, $2, 888822)', [bookingId, fixture.rows[0].trip_id]);

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 260, 'ETB', 'CHAPA', 'COMPLETED', $2) RETURNING id`,
    [bookingId, txRef],
  );
  const paymentId = paymentRes.rows[0].id;

  const ticketRes = await pool.query(
    `INSERT INTO tickets (booking_id, ticket_number, qr_code, status)
     VALUES ($1, $2, $3, 'ACTIVE') RETURNING id`,
    [bookingId, `TK-LATE-${Date.now()}`, `QR-LATE-${Date.now()}`],
  );
  const ticketId = ticketRes.rows[0].id;

  // Cancel via service (passenger-initiated)
  const passengerUser = { id: fixture.rows[0].user_id, role: 'PASSENGER' };
  await bookingService.cancelBooking(bookingId, passengerUser);

  // Verify cancellation state
  const cancelledBooking = await pool.query('SELECT booking_status FROM bookings WHERE id = $1', [bookingId]);
  assert.equal(cancelledBooking.rows[0].booking_status, 'CANCELLED');

  const cancelledPayment = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
  assert.equal(cancelledPayment.rows[0].payment_status, 'REFUND_PENDING', 'Cancellation of completed payment must set REFUND_PENDING');

  // Refund record must exist from the cancellation flow
  const refundAfterCancel = await pool.query('SELECT id, status FROM refunds WHERE payment_id = $1', [paymentId]);
  assert.equal(refundAfterCancel.rowCount, 1, 'Refund record must be created on cancellation');

  // Simulate a stale Chapa SUCCESS callback arriving now (late webhook)
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/transaction/verify')) {
      return {
        ok: true,
        json: async () => ({
          status: 'success',
          data: { status: 'success', amount: 260, currency: 'ETB', tx_ref: txRef },
        }),
      };
    }
    return originalFetch(url);
  };

  try {
    // Late confirm must NOT re-confirm the booking — it was already cancelled
    await assert.rejects(
      () => bookingService.confirmChapaPayment(txRef),
      (err) => {
        assert.ok(err.statusCode === 409, `Expected 409, got ${err.statusCode}: ${err.message}`);
        return true;
      },
    );

    // Payment must remain REFUND_PENDING (or move to REFUNDED if worker already ran),
    // never back to COMPLETED
    const finalPayment = await pool.query('SELECT payment_status FROM payments WHERE id = $1', [paymentId]);
    assert.ok(
      ['REFUND_PENDING', 'REFUNDED'].includes(finalPayment.rows[0].payment_status),
      `Payment must stay in refund flow after late callback. Got: ${finalPayment.rows[0].payment_status}`,
    );

    // Refund record must still exist and be in a valid state
    const finalRefund = await pool.query('SELECT status FROM refunds WHERE payment_id = $1', [paymentId]);
    assert.equal(finalRefund.rowCount, 1, 'Refund record must persist through late callback');
    assert.ok(
      ['PENDING', 'RETRY', 'PROCESSING', 'REFUNDED', 'NEEDS_REVIEW'].includes(finalRefund.rows[0].status),
      `Refund must be in a valid processing state. Got: ${finalRefund.rows[0].status}`,
    );

    // Second duplicate late callback must be idempotent — still 409
    await assert.rejects(
      () => bookingService.confirmChapaPayment(txRef),
      (err) => { assert.equal(err.statusCode, 409); return true; },
    );
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM support_requests WHERE description LIKE $1', [`%${refundAfterCancel.rows[0]?.id}%`]);
    await pool.query('DELETE FROM refunds WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM tickets WHERE id = $1', [ticketId]);
    await pool.query('DELETE FROM payment_audits WHERE payment_id = $1', [paymentId]);
    await pool.query('DELETE FROM notifications WHERE user_id = $1', [fixture.rows[0].user_id]);
    await pool.query('DELETE FROM booking_seats WHERE booking_id = $1', [bookingId]);
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});

test('Stale reconciliation lease expires and allows re-claim after 2-minute window', { skip: !integrationEnabled }, async (t) => {
  // Verifies that a payment claimed by a worker that then crashed (or took too
  // long) becomes re-claimable once reconciliation_claimed_at is older than 2 min.
  const { default: pool } = await import('../src/config/db.js');
  testPool = pool;
  const { paymentRepository } = await import('../src/repositories/paymentRepository.js');

  const fixture = await pool.query('SELECT p.id AS passenger_id, t.id AS trip_id FROM passengers p CROSS JOIN trips t LIMIT 1');
  if (!fixture.rows[0]) return t.skip('No passenger/trip fixture exists.');

  const txRef = `TEST-STALE-LEASE-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bookingRes = await pool.query(
    `INSERT INTO bookings (booking_reference, passenger_id, trip_id, seat_number, booking_status, total_price)
     VALUES ($1, $2, $3, 888823, 'PENDING', 190) RETURNING id`,
    [txRef, fixture.rows[0].passenger_id, fixture.rows[0].trip_id],
  );
  const bookingId = bookingRes.rows[0].id;

  const paymentRes = await pool.query(
    `INSERT INTO payments (booking_id, amount, currency, payment_method, payment_status, transaction_reference)
     VALUES ($1, 190, 'ETB', 'CHAPA', 'INITIATED', $2) RETURNING id`,
    [bookingId, txRef],
  );
  const paymentId = paymentRes.rows[0].id;

  try {
    // Worker A claims the record
    const claimA = await paymentRepository.claimForReconciliation(paymentId);
    assert.ok(claimA, 'Worker A must successfully claim the payment');

    // Simulate Worker A crashing — record still has an active lease.
    // A fresh claim attempt must fail (lease is < 2 min old).
    const claimB_fresh = await paymentRepository.claimForReconciliation(paymentId);
    assert.equal(claimB_fresh, null, 'Worker B must be blocked while Worker A lease is fresh');

    // Artificially age the lease beyond the 2-minute window
    await pool.query(
      `UPDATE payments SET reconciliation_claimed_at = CURRENT_TIMESTAMP - INTERVAL '3 minutes' WHERE id = $1`,
      [paymentId],
    );

    // Now Worker B must be able to re-claim
    const claimB_stale = await paymentRepository.claimForReconciliation(paymentId);
    assert.ok(claimB_stale, 'Worker B must be able to re-claim after stale lease expires');
    assert.equal(claimB_stale.id, paymentId);

    // Lease timestamp must be refreshed to now (not the old value)
    const updatedLease = await pool.query('SELECT reconciliation_claimed_at FROM payments WHERE id = $1', [paymentId]);
    const leaseAge = Date.now() - new Date(updatedLease.rows[0].reconciliation_claimed_at).getTime();
    assert.ok(leaseAge < 5000, `Re-claimed lease must be recent (within 5 s). Age was ${leaseAge} ms`);

    // Verify releaseReconciliationLease clears the field entirely
    await paymentRepository.releaseReconciliationLease(paymentId);
    const afterRelease = await pool.query('SELECT reconciliation_claimed_at FROM payments WHERE id = $1', [paymentId]);
    assert.equal(afterRelease.rows[0].reconciliation_claimed_at, null, 'releaseReconciliationLease must set field to NULL');
  } finally {
    await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    await pool.query('DELETE FROM bookings WHERE id = $1', [bookingId]);
  }
});
