import api from './api';

function getData(response) {
  return response?.data || {};
}

function getList(response, key) {
  const data = getData(response);
  return Array.isArray(data[key]) ? data[key] : [];
}

export async function getPopularRoutes() {
  const response = await api.get('/routes/popular');
  const popular = getList(response, 'routes');
  if (popular.length) return popular;
  return getList(await api.get('/routes'), 'routes');
}

export async function getRouteSuggestions(query) {
  const response = await api.get('/routes/suggestions', { params: { q: query } });
  return getList(response, 'suggestions');
}

export async function searchTrips({ origin, destination, date }) {
  const response = await api.get('/trips', {
    params: {
      ...(origin ? { origin } : {}),
      ...(destination ? { destination } : {}),
      ...(date ? { date } : {}),
    },
  });
  return getList(response, 'trips');
}

export async function getTripDetails(id) {
  const response = await api.get(`/trips/${id}`);
  return getData(response).trip;
}

export async function getSeatMap(id) {
  const response = await api.get(`/trips/${id}/seats`);
  return getData(response).seat_map || getData(response).seatMap || getData(response);
}

export async function getTripTracking(id) {
  const response = await api.get(`/trips/${id}/tracking`);
  return getData(response).tracking;
}

export async function getTrackableTrips() {
  const response = await api.get('/trips/tracking/active');
  return getList(response, 'trips');
}

export async function createBooking({ tripId, seats, boardingCity }) {
  const response = await api.post('/bookings', {
    trip_id: tripId,
    boarding_city: boardingCity,
    seat_numbers: seats,
    payment_method: 'CHAPA',
  }, {
    headers: { 'Idempotency-Key': `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` },
  });
  return getData(response).booking;
}

export async function getMyBookings() {
  return getList(await api.get('/bookings/my-bookings'), 'bookings');
}

export async function getBooking(id) {
  const response = await api.get(`/bookings/${id}`);
  return getData(response).booking;
}

export async function payForBooking(id) {
  const response = await api.post(`/bookings/${id}/pay`, {
    payment_method: 'CHAPA',
    mobile_checkout: true,
  });
  return getData(response);
}

export async function confirmPayment(transactionReference) {
  const response = await api.get('/bookings/payments/confirm', {
    params: { tx_ref: transactionReference },
  });
  return getData(response);
}

export async function cancelBooking(id) {
  const response = await api.post(`/bookings/${id}/cancel`);
  return getData(response).booking;
}

export async function getMyTickets() {
  return getList(await api.get('/tickets/my-tickets'), 'tickets');
}

export async function getTicket(id) {
  const response = await api.get(`/tickets/${id}`);
  return getData(response).ticket;
}

export async function getNotifications() {
  return getList(await api.get('/notifications'), 'notifications');
}

export async function markNotificationRead(id) {
  const response = await api.patch(`/notifications/${id}/read`);
  return getData(response).notification;
}

export async function getMySupportRequests() {
  return getList(await api.get('/support'), 'requests');
}

export async function createSupportRequest({ subject, description }) {
  const response = await api.post('/support', { subject, description });
  return getData(response).request;
}

export async function createFeedback({ tripId, rating, message }) {
  const response = await api.post('/feedback', {
    trip_id: tripId,
    rating,
    message,
  });
  return getData(response).feedback;
}
