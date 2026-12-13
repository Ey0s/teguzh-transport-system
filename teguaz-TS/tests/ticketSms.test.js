import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTicketSms } from '../src/utils/ticketSms.js';

test('ticket confirmation SMS includes booking, trip, seat, boarding, and fare details', () => {
  const message = formatTicketSms({
    ticket_number: 'TKT-2048',
    booking_reference: 'TG-BOOKING-1',
    origin: 'Addis Ababa',
    destination: 'Desssie',
    trip_date: '2026-12-14',
    departure_time: '18:00:00',
    seat_numbers: [7, 8],
    boarding_city: 'Debre Berhan',
    total_price: '4000',
  });

  assert.match(message, /TKT-2048/);
  assert.match(message, /TG-BOOKING-1/);
  assert.match(message, /Addis Ababa to Desssie, 14 Dec 2026 18:00/);
  assert.match(message, /Seats 7, 8; board Debre Berhan/);
  assert.match(message, /ETB 4000\.00/);
});

test('ticket confirmation SMS falls back to the route origin when no boarding city is stored', () => {
  const message = formatTicketSms({
    ticket_number: 'TKT-2049',
    booking_reference: 'TG-BOOKING-2',
    origin: 'Addis Ababa',
    destination: 'Hawassa',
    trip_date: '2026-12-15',
    departure_time: '07:30:00',
    seat_number: 4,
  });

  assert.match(message, /Seats 4; board Addis Ababa/);
});
