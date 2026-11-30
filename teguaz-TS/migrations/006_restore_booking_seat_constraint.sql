CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_seats_trip_seat
  ON booking_seats (trip_id, seat_number);