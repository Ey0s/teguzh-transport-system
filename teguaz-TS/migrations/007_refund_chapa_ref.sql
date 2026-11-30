-- Stores the refund-specific reference returned by Chapa upon refund initiation.
-- Chapa's POST /v1/refund/<tx_ref> returns a `ref_id` that is the canonical
-- identifier for the refund itself. This must be used with the verify endpoint
-- to check refund status — NOT the original payment tx_ref.
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS chapa_refund_ref VARCHAR(150);
CREATE INDEX IF NOT EXISTS idx_refunds_chapa_ref ON refunds(chapa_refund_ref) WHERE chapa_refund_ref IS NOT NULL;
