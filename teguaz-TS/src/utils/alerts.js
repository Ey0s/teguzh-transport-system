/**
 * alerts.js — centralised alert dispatcher.
 *
 * By default every alert is emitted as a structured JSON error log (level=error,
 * alert=true) which most log aggregators (Datadog, CloudWatch, Loki, etc.) can
 * route to PagerDuty / Slack via a log-based alert rule.
 *
 * For tighter integrations, call setAlertChannel() at startup to replace the
 * default channel with your own async function:
 *
 *   import { setAlertChannel } from './utils/alerts.js';
 *   setAlertChannel(async (event, context) => {
 *     await pagerduty.trigger({ summary: event, details: context });
 *   });
 *
 * raiseAlert() is intentionally sync-compatible and never throws — a broken
 * alert path must not crash the worker loop.
 */

import { logger } from './logger.js';

let _channel = null;

/**
 * Replace the default log-only channel with a custom async function.
 * The function receives (eventName: string, context: object) and may throw;
 * any error it throws is caught and logged silently.
 *
 * @param {(event: string, context: object) => Promise<void>} fn
 */
export function setAlertChannel(fn) {
  if (typeof fn !== 'function') throw new TypeError('setAlertChannel: argument must be a function');
  _channel = fn;
}

/**
 * Emit an operational alert.
 *
 * @param {string} event   — short upper_snake_case identifier, e.g. 'STALE_PAYMENTS'
 * @param {object} context — structured key/value details attached to the alert
 */
export function raiseAlert(event, context = {}) {
  // Always emit to the application log — observable without any external setup.
  try {
    logger.error(`WORKER_ALERT: ${event}`, { alert: true, event, ...context });
  } catch (_) {
    // If even logging fails, there is nothing safe to do — stay silent.
  }

  // If a custom channel is registered, fire it asynchronously.
  if (_channel) {
    Promise.resolve()
      .then(() => _channel(event, context))
      .catch((channelErr) => {
        // Log the channel failure but never let it propagate.
        try {
          logger.warn('Alert channel failed to deliver', { event, error: channelErr?.message });
        } catch (_) { /* silent */ }
      });
  }
}
