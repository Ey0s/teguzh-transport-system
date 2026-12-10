import test from 'node:test';
import assert from 'node:assert/strict';
import { tripRepository } from '../src/repositories/tripRepository.js';
import { tripService } from '../src/services/tripService.js';

function captureQuery() {
  const calls = [];
  return {
    calls,
    client: {
      async query(sql, values = []) {
        calls.push({ sql, values });
        return { rows: [] };
      },
    },
  };
}

test('super-admin tracking feed is not capped and includes all active trip statuses', async () => {
  const { calls, client } = captureQuery();

  await tripRepository.findTrackableTripsForUser({ role: 'SUPER_ADMIN' }, client);

  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /t\.trip_status IN \('EN_ROUTE', 'BOARDING', 'SCHEDULED', 'DELAYED'\)/);
  assert.doesNotMatch(calls[0].sql, /LIMIT\s+\d+/i);
  assert.deepEqual(calls[0].values, []);
});

test('company-admin tracking feed is restricted to that company', async () => {
  const { calls, client } = captureQuery();

  await tripRepository.findTrackableTripsForUser(
    { role: 'COMPANY_ADMIN', companyId: 'company-a' },
    client
  );

  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /WHERE b\.company_id = \$1/);
  assert.deepEqual(calls[0].values, ['company-a']);
});

test('company-admin tracking resolves the company id and rejects unlinked accounts', async () => {
  const originalFind = tripRepository.findTrackableTripsForUser;
  let receivedUser;
  tripRepository.findTrackableTripsForUser = async (user) => {
    receivedUser = user;
    return [];
  };

  try {
    await tripService.getTrackableTrips({ role: 'COMPANY_ADMIN', company_id: 'company-a' });
    assert.equal(receivedUser.companyId, 'company-a');
    await assert.rejects(
      tripService.getTrackableTrips({ role: 'COMPANY_ADMIN' }),
      (error) => error.statusCode === 403
    );
  } finally {
    tripRepository.findTrackableTripsForUser = originalFind;
  }
});
