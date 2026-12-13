import test from 'node:test';
import assert from 'node:assert/strict';
import { schemas } from '../src/validators/index.js';

const validBooking = {
  trip_id: '550e8400-e29b-41d4-a716-446655440000',
  seat_numbers: [1],
};

test('booking validation trims a supplied boarding city', () => {
  const result = schemas.booking.create.safeParse({
    ...validBooking,
    boarding_city: '  Debre Berhan  ',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.boarding_city, 'Debre Berhan');
});

test('booking validation preserves compatibility when boarding city is omitted', () => {
  const result = schemas.booking.create.safeParse(validBooking);

  assert.equal(result.success, true);
  assert.equal(result.data.boarding_city, undefined);
});

test('booking validation treats a blank boarding city as omitted', () => {
  const result = schemas.booking.create.safeParse({
    ...validBooking,
    boarding_city: '  ',
  });

  assert.equal(result.success, true);
  assert.equal(result.data.boarding_city, undefined);
});
