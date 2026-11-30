import { AppError } from './AppError.js';

export function assertCompanyAccess(resourceCompanyId, requesterUser, resourceName = 'record') {
  if (requesterUser.role === 'SUPER_ADMIN' || requesterUser.role === 'ADMIN') return;
  if (['COMPANY_ADMIN', 'INSPECTOR'].includes(requesterUser.role) && resourceCompanyId === requesterUser.companyId) return;
  throw new AppError(`Forbidden: You cannot access this ${resourceName}.`, 403);
}

export function isPaymentAmountValid(expectedAmount, receivedAmount, expectedCurrency = 'ETB', receivedCurrency = 'ETB') {
  return Number.isFinite(Number(receivedAmount))
    && Number(receivedAmount) === Number(expectedAmount)
    && String(receivedCurrency).toUpperCase() === String(expectedCurrency).toUpperCase();
}