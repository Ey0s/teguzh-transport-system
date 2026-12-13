const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatTripDate(value) {
  const dateValue = value instanceof Date ? value.toISOString().slice(0, 10) : String(value || '').slice(0, 10);
  const [year, month, day] = dateValue.split('-').map(Number);
  if (!year || !month || !day || month > 12 || day > 31) return dateValue || 'date pending';
  return `${day} ${monthNames[month - 1]} ${year}`;
}

export function formatTicketSms(booking) {
  const seats = Array.isArray(booking.seat_numbers) && booking.seat_numbers.length
    ? booking.seat_numbers.join(', ')
    : booking.seat_number ?? 'N/A';
  const departureTime = String(booking.departure_time || 'time pending').slice(0, 5);
  const amount = Number(booking.total_price);
  const total = Number.isFinite(amount) ? ` ETB ${amount.toFixed(2)}.` : '';

  return `Teguzh: Ticket ${booking.ticket_number} confirmed. Ref ${booking.booking_reference}. ${booking.origin} to ${booking.destination}, ${formatTripDate(booking.trip_date)} ${departureTime}. Seats ${seats}; board ${booking.boarding_city || booking.origin}.${total} Show your QR ticket at boarding.`;
}
