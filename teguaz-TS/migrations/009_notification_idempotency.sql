-- Adds idempotency and delivery-status tracking to the notifications table.
--
-- idempotency_key
--   A caller-supplied key that makes a notification de-duplicatable.
--   INSERT ... ON CONFLICT (idempotency_key) DO NOTHING prevents two rows from
--   being created for the same logical event (e.g. a Chapa webhook firing twice
--   for the same booking confirmation).
--   NULL is allowed — rows without a key behave as before.
--
-- delivery_status
--   Tracks whether the notification was successfully delivered downstream
--   (e.g. push, SMS). Values: 'DELIVERED' (default), 'FAILED'.
--   notificationRepository.findRetryable() queries on this column, and
--   notificationService.retryFailed() drives the retry loop.

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS idempotency_key  VARCHAR(150),
  ADD COLUMN IF NOT EXISTS delivery_status  VARCHAR(20) NOT NULL DEFAULT 'DELIVERED';

-- Partial unique index: only enforce uniqueness when a key is present.
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_idempotency_key
  ON notifications (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Index for the retry query (delivery_status = 'FAILED', oldest-first).
CREATE INDEX IF NOT EXISTS idx_notifications_retry
  ON notifications (delivery_status, created_at)
  WHERE delivery_status = 'FAILED';
