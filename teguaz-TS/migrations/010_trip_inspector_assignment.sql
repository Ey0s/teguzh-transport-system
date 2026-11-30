ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS inspector_id UUID REFERENCES users(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_trips_inspector ON trips(inspector_id);
