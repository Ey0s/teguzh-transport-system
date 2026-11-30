import { env } from '../config/env.js';
import { transaction } from '../config/db.js';
import { paymentRepository } from '../repositories/paymentRepository.js';
import { refundRepository } from '../repositories/refundRepository.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

function gatewayMessage(payload) {
  return payload?.message || payload?.data?.message || 'Refund provider did not confirm the refund.';
}

/**
 * Returns true when a Chapa verify payload looks like a *payment* response
 * rather than a *refund* response.
 *
 * Chapa reuses the /transaction/verify endpoint for both. When called with a
 * payment tx_ref the response contains fields like `checkout_url`, `first_name`,
 * `last_name`, and `payment_method` that are absent from refund responses.
 * Conversely, refund responses carry `refund_status` or `ref_id`.
 *
 * If we accidentally call verify with the wrong reference (e.g. a payment
 * tx_ref was stored in chapa_refund_ref due to a provider edge-case), the
 * payload would have data.status='success' which interpretRefundVerifyPayload
 * would wrongly map to 'REFUNDED', triggering premature completion.
 *
 * This guard detects that situation and forces the caller to treat the response
 * as UNKNOWN/PENDING so the refund is retried rather than silently closed.
 */
function isPaymentVerifyPayload(payload) {
  if (!payload?.data) return false;
  const d = payload.data;
  // Fields that appear only in payment verify responses
  const paymentOnlyFields = ['checkout_url', 'first_name', 'last_name', 'payment_method', 'payment_type'];
  const hasPaymentField = paymentOnlyFields.some((f) => f in d);
  // Fields that appear only in refund verify responses
  const refundFields = ['refund_status', 'ref_id', 'refund_id'];
  const hasRefundField = refundFields.some((f) => f in d);
  // If the payload has payment-specific fields and NO refund-specific fields,
  // it is almost certainly a payment verify response, not a refund one.
  return hasPaymentField && !hasRefundField;
}

/**
 * Interprets a Chapa verify response for a refund reference and returns a
 * normalised status string: 'REFUNDED' | 'FAILED' | 'PENDING' | null (unknown).
 *
 * Chapa's refund lifecycle (per developer.chapa.co/refund):
 *   PENDING → PROCESSING → REFUNDED | FAILED
 *
 * The top-level `status: "success"` on a verify call only means the API call
 * itself succeeded — not that the refund completed. The actual outcome lives in
 * `data.status` or `data.refund_status`.
 *
 * Callers must pre-screen the payload with isPaymentVerifyPayload() and pass
 * null when the response is identified as a payment response so that the refund
 * is not prematurely closed.
 */
function interpretRefundVerifyPayload(payload) {
  if (!payload) return null;

  // If the payload is a payment-level response, do not interpret it as a
  // refund outcome — return null (unknown) to force a retry.
  if (isPaymentVerifyPayload(payload)) {
    logger.warn('interpretRefundVerifyPayload: received a payment-level verify payload — treating as unknown to avoid false REFUNDED state', {
      data_keys: payload.data ? Object.keys(payload.data) : [],
    });
    return null;
  }

  const dataStatus       = payload?.data?.status       ? String(payload.data.status).toUpperCase()        : null;
  const dataRefundStatus = payload?.data?.refund_status ? String(payload.data.refund_status).toUpperCase() : null;

  if (['REFUNDED', 'COMPLETED'].some((s) => dataStatus === s || dataRefundStatus === s)) return 'REFUNDED';
  if (['FAILED', 'DECLINED', 'REJECTED'].some((s) => dataStatus === s || dataRefundStatus === s)) return 'FAILED';
  if (['PENDING', 'PROCESSING'].some((s) => dataStatus === s || dataRefundStatus === s)) return 'PENDING';
  // 'SUCCESS' on data.status alone (without a refund-specific status field)
  // is ambiguous — treat as pending to avoid false REFUNDED.
  return null;
}

export const refundService = {
  async createForPayment(payment, bookingId, client) {
    return refundRepository.create({
      paymentId: payment.id,
      bookingId,
      amount: payment.amount,
      currency: payment.currency,
      providerReference: payment.transaction_reference,
      providerIdempotencyKey: `refund-${payment.id}`,
    }, client);
  },

  async process(refundId) {
    const attempt = await transaction(async (client) => {
      const refund = await refundRepository.findById(refundId, client, true);
      if (!refund) return null;
      if (refund.status === 'PROCESSING' && refund.last_attempt_at && (Date.now() - new Date(refund.last_attempt_at).getTime() < 5 * 60 * 1000)) {
        return null;
      }
      if (!['PENDING', 'RETRY', 'PROCESSING'].includes(refund.status)) return null;
      if (refund.attempt_count >= 5) {
        await refundRepository.markResult(refund.id, { status: 'NEEDS_REVIEW', error: 'Maximum automatic refund attempts reached.' }, client);
        await refundRepository.createEscalation(refund.id, client);
        return null;
      }
      return refundRepository.claimAttempt(refund.id, client);
    });
    if (!attempt) return null;

    let payload;
    try {
      // Phase 1 — if we already have a chapa_refund_ref from a prior successful
      // initiation, skip the POST and go straight to status verification.
      if (attempt.chapa_refund_ref) {
        const verifyResult = await refundService.checkProviderRefundStatus(attempt.chapa_refund_ref);
        const normalisedStatus = verifyResult ? interpretRefundVerifyPayload(verifyResult) : null;

        if (normalisedStatus === 'REFUNDED') {
          await transaction(async (client) => {
            await refundRepository.markResult(attempt.id, { status: 'REFUNDED' }, client);
            await paymentRepository.updateStatus(attempt.payment_id, { payment_status: 'REFUNDED' }, client);
            await paymentRepository.addAudit({ payment_id: attempt.payment_id, event_type: 'REFUNDED', provider_reference: attempt.chapa_refund_ref, payload: verifyResult }, client);
          });
          return { status: 'REFUNDED', refund_id: attempt.id };
        }

        if (normalisedStatus === 'FAILED') {
          await transaction(async (client) => {
            await refundRepository.markResult(attempt.id, { status: 'NEEDS_REVIEW', error: 'Provider refund status: FAILED' }, client);
            await paymentRepository.addAudit({ payment_id: attempt.payment_id, event_type: 'REFUND_TERMINAL_FAILURE', provider_reference: attempt.chapa_refund_ref, payload: verifyResult }, client);
            await refundRepository.createEscalation(attempt.id, client);
          });
          return { status: 'NEEDS_REVIEW', refund_id: attempt.id, rejected: true };
        }

        // Still PENDING/PROCESSING or unknown — schedule another check
        const nextReconcileAt = new Date(Date.now() + 5 * 60 * 1000);
        await transaction(async (client) => {
          await refundRepository.markResult(attempt.id, { status: 'PENDING', retryAt: nextReconcileAt }, client);
          await paymentRepository.addAudit({ payment_id: attempt.payment_id, event_type: 'REFUND_STATUS_PENDING', provider_reference: attempt.chapa_refund_ref, payload: verifyResult ?? {} }, client);
        });
        return { status: 'PENDING', refund_id: attempt.id, acknowledged: true };
      }

      // Phase 2 — no chapa_refund_ref yet, so POST to initiate the refund.
      const response = await fetch(`${env.chapa.baseUrl}${env.chapa.refundPath}/${encodeURIComponent(attempt.provider_reference)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.chapa.secretKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': attempt.provider_idempotency_key,
        },
        body: JSON.stringify({ amount: String(attempt.amount), currency: attempt.currency }),
        signal: AbortSignal.timeout(env.chapa.timeoutMs || 10000),
      });
      payload = await response.json().catch(() => ({}));
      if (!response.ok || String(payload.status || '').toLowerCase() !== 'success') throw new AppError(gatewayMessage(payload), 502);

      // Chapa returns a `ref_id` that is the canonical reference for this refund.
      // We must store it so subsequent verify calls target the refund, not the payment.
      const chapaRefundRef = String(payload.data?.ref_id || payload.data?.refund_id || payload.data?.tx_ref || '').trim() || null;
      if (chapaRefundRef) {
        await refundRepository.saveChapaRefundRef(attempt.id, chapaRefundRef);
        logger.info('Refund initiated with Chapa', { refund_id: attempt.id, chapa_refund_ref: chapaRefundRef });
      } else {
        logger.warn('Chapa refund initiation succeeded but returned no ref_id', { refund_id: attempt.id, payload });
      }

      const providerReference = String(payload.data?.tx_ref || payload.data?.transaction_reference || '');
      const providerAmount = payload.data?.amount == null ? null : Number(payload.data.amount);
      const providerCurrency = payload.data?.currency == null ? null : String(payload.data.currency).toUpperCase();

      const responseMismatch = (providerReference && providerReference !== attempt.provider_reference)
        || (providerAmount != null && (!Number.isFinite(providerAmount) || providerAmount !== Number(attempt.amount)))
        || (providerCurrency && providerCurrency !== String(attempt.currency).toUpperCase());
      if (responseMismatch) {
        await transaction(async (client) => {
          await refundRepository.markResult(attempt.id, { status: 'NEEDS_REVIEW', error: 'Provider refund response did not match the requested transaction.' }, client);
          await paymentRepository.addAudit({ payment_id: attempt.payment_id, event_type: 'REFUND_RESPONSE_MISMATCH', provider_reference: attempt.provider_reference, payload }, client);
          await refundRepository.createEscalation(attempt.id, client);
        });
        return { status: 'NEEDS_REVIEW', refund_id: attempt.id, rejected: true };
      }

      // Interpret the initiation response — some gateways confirm immediately
      const effectiveRef = chapaRefundRef || attempt.provider_reference;
      const normalisedStatus = interpretRefundVerifyPayload(payload);

      if (normalisedStatus === 'REFUNDED') {
        await transaction(async (client) => {
          await refundRepository.markResult(attempt.id, { status: 'REFUNDED' }, client);
          await paymentRepository.updateStatus(attempt.payment_id, { payment_status: 'REFUNDED' }, client);
          await paymentRepository.addAudit({ payment_id: attempt.payment_id, event_type: 'REFUNDED', provider_reference: effectiveRef, payload }, client);
        });
        return { status: 'REFUNDED', refund_id: attempt.id };
      }

      if (normalisedStatus === 'FAILED') {
        await transaction(async (client) => {
          await refundRepository.markResult(attempt.id, { status: 'NEEDS_REVIEW', error: 'Provider rejected refund at initiation.' }, client);
          await paymentRepository.addAudit({ payment_id: attempt.payment_id, event_type: 'REFUND_TERMINAL_FAILURE', provider_reference: effectiveRef, payload }, client);
          await refundRepository.createEscalation(attempt.id, client);
        });
        return { status: 'NEEDS_REVIEW', refund_id: attempt.id, rejected: true };
      }

      // Refund accepted/pending — schedule a status check
      const nextReconcileAt = new Date(Date.now() + 5 * 60 * 1000);
      await transaction(async (client) => {
        await refundRepository.markResult(attempt.id, { status: 'PENDING', retryAt: nextReconcileAt }, client);
        await paymentRepository.addAudit({ payment_id: attempt.payment_id, event_type: 'REFUND_ACKNOWLEDGED', provider_reference: effectiveRef, payload }, client);
      });
      return { status: 'PENDING', refund_id: attempt.id, acknowledged: true };

    } catch (error) {
      const terminal = attempt.attempt_count >= 5;
      await transaction(async (client) => {
        await refundRepository.markResult(attempt.id, {
          status: terminal ? 'NEEDS_REVIEW' : 'RETRY',
          error: error.message,
          retryAt: new Date(Date.now() + Math.min(60 * 60 * 1000, 2 ** attempt.attempt_count * 60 * 1000)),
        }, client);
        await paymentRepository.addAudit({
          payment_id: attempt.payment_id,
          event_type: terminal ? 'REFUND_NEEDS_REVIEW' : 'REFUND_RETRY',
          provider_reference: attempt.chapa_refund_ref || attempt.provider_reference,
          payload: { message: error.message, response: payload },
        }, client);
        if (terminal) await refundRepository.createEscalation(attempt.id, client);
      });
      return { status: terminal ? 'NEEDS_REVIEW' : 'RETRY', refund_id: attempt.id };
    }
  },

  /**
   * Looks up the current status of a refund using Chapa's verify endpoint.
   * `refundReference` should be the `ref_id` returned by Chapa when the refund
   * was initiated — NOT the original payment tx_ref.
   *
   * Returns null on network error or when no refundReference is supplied.
   * Callers must always pass the result through interpretRefundVerifyPayload()
   * to get a normalised status — that function handles the payment-vs-refund
   * payload discrimination internally.
   */
  async checkProviderRefundStatus(refundReference) {
    if (!env.chapa.secretKey || !refundReference) return null;
    try {
      const response = await fetch(
        `${env.chapa.baseUrl}${env.chapa.verifyPath}/${encodeURIComponent(refundReference)}`,
        {
          headers: { Authorization: `Bearer ${env.chapa.secretKey}` },
          signal: AbortSignal.timeout(env.chapa.timeoutMs || 10000),
        },
      );
      const payload = await response.json().catch(() => ({}));

      // Warn if the endpoint returned what looks like a payment response.
      // This can happen when chapa_refund_ref was stored as the payment tx_ref
      // (e.g. Chapa returned tx_ref instead of ref_id at initiation time).
      if (isPaymentVerifyPayload(payload)) {
        logger.warn('checkProviderRefundStatus: verify endpoint returned a payment-level payload for refund reference — possible ref_id/tx_ref confusion', {
          refundReference,
          data_keys: payload.data ? Object.keys(payload.data) : [],
        });
      }

      return payload;
    } catch (error) {
      logger.warn('checkProviderRefundStatus: verify request failed', { refundReference, error: error.message });
      return null;
    }
  },
};
