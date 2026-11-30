import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneVerificationRepository } from '../src/repositories/phoneVerificationRepository.js';

test('markVerified issues separate parameterized updates for verification and user', async () => {
  const queries = [];
  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
    },
  };

  await phoneVerificationRepository.markVerified('verification-id', 'user-id', client);

  assert.equal(queries.length, 2);
  assert.match(queries[0].sql, /UPDATE phone_verifications/);
  assert.deepEqual(queries[0].params, ['verification-id']);
  assert.match(queries[1].sql, /UPDATE users/);
  assert.deepEqual(queries[1].params, ['user-id']);
});
