-- Adds a dedicated lease timestamp for the payment reconciliation worker.
--
-- Previously, claimForReconciliation() reused last_initialization_at as its
-- claim timestamp, which conflated two distinct concerns:
--   - last_initialization_at: when bookingService last attempted a Chapa init call
--   - reconciliation ownership: which worker replica currently holds this record
--
-- Using the same column meant the reconciler would silently reset the init clock,
-- making it impossible to distinguish a stale init from an active worker claim.
-- Two replicas racing could also both pass the staleness filter before committing.
--
-- reconciliation_claimed_at is owned exclusively by the reconciliation worker and
-- is never touched by the payment initialization path.
ALTER TABLE payments ADD COLUMN IF NOT EXISTS reconciliation_claimed_at TIMESTAMP WITH TIME ZONE;
CREATE INDEX IF NOT EXISTS idx_payments_reconciliation_claimed
  ON payments(reconciliation_claimed_at)
  WHERE reconciliation_claimed_at IS NOT NULL;
