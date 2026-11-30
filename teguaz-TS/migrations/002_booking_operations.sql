ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_reference VARCHAR(40);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);
UPDATE bookings SET booking_reference = 'TG-' || UPPER(REPLACE(id::text, '-', '')) WHERE booking_reference IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_reference ON bookings(booking_reference);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_passenger_idempotency_migration ON bookings(passenger_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS payment_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL,
  provider_reference VARCHAR(150),
  provider_status VARCHAR(40),
  amount DECIMAL(10,2),
  currency VARCHAR(10),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (payment_id, event_type, provider_reference)
);