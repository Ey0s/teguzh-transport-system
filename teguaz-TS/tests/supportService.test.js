import test from 'node:test';
import assert from 'node:assert/strict';
import { companyRepository } from '../src/repositories/companyRepository.js';
import { supportRepository } from '../src/repositories/supportRepository.js';
import { supportService } from '../src/services/supportService.js';

test('general support requests are assigned to a selected active company', async (t) => {
  t.mock.method(companyRepository, 'findById', async () => ({ id: 'company-id', status: 'ACTIVE' }));
  const create = t.mock.method(supportRepository, 'create', async (request) => request);

  const result = await supportService.create('passenger-id', {
    subject: 'Left bag',
    description: 'I left a bag on the bus.',
    company_id: 'company-id',
  }, { id: 'passenger-id', role: 'PASSENGER' });

  assert.equal(result.companyId, 'company-id');
  assert.equal(create.mock.calls.length, 1);
});

test('general support requests require an active company', async () => {
  await assert.rejects(
    supportService.create('passenger-id', {
      subject: 'Left bag',
      description: 'I left a bag on the bus.',
    }, { id: 'passenger-id', role: 'PASSENGER' }),
    (error) => error.statusCode === 400,
  );
});

test('passengers can route their own previously unassigned general request', async (t) => {
  t.mock.method(supportRepository, 'findById', async () => ({
    id: 'case-id',
    user_id: 'passenger-id',
    booking_id: null,
    company_id: null,
  }));
  t.mock.method(companyRepository, 'findById', async () => ({ id: 'company-id', status: 'ACTIVE' }));
  const assignCompany = t.mock.method(supportRepository, 'assignCompany', async (id, companyId) => ({
    id,
    company_id: companyId,
  }));

  const result = await supportService.assignCompany(
    'case-id',
    'company-id',
    { id: 'passenger-id', role: 'PASSENGER' },
  );

  assert.equal(result.company_id, 'company-id');
  assert.equal(assignCompany.mock.calls.length, 1);
});
