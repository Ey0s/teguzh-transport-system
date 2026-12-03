ALTER TABLE support_requests
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;

ALTER TABLE support_requests
  ADD COLUMN IF NOT EXISTS refund_id UUID REFERENCES refunds(id) ON DELETE SET NULL;

WITH matched_cases AS (
  SELECT s.id AS support_id,
         r.id AS refund_id,
         r.booking_id,
         ROW_NUMBER() OVER (PARTITION BY r.id ORDER BY s.created_at, s.id) AS refund_case_number
  FROM support_requests s
  INNER JOIN refunds r ON s.description LIKE '%' || r.id::text || '%'
  WHERE s.subject = 'Refund requires review'
),
backfilled AS (
  UPDATE support_requests s
  SET booking_id = matched_cases.booking_id,
      refund_id = CASE WHEN matched_cases.refund_case_number = 1 THEN matched_cases.refund_id ELSE NULL END
  FROM matched_cases
  WHERE s.id = matched_cases.support_id
  RETURNING s.id
)
SELECT COUNT(*) FROM backfilled;

CREATE INDEX IF NOT EXISTS idx_support_requests_booking ON support_requests(booking_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_support_requests_refund
  ON support_requests(refund_id)
  WHERE refund_id IS NOT NULL;
