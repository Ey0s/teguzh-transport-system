import test from 'node:test';
import assert from 'node:assert/strict';

const integrationEnabled = process.env.RUN_DB_TESTS === '1';
let testPool;

test.after(async () => {
  await testPool?.end();
});

test('definite SMS rejection removes pending registration but retains failed SMS audit', { skip: !integrationEnabled }, async () => {
  process.env.SMS_PROVIDER = 'smsethiopia';
  process.env.SMSETHIOPIA_API_KEY = 'test-api-key';

  const { default: pool, transaction } = await import('../src/config/db.js');
  const { pendingRegistrationRepository } = await import('../src/repositories/pendingRegistrationRepository.js');
  const { smsJobRepository } = await import('../src/repositories/smsJobRepository.js');
  const { pendingRegistrationService } = await import('../src/services/pendingRegistrationService.js');
  testPool = pool;

  const email = `sms-failure-${Date.now()}@example.test`;
  const phone = `+2519${String(Date.now()).slice(-8)}`;
  const createdAfter = new Date(Date.now() - 1000);
  const originalFetch = globalThis.fetch;
  let sendAttempts = 0;
  await transaction(async (client) => {
    const pending = await pendingRegistrationRepository.create({
      full_name: 'Previous SMS Failure',
      email,
      phone_number: phone,
      password_hash: 'test-password-hash',
      otp_hash: 'a'.repeat(64),
      expires_at: new Date(Date.now() + 300000),
      max_attempts: 5,
    }, client);
    const job = await smsJobRepository.create({
      pending_registration_id: pending.id,
      phone_number: phone,
      message: 'Previous failed test SMS',
    }, client);
    await smsJobRepository.markFailed(job.id, 'delivery_unconfirmed:SMS_GATEWAY_UNAVAILABLE', client);
  });
  globalThis.fetch = async () => {
    sendAttempts += 1;
    return { ok: false, status: 400 };
  };

  try {
    await assert.rejects(
      pendingRegistrationService.create({
        full_name: 'SMS Failure Test',
        email,
        phone,
        password: 'TestPassword123!',
      }),
      { statusCode: 503 },
    );

    assert.equal(await pendingRegistrationRepository.findByEmail(email), null);
    assert.equal(sendAttempts, 1);

    const { rows } = await pool.query(
      `SELECT status, error_message, pending_registration_id FROM sms_jobs
       WHERE phone_number = $1 AND created_at >= $2`,
      [phone, createdAfter],
    );
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.status === 'failed'));
    assert.ok(rows.some((row) => row.error_message === 'delivery_unconfirmed:SMS_GATEWAY_UNAVAILABLE'));
    assert.ok(rows.some((row) => row.error_message === 'provider_http_400'));
    assert.ok(rows.every((row) => row.pending_registration_id === null));
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM sms_jobs WHERE phone_number = $1 AND created_at >= $2', [phone, createdAfter]);
    await pool.query('DELETE FROM pending_registrations WHERE email = $1', [email]);
  }
});

test('SMS transport failure without an HTTP status keeps signup pending as unconfirmed', { skip: !integrationEnabled }, async () => {
  process.env.SMS_PROVIDER = 'smsethiopia';
  process.env.SMSETHIOPIA_API_KEY = 'test-api-key';

  const { default: pool } = await import('../src/config/db.js');
  const { pendingRegistrationRepository } = await import('../src/repositories/pendingRegistrationRepository.js');
  const { pendingRegistrationService } = await import('../src/services/pendingRegistrationService.js');
  testPool = pool;

  const email = `sms-unconfirmed-${Date.now()}@example.test`;
  const phone = `+2519${String(Date.now()).slice(-8)}`;
  const createdAfter = new Date(Date.now() - 1000);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const error = new TypeError('fetch failed');
    error.cause = Object.assign(new Error('socket closed'), { code: 'ECONNRESET' });
    throw error;
  };

  try {
    const result = await pendingRegistrationService.create({
      full_name: 'SMS Unconfirmed Test',
      email,
      phone,
      password: 'TestPassword123!',
    });

    assert.equal(result.sms_delivery_status, 'unconfirmed');
    assert.ok(await pendingRegistrationRepository.findByEmail(email));
    const { rows } = await pool.query(
      `SELECT status, error_message FROM sms_jobs
       WHERE phone_number = $1 AND created_at >= $2`,
      [phone, createdAfter],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'failed');
    assert.equal(rows[0].error_message, 'delivery_unconfirmed:SMS_GATEWAY_UNAVAILABLE');
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query('DELETE FROM sms_jobs WHERE phone_number = $1 AND created_at >= $2', [phone, createdAfter]);
    await pool.query('DELETE FROM pending_registrations WHERE email = $1', [email]);
  }
});
