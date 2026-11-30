import { analyticsRepository } from '../repositories/analyticsRepository.js';
import { AppError } from '../utils/AppError.js';

function scopeFor(requesterUser, query) {
  if (requesterUser.role === 'COMPANY_ADMIN') {
    if (!requesterUser.companyId) throw new AppError('Forbidden: Your account is not linked to a company.', 403);
    return { companyId: requesterUser.companyId, from: query.from, to: query.to };
  }
  return { companyId: query.company_id || null, from: query.from, to: query.to };
}

let platformConfig = {
  commission_rate: 0.08,
  convenience_fee_etb: 15,
  cancellation_refund_window_hours: 2,
  maintenance_alert_km: 5000,
  emergency_restriction: false,
  providers: {
    chapa: { name: 'Chapa Payment Gateway', status: 'ACTIVE', mode: 'TEST' },
    telebirr: { name: 'Telebirr SuperApp', status: 'ACTIVE', mode: 'READY' },
    cbe_birr: { name: 'CBE Birr', status: 'ACTIVE', mode: 'INTEGRATED' },
    sms_gateway: { name: 'Android SMS Gateway', status: 'ONLINE', mode: 'DIRECT' },
  },
};

export const analyticsService = {
  async summary(requesterUser, query) {
    return analyticsRepository.summary(scopeFor(requesterUser, query));
  },

  async operationalReport(requesterUser, query) {
    const report = await analyticsRepository.operationalReport(scopeFor(requesterUser, query));
    return { ...report, by_route: report.by_route.slice(0, 12) };
  },

  async auditLogs({ limit, offset, action }) {
    return analyticsRepository.auditLogs({ limit, offset, action });
  },

  async financeSummary() {
    return analyticsRepository.financeSummary(platformConfig.commission_rate);
  },

  async companiesComparison() {
    return analyticsRepository.companiesComparison();
  },

  getPlatformConfig() {
    return platformConfig;
  },

  updatePlatformConfig(updates) {
    platformConfig = {
      ...platformConfig,
      ...updates,
      providers: {
        ...platformConfig.providers,
        ...(updates.providers || {}),
      },
    };
    return platformConfig;
  },
};