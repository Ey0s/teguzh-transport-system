import test from 'node:test';
import assert from 'node:assert/strict';
import { isPaymentAmountValid, assertCompanyAccess } from '../src/utils/tenantAccess.js';

test('payment policy rejects amount and currency mismatches', () => {
  assert.equal(isPaymentAmountValid(125, 125, 'ETB', 'ETB'), true);
  assert.equal(isPaymentAmountValid(125, 124, 'ETB', 'ETB'), false);
  assert.equal(isPaymentAmountValid(125, 125, 'ETB', 'USD'), false);
});

test('tenant policy permits only the owning company or explicit global roles', () => {
  assert.doesNotThrow(() => assertCompanyAccess('company-a', { role: 'COMPANY_ADMIN', companyId: 'company-a' }));
  assert.throws(() => assertCompanyAccess('company-b', { role: 'COMPANY_ADMIN', companyId: 'company-a' }), /Forbidden/);
  assert.doesNotThrow(() => assertCompanyAccess('company-b', { role: 'SUPER_ADMIN' }));
});