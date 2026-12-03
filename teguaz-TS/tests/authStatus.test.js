import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticateToken } from '../src/middlewares/authMiddleware.js';
import { companyRepository } from '../src/repositories/companyRepository.js';
import { userRepository } from '../src/repositories/userRepository.js';
import { generateToken } from '../src/utils/security.js';

async function authenticate({ user, company, claims = {} }) {
  const originalFindUser = userRepository.findById;
  const originalFindCompany = companyRepository.findById;
  userRepository.findById = async () => user;
  companyRepository.findById = async () => company;
  const request = {
    headers: { authorization: `Bearer ${generateToken({ id: 'user-1', role: user?.role, ...claims })}` },
    path: '/api/v1/test',
  };
  let receivedError = null;
  try {
    await authenticateToken(request, {}, (error) => { receivedError = error || null; });
  } finally {
    userRepository.findById = originalFindUser;
    companyRepository.findById = originalFindCompany;
  }
  return { request, receivedError };
}

test('authentication rejects suspended staff accounts', async () => {
  const { receivedError } = await authenticate({ user: null });
  assert.equal(receivedError?.statusCode, 403);
});

test('authentication rejects users whose company is suspended', async () => {
  const { receivedError } = await authenticate({
    user: { id: 'user-1', role: 'COMPANY_ADMIN', status: 'ACTIVE', company_id: 'company-1' },
    company: { id: 'company-1', status: 'SUSPENDED' },
    claims: { companyId: 'company-1' },
  });
  assert.equal(receivedError?.statusCode, 403);
});

test('authentication hydrates roles from the active database user', async () => {
  const { request, receivedError } = await authenticate({
    user: { id: 'user-1', role: 'COMPANY_ADMIN', status: 'ACTIVE', company_id: 'company-1' },
    company: { id: 'company-1', status: 'ACTIVE' },
    claims: { role: 'INSPECTOR', companyId: 'company-1' },
  });
  assert.equal(receivedError, null);
  assert.equal(request.user.role, 'COMPANY_ADMIN');
  assert.equal(request.user.companyId, 'company-1');
});
