import { analyticsService } from '../services/analyticsService.js';

function csvValue(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const analyticsController = {
  async csv(req, res, next) {
    try {
      const report = await analyticsService.summary(req.user, req.query);
      const { summary: s, by_route } = report;

      // Build a simple CSV: summary block + per-route breakdown
      const lines = [
        'Section,Metric,Value',
        `Summary,Trips,${s.trips ?? 0}`,
        `Summary,Bookings,${s.bookings ?? 0}`,
        `Summary,Seats Sold,${s.seats_sold ?? 0}`,
        `Summary,Total Capacity,${s.total_capacity ?? 0}`,
        `Summary,Occupancy %,${s.occupancy_pct ?? 0}`,
        `Summary,Revenue (ETB),${s.revenue ?? 0}`,
        `Summary,Completed Trips,${s.completed_trips ?? 0}`,
        `Summary,Cancelled Trips,${s.cancelled_trips ?? 0}`,
        '',
        'By Route,Origin,Destination,Bookings,Revenue (ETB)',
        ...by_route.map((r) =>
          `By Route,${csvValue(r.origin)},${csvValue(r.destination)},${r.bookings ?? 0},${r.revenue ?? 0}`
        ),
      ];

      const csv = lines.join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="analytics.csv"');
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  },

  async summary(req, res, next) {
    try {
      const report = await analyticsService.summary(req.user, req.query);
      res.status(200).json({ status: 'success', data: report });
    } catch (error) {
      next(error);
    }
  },

  async operationalReport(req, res, next) {
    try {
      const report = await analyticsService.operationalReport(req.user, req.query);
      res.status(200).json({ status: 'success', data: report });
    } catch (error) {
      next(error);
    }
  },

  async auditLogs(req, res, next) {
    try {
      const { page = 1, limit = 50, action } = req.query;
      const offset = (Math.max(1, parseInt(page, 10)) - 1) * Math.min(parseInt(limit, 10), 100);
      const data = await analyticsService.auditLogs({
        limit: parseInt(limit, 10),
        offset,
        action,
      });
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  },

  async finance(req, res, next) {
    try {
      const data = await analyticsService.financeSummary();
      res.status(200).json({ status: 'success', data });
    } catch (error) {
      next(error);
    }
  },

  async companiesComparison(req, res, next) {
    try {
      const data = await analyticsService.companiesComparison();
      res.status(200).json({ status: 'success', data: { companies: data } });
    } catch (error) {
      next(error);
    }
  },

  async getPlatformConfig(req, res, next) {
    try {
      const config = analyticsService.getPlatformConfig();
      res.status(200).json({ status: 'success', data: { config } });
    } catch (error) {
      next(error);
    }
  },

  async updatePlatformConfig(req, res, next) {
    try {
      const updated = analyticsService.updatePlatformConfig(req.body);
      try {
        const pool = (await import('../config/db.js')).default;
        await pool.query(
          `INSERT INTO admin_audit_log (actor_user_id, action, metadata) VALUES ($1, 'PLATFORM_CONFIG_UPDATED', $2::jsonb)`,
          [req.user.id, JSON.stringify(req.body)]
        );
      } catch {}
      res.status(200).json({ status: 'success', message: 'Platform configuration updated.', data: { config: updated } });
    } catch (error) {
      next(error);
    }
  },
};