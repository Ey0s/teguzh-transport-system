/**
 * aiRoutes.js
 *
 * Proxies all AI/ML requests through teguaz-TS so the frontend
 * only ever talks to one backend (port 5000).
 *
 * ── Role-based access ──────────────────────────────────────────────
 *   PASSENGER + above:
 *     POST /api/v1/ai/demand       — demand forecast
 *     POST /api/v1/ai/eta          — ETA prediction
 *
 *   COMPANY_ADMIN:
 *     POST /api/v1/ai/insights     — Gemini BI briefing (KPIs + scenarios + narrative)
 *
 *   COMPANY_ADMIN + SUPER_ADMIN:
 *     GET  /api/v1/ai/models/status — are ML models trained?
 *     GET  /api/v1/ai/models/metrics — training metrics
 *     GET  /api/v1/ai/health        — AI module + Gemini readiness
 */

import express from 'express';
import { authenticateToken } from '../middlewares/authMiddleware.js';
import { authorizeRoles } from '../middlewares/roleMiddleware.js';
import { aiService } from '../services/aiService.js';
import { analyticsService } from '../services/analyticsService.js';
import { AppError } from '../utils/AppError.js';
import { routeRepository } from '../repositories/routeRepository.js';

const router = express.Router();

async function assertRouteAccess(req, routeId) {
  if (req.user.role === 'COMPANY_ADMIN' && (!req.user.companyId || !(await routeRepository.isUsedByCompany(routeId, req.user.companyId)))) {
    throw new AppError('Forbidden: This route is not operated by your company.', 403);
  }
}

function isISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function structuredOperationalInsight(report) {
  const summary = report.summary || {};
  const lines = [
    `FACT: The database records ${Number(summary.trips || 0)} trips and ${Number(summary.bookings || 0)} bookings for this period.`,
    `FACT: Paid revenue is ${Number(summary.revenue || 0).toLocaleString()} ETB from ${Number(summary.seats_sold || 0)} seats; occupancy is ${summary.occupancy_pct == null ? 'not available' : `${Number(summary.occupancy_pct).toFixed(1)}%`}.`,
  ];

  const months = report.monthly_trend || [];
  if (months.length > 1) {
    const first = months[0];
    const latest = months[months.length - 1];
    const revenueChange = Number(latest.revenue || 0) - Number(first.revenue || 0);
    const bookingChange = Number(latest.bookings || 0) - Number(first.bookings || 0);
    const direction = revenueChange > 0 ? 'increased' : revenueChange < 0 ? 'decreased' : 'was unchanged';
    const bookingDirection = bookingChange > 0 ? 'more' : bookingChange < 0 ? 'fewer' : 'the same number of';
    lines.push(
      `ANALYSIS: From ${first.month} to ${latest.month}, monthly paid revenue ${direction} by ${Math.abs(revenueChange).toLocaleString()} ETB, with ${Math.abs(bookingChange)} ${bookingDirection} bookings.`,
    );
  } else {
    lines.push('ANALYSIS: There are not enough monthly data points to compare performance over time.');
  }

  if (report.by_route?.length) {
    const route = report.by_route[0];
    lines.push(`ANALYSIS: ${route.origin} to ${route.destination} is the highest-revenue listed route, with ${route.bookings} bookings and ${Number(route.revenue || 0).toLocaleString()} ETB.`);
  }

  if (Number(summary.cancelled_trips || 0) > 0) {
    lines.push(`RECOMMENDATION: Review the ${summary.cancelled_trips} cancelled trips by route and schedule before making capacity changes.`);
  } else {
    lines.push('RECOMMENDATION: Compare route-level seat sales and monthly results when setting upcoming schedules; these aggregates do not identify the causes of performance changes.');
  }

  return lines.join('\n\n');
}

// All AI routes require authentication
router.use(authenticateToken);

// ═══════════════════════════════════════════════════════════════════════
//  Health — available to any authenticated user
// ═══════════════════════════════════════════════════════════════════════

/**
 * GET /api/v1/ai/health
 * Returns AI module status — models trained? Gemini ready?
 */
router.get('/health', async (req, res, next) => {
  try {
    const result = await aiService.checkHealth();
    res.status(200).json({ status: 'success', data: result });
  } catch (err) {
    next(err);
  }
});

// ═══════════════════════════════════════════════════════════════════════
//  Predictions — available to all authenticated users (passengers + staff)
// ═══════════════════════════════════════════════════════════════════════

/**
 * POST /api/v1/ai/demand
 * Body: { trip_date, route_id, capacity?, temperature?, previous_demand?, is_holiday? }
 */
router.post('/demand', async (req, res, next) => {
  try {
    const { trip_date, route_id, capacity, temperature, previous_demand, is_holiday } = req.body;

    if (!trip_date || !route_id) {
      throw new AppError('trip_date and route_id are required.', 400);
    }
    await assertRouteAccess(req, route_id);

    const result = await aiService.predictDemand({
      trip_date,
      route_id: parseInt(route_id, 10),
      capacity,
      temperature,
      previous_demand,
      is_holiday,
    });

    res.status(200).json({ status: 'success', data: result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/ai/eta
 * Body: { departure_time, route_id, distance_km?, planned_duration_minutes?, traffic_index?, weather_index? }
 */
router.post('/eta', async (req, res, next) => {
  try {
    const {
      departure_time, route_id,
      distance_km, planned_duration_minutes,
      traffic_index, weather_index,
    } = req.body;

    if (!departure_time || !route_id) {
      throw new AppError('departure_time and route_id are required.', 400);
    }
    await assertRouteAccess(req, route_id);

    const result = await aiService.predictETA({
      departure_time,
      route_id: parseInt(route_id, 10),
      distance_km,
      planned_duration_minutes,
      traffic_index,
      weather_index,
    });

    res.status(200).json({ status: 'success', data: result });
  } catch (err) {
    next(err);
  }
});

// ═══════════════════════════════════════════════════════════════════════
//  Business Intelligence — COMPANY_ADMIN only
// ═══════════════════════════════════════════════════════════════════════

/**
 * POST /api/v1/ai/insights
 * Body: { route_id, trip_date?, departure_time?, capacity?, avg_ticket_price_etb?,
 *         previous_demand?, distance_km?, traffic_index?, weather_index?, is_holiday?,
 *         additional_context? }
 *
 * Returns: KPIs, scenario analysis, operational alerts, and Gemini's
 * business-language narrative (FACT / ANALYSIS / RECOMMENDATION format).
 */
router.post('/insights',
  authorizeRoles('COMPANY_ADMIN'),
  async (req, res, next) => {
    try {
      const {
        route_id, trip_date, departure_time,
        capacity, avg_ticket_price_etb,
        previous_demand, temperature, is_holiday,
        distance_km, planned_duration_minutes, traffic_index, weather_index,
        additional_context,
      } = req.body;

      if (!route_id) {
        throw new AppError('route_id is required.', 400);
      }
      await assertRouteAccess(req, route_id);

      const result = await aiService.generateInsight({
        route_id: parseInt(route_id, 10),
        trip_date,
        departure_time,
        capacity,
        avg_ticket_price_etb,
        previous_demand,
        temperature,
        is_holiday,
        distance_km,
        planned_duration_minutes,
        traffic_index,
        weather_index,
        additional_context,
        // Inject the requester's role into context so Gemini knows the audience
        // (e.g. "This briefing is for a COMPANY_ADMIN of route X")
        ...(req.user.role === 'COMPANY_ADMIN' && req.user.companyId
          ? { additional_context: `${additional_context || ''} Briefing requested by company admin.`.trim() }
          : {}),
      });

      res.status(200).json({ status: 'success', data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/operational-report',
  authorizeRoles('ADMIN', 'COMPANY_ADMIN', 'SUPER_ADMIN'),
  async (req, res, next) => {
    try {
      const { from, to, company_id } = req.body || {};
      if (from && !isISODate(from)) throw new AppError('from must be a valid YYYY-MM-DD date.', 400);
      if (to && !isISODate(to)) throw new AppError('to must be a valid YYYY-MM-DD date.', 400);
      if (from && to && from > to) throw new AppError('from must be on or before to.', 400);

      const period = { from: from || null, to: to || null };
      const report = await analyticsService.operationalReport(req.user, { ...period, company_id });
      let generated;
      try {
        generated = await aiService.generateOperationalReport({
          ...period,
          summary: report.summary,
          by_route: report.by_route,
          monthly_trend: report.monthly_trend,
          booking_status: report.booking_status,
        });
      } catch (error) {
        console.warn('AI operational analysis unavailable; returning database-backed structured analysis:', error.message);
        generated = {
          insight: structuredOperationalInsight(report),
          gemini_available: false,
          source: 'structured',
          ai_error: 'AI analysis service unavailable; showing structured database analysis.',
        };
      }

      res.status(200).json({
        status: 'success',
        data: { ...report, ...generated, period, generated_at: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════
//  Model Management — COMPANY_ADMIN and SUPER_ADMIN only
// ═══════════════════════════════════════════════════════════════════════

/**
 * GET /api/v1/ai/models/status
 * Returns whether demand and ETA model bundles exist on disk.
 */
router.get('/models/status',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  async (req, res, next) => {
    try {
      const result = await aiService.getModelStatus();
      res.status(200).json({ status: 'success', data: result });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/ai/models/metrics
 * Returns training metrics (MAE, RMSE, R²) for both demand and ETA models.
 */
router.get('/models/metrics',
  authorizeRoles('COMPANY_ADMIN', 'SUPER_ADMIN'),
  async (req, res, next) => {
    try {
      const result = await aiService.getModelMetrics();
      res.status(200).json({ status: 'success', data: result });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
