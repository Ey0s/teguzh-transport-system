import test from 'node:test';
import assert from 'node:assert/strict';
import pool from '../src/config/db.js';
import { supportRepository } from '../src/repositories/supportRepository.js';

test('passenger support history hides refund escalations while company inbox retains them', async (t) => {
  const queries = [];
  t.mock.method(pool, 'query', async (sql, values) => {
    queries.push({ sql, values });
    return { rows: [] };
  });

  await supportRepository.list({ userId: 'passenger-id' });
  await supportRepository.list({ companyId: 'company-id' });

  assert.match(queries[0].sql, /s\.subject <> 'Refund requires review'/);
  assert.deepEqual(queries[0].values, ['passenger-id']);
  assert.doesNotMatch(queries[1].sql, /s\.subject <> 'Refund requires review'/);
  assert.match(queries[1].sql, /COALESCE\(support_bus\.company_id, s\.company_id, u\.company_id\)/);
});

test('closing a support case binds its resolution flag separately from the status value', async (t) => {
  let query;
  t.mock.method(pool, 'query', async (sql, values) => {
    query = { sql, values };
    return { rows: [{ id: 'case-id', status: 'CLOSED' }] };
  });

  await supportRepository.updateStatus('case-id', 'CLOSED');

  assert.match(query.sql, /resolved_at = CASE WHEN \$3::boolean THEN CURRENT_TIMESTAMP ELSE NULL END/);
  assert.deepEqual(query.values, ['case-id', 'CLOSED', true]);
});

test('company assignment only updates an unlinked request owned by the passenger', async (t) => {
  let query;
  t.mock.method(pool, 'query', async (sql, values) => {
    query = { sql, values };
    return { rows: [{ id: 'case-id', company_id: 'company-id' }] };
  });

  await supportRepository.assignCompany('case-id', 'company-id', 'passenger-id');

  assert.match(query.sql, /WHERE id = \$1 AND user_id = \$3 AND booking_id IS NULL AND company_id IS NULL/);
  assert.deepEqual(query.values, ['case-id', 'company-id', 'passenger-id']);
});
