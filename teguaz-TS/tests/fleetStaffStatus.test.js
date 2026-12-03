import test from 'node:test';
import assert from 'node:assert/strict';
import { fleetService } from '../src/services/fleetService.js';
import { userRepository } from '../src/repositories/userRepository.js';

test('staff status updates are limited to company-linked staff accounts', async () => {
  let captured;
  const client = {
    async query(sql, values) {
      captured = { sql, values };
      return { rows: [{ id: 'staff-1', status: 'SUSPENDED' }] };
    },
  };

  await userRepository.updateStaffStatus('staff-1', 'company-1', 'SUSPENDED', client);

  assert.deepEqual(captured.values, ['staff-1', 'company-1', 'SUSPENDED']);
  assert.match(captured.sql, /u\.company_id = \$2/);
  assert.match(captured.sql, /d\.company_id = \$2/);
  assert.match(captured.sql, /u\.role IN \('COMPANY_ADMIN', 'INSPECTOR', 'DRIVER'\)/);
});

test('staff status updates reject unsupported account states', async () => {
  await assert.rejects(
    fleetService.updateStaffStatus({
      userId: 'staff-1',
      companyId: 'company-1',
      status: 'PENDING',
    }),
    /Staff status must be ACTIVE or SUSPENDED/,
  );
});
