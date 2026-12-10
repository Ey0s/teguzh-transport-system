ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS boarding_city VARCHAR(150);

UPDATE bookings b
SET boarding_city = r.origin
FROM trips t
INNER JOIN schedules s ON s.id = t.schedule_id
INNER JOIN routes r ON r.id = s.route_id
WHERE b.trip_id = t.id
  AND b.boarding_city IS NULL;
