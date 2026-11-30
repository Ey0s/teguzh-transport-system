import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsRepository } from '../src/repositories/analyticsRepository.js';
import { analyticsService } from '../src/services/analyticsService.js';

test('operational reports return scoped database aggregates and chronological trends', async () => {
  const queries = [];
  const client = {
    async query(sql, values) {
      queries.push({ sql, values });
      if (sql.includes('capacity_totals')) {
        return { rows: [{
          trips: 2,
          bookings: 3,
          seats_sold: 4,
          total_capacity: 20,
          occupancy_pct: 20,
          revenue: '500',
          completed_trips: 2,
          cancelled_trips: 0,
        }] };
      }
      if (sql.includes('SELECT r.origin')) {
        return { rows: [{ origin: 'Addis', destination: 'Bahir Dar', bookings: 3, revenue: '500' }] };
      }
      if (sql.includes('to_char(month_start')) {
        return { rows: [
          { month: '2026-04', trips: 1, bookings: 2, revenue: '300' },
          { month: '2026-03', trips: 1, bookings: 1, revenue: '200' },
        ] };
      }
      if (sql.includes('bk.booking_status AS status')) {
        return { rows: [{ status: 'CONFIRMED', count: 3 }] };
      }
      throw new Error('Unexpected analytics query.');
    },
  };

  const report = await analyticsRepository.operationalReport({
    companyId: 'company-7',
    from: '2026-03-01',
    to: '2026-04-30',
  }, client);

  assert.equal(report.summary.trips, 2);
  assert.deepEqual(report.monthly_trend.map((month) => month.month), ['2026-03', '2026-04']);
  assert.deepEqual(report.booking_status, [{ status: 'CONFIRMED', count: 3 }]);
  assert.equal(report.by_route[0].revenue, '500');
  assert.equal(queries.length, 4);
  for (const query of queries) {
    assert.deepEqual(query.values, ['company-7', '2026-03-01', '2026-04-30']);
    assert.match(query.sql, /b\.company_id = \$1/);
  }
});

test('company admins cannot override their operational report company scope', async () => {
  const original = analyticsRepository.operationalReport;
  let capturedScope;
  analyticsRepository.operationalReport = async (scope) => {
    capturedScope = scope;
    return { summary: {}, by_route: [], monthly_trend: [], booking_status: [] };
  };

  try {
    await analyticsService.operationalReport(
      { role: 'COMPANY_ADMIN', companyId: 'company-owned' },
      { company_id: 'company-other', from: '2026-03-01', to: '2026-04-30' },
    );
  } finally {
    analyticsRepository.operationalReport = original;
  }

  assert.deepEqual(capturedScope, {
    companyId: 'company-owned',
    from: '2026-03-01',
    to: '2026-04-30',
  });
});
