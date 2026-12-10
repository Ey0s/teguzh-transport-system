/**
 * Normalization utilities ensuring seamless compatibility between
 * the PostgreSQL backend (teguaz-TS) and the passenger UI components.
 */

export function normalizeTrip(trip) {
  if (!trip) return null;

  const normalizeDate = (value) => {
    if (!value) return '';
    if (typeof value === 'string') {
      const dateOnly = value.match(/^(\d{4}-\d{2}-\d{2})/);
      if (dateOnly) return dateOnly[1];
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  };

  const origin = trip.origin || trip.schedule?.route?.origin || '';
  const destination = trip.destination || trip.schedule?.route?.destination || '';
  const departure_time = trip.departure_time || trip.schedule?.departure_time || '';
  const arrival_time = trip.arrival_time || trip.schedule?.arrival_time || '';
  const price = parseFloat(trip.price || trip.schedule?.price || 0);
  const departure_date = normalizeDate(trip.trip_date || trip.departure_date);
  const estimated_duration = parseInt(trip.estimated_duration || trip.schedule?.estimated_duration || 300, 10);
  const distance = trip.distance || trip.schedule?.route?.distance || '';
  const plate_number = trip.plate_number || trip.bus?.plate_number || '';
  const bus_type = trip.bus_type || trip.bus?.bus_type || '';
  const capacity = parseInt(trip.capacity || trip.bus?.capacity || 49, 10);
  const company_name = trip.company_name || trip.bus?.company?.company_name || '';
  const company_logo = trip.company_logo || trip.bus?.company?.logo || null;
  const occupied_seats = Array.isArray(trip.occupied_seats) ? trip.occupied_seats : [];
  const available_seats = trip.available_seats !== undefined
    ? parseInt(trip.available_seats, 10)
    : Math.max(0, capacity - occupied_seats.length);
  const trip_status = trip.trip_status || 'SCHEDULED';

  return {
    ...trip,
    id: trip.id,
    origin,
    destination,
    departure_time,
    arrival_time,
    price,
    departure_date,
    estimated_duration,
    distance,
    plate_number,
    bus_type,
    capacity,
    company_name,
    company_logo,
    available_seats,
    occupied_seats,
    trip_status,
  };
}

export function normalizeSeatMap(data) {
  if (!data) return null;
  const raw = data.seat_map || data.seatMap || data;

  const capacity = raw.capacity || 49;
  const layout = raw.layout || '2-2';
  const rows = raw.rows || Math.ceil(capacity / 4);

  const rawSeats = Array.isArray(raw.seats) ? raw.seats : [];
  const seats = rawSeats.map((s, idx) => ({
    number: s.seat_number !== undefined ? s.seat_number : (s.number !== undefined ? s.number : idx + 1),
    status: (s.status || 'AVAILABLE').toUpperCase(),
  }));

  return {
    capacity,
    layout,
    rows,
    seats,
  };
}

export function normalizeBooking(booking) {
  if (!booking) return null;

  const id = booking.id;
  const reference = booking.booking_reference || booking.reference || `TG-${id.slice(0, 8).toUpperCase()}`;
  const seat_number = booking.seat_numbers?.length
    ? booking.seat_numbers.join(', ')
    : (booking.seat_number !== undefined ? String(booking.seat_number) : '1');
  const total_price = parseFloat(booking.total_price || 0);
  const raw_booking_status = booking.booking_status || 'PENDING';
  const booking_date = booking.booking_date || booking.created_at || '';

  const origin = booking.origin || booking.trip?.schedule?.route?.origin || '';
  const destination = booking.destination || booking.trip?.schedule?.route?.destination || '';
  const boarding_city = booking.boarding_city || origin;
  const departure_time = booking.departure_time || booking.trip?.schedule?.departure_time || '';
  const arrival_time = booking.arrival_time || booking.trip?.schedule?.arrival_time || '';
  const departureDateValue = booking.trip_date || booking.trip?.departure_date || booking.departure_date;
  const departure_date = typeof departureDateValue === 'string'
    ? departureDateValue.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || ''
    : '';
  const trip_status = booking.trip_status || booking.trip?.trip_status || 'SCHEDULED';
  const company_name = booking.company_name || booking.trip?.bus?.company?.company_name || '';
  const plate_number = booking.plate_number || booking.trip?.bus?.plate_number || '';

  const ticket = booking.ticket || (booking.ticket_number ? {
    ticket_number: booking.ticket_number,
    status: booking.ticket_status || 'ACTIVE',
    qr_code: booking.qr_code || '',
  } : null);

  const payment = {
    payment_method: booking.payment?.payment_method || booking.payment_method || 'CHAPA',
    payment_status: booking.payment?.payment_status || booking.payment_status || (raw_booking_status === 'CONFIRMED' ? 'COMPLETED' : 'PENDING'),
    transaction_reference: booking.payment?.transaction_reference || booking.transaction_reference || null,
    paid_at: booking.payment?.paid_at || booking.paid_at || null,
    amount: booking.payment?.amount ?? total_price,
    ...(booking.payment || {}),
  };
  const payment_status = String(payment.payment_status || '').toUpperCase();
  const booking_status = payment_status === 'COMPLETED' && raw_booking_status === 'PENDING'
    ? 'CONFIRMED'
    : raw_booking_status;

  return {
    ...booking,
    id,
    reference,
    seat_number,
    total_price,
    booking_status,
    booking_date,
    origin,
    destination,
    boarding_city,
    departure_time,
    arrival_time,
    departure_date,
    trip_status,
    company_name,
    plate_number,
    ticket,
    payment,
  };
}

export function normalizeTicket(ticket) {
  if (!ticket) return null;

  const id = ticket.id;
  const ticket_number = ticket.ticket_number || `TG-2026-${id.slice(0, 8).toUpperCase()}`;
  const qr_code = ticket.qr_code || '';
  const status = ticket.status || 'ACTIVE';
  const issued_at = ticket.issued_at || ticket.created_at || new Date().toISOString();
  const rawSeatNumbers = ticket.seat_numbers ?? ticket.booking?.seat_numbers ?? [];
  const seatNumbers = Array.isArray(rawSeatNumbers)
    ? rawSeatNumbers
    : (typeof rawSeatNumbers === 'string'
      ? rawSeatNumbers.replace(/[{}]/g, '').split(',').map((seat) => seat.trim()).filter(Boolean)
      : []);
  const seat_number = seatNumbers.length
    ? seatNumbers.join(', ')
    : (ticket.seat_number || ticket.booking?.seat_number || 1);
  const total_price = parseFloat(ticket.total_price || ticket.booking?.total_price || 0);

  const origin = ticket.origin || ticket.booking?.trip?.schedule?.route?.origin || '';
  const destination = ticket.destination || ticket.booking?.trip?.schedule?.route?.destination || '';
  const boarding_city = ticket.boarding_city || ticket.booking?.boarding_city || origin;
  const departure_time = ticket.departure_time || ticket.booking?.trip?.schedule?.departure_time || '';
  const arrival_time = ticket.arrival_time || ticket.booking?.trip?.schedule?.arrival_time || '';
  const departureDateValue = ticket.trip_date || ticket.booking?.trip?.departure_date || ticket.departure_date;
  const departure_date = typeof departureDateValue === 'string'
    ? departureDateValue.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || ''
    : '';
  const company_name = ticket.company_name || ticket.booking?.trip?.bus?.company?.company_name || '';
  const plate_number = ticket.plate_number || ticket.booking?.trip?.bus?.plate_number || '';

  return {
    ...ticket,
    id,
    ticket_number,
    qr_code,
    status,
    issued_at,
    seat_number,
    total_price,
    origin,
    destination,
    boarding_city,
    departure_time,
    arrival_time,
    departure_date,
    company_name,
    plate_number,
  };
}
