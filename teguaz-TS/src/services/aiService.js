/**
 * aiService.js
 *
 * Thin HTTP client that proxies AI requests to the teguaz-ai-module.
 * All calls are server-to-server so the frontend only talks to port 5000.
 *
 * Endpoints consumed on the AI module:
 *   POST /api/v1/forecast/demand  — passenger demand prediction
 *   POST /api/v1/forecast/eta     — trip ETA prediction
 *   POST /api/v1/insights         — Gemini-powered business intelligence briefing
 *   GET  /api/v1/models/status    — check if ML models are trained
 *   GET  /api/v1/models/metrics   — training metrics for demand & ETA models
 *   GET  /api/v1/health            — AI module + Gemini readiness
 */

import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const DEFAULT_TIMEOUT_MS = 10_000;
const INSIGHT_TIMEOUT_MS  = 65_000;   // Gemini call can take a few seconds

/**
 * Generic wrapper with timeout and uniform error mapping.
 * AI_BASE is read lazily from env so tests and startup can override it.
 */
async function callAI(path, { method = 'GET', body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const baseUrl = new URL(env.aiModuleUrl);
    if (baseUrl.hostname === 'localhost') baseUrl.hostname = '127.0.0.1';
    const url = `${baseUrl.toString().replace(/\/$/, '')}${path}`;
    const headers = { 'Content-Type': 'application/json' };
    if (env.aiModuleApiKey) headers['X-API-Key'] = env.aiModuleApiKey;
    const options = {
      method,
      headers,
      signal: controller.signal,
    };
    if (body) options.body = JSON.stringify(body);

    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new AppError(
        data?.detail || data?.message || `AI module returned HTTP ${response.status}`,
        response.status >= 500 ? 502 : response.status,
      );
    }

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AppError(`AI module request timed out after ${timeoutMs / 1000}s.`, 504);
    }
    if (err instanceof AppError) throw err;
    const networkCause = err.cause;
    const networkDetails = networkCause?.code
      ? `${networkCause.code}: ${networkCause.message}`
      : err.message;
    throw new AppError(`AI module unreachable: ${networkDetails}`, 502);
  } finally {
    clearTimeout(timer);
  }
}

export const aiService = {
  // ── Health ──────────────────────────────────────────────────────────────────

  /**
   * Check AI module health — models trained? Gemini ready?
   * @returns {Promise<{status, models_ready, gemini_ready, inference, insights}>}
   */
  checkHealth() {
    return callAI('/health');
  },

  // ── Predictions ─────────────────────────────────────────────────────────────

  /**
   * Predict passenger demand for a route on a given date.
   */
  predictDemand(params) {
    return callAI('/api/v1/forecast/demand', { method: 'POST', body: params });
  },

  /**
   * Predict ETA (remaining minutes + delay) for an active trip.
   */
  predictETA(params) {
    return callAI('/api/v1/forecast/eta', { method: 'POST', body: params });
  },

  // ── Business Intelligence (Gemini) ──────────────────────────────────────────

  /**
   * Generate a full business intelligence insight for a route.
   * Runs demand + ETA models, computes KPIs/scenarios, calls Gemini for narrative.
   *
   * @param {Object} params — same fields as demand + ETA + optional context
   * @returns {Promise<Object>} InsightResponse with KPIs, scenarios, flags, narrative
   */
  generateInsight(params) {
    return callAI('/api/v1/insights', {
      method: 'POST',
      body: params,
      timeoutMs: INSIGHT_TIMEOUT_MS,
    });
  },

  generateOperationalReport(params) {
    return callAI('/api/v1/operational-report', {
      method: 'POST',
      body: params,
      timeoutMs: INSIGHT_TIMEOUT_MS,
    });
  },

  // ── Model Management ────────────────────────────────────────────────────────

  /**
   * Check whether ML models are trained and ready.
   * @returns {Promise<{status, models_ready, files}>}
   */
  getModelStatus() {
    return callAI('/api/v1/models/status');
  },

  /**
   * Retrieve training metrics for demand and ETA models.
   * @returns {Promise<{status, metrics}>}
   */
  getModelMetrics() {
    return callAI('/api/v1/models/metrics');
  },
};
