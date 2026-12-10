import { api } from './client.js';
import { normalizeBooking } from './normalizer.js';

export const bookingsApi = {
  create: async (data) => {
    const payload = {
      trip_id: data.trip_id,
      boarding_city: data.boarding_city,
      seat_numbers: Array.isArray(data.seat_numbers)
        ? data.seat_numbers.map((n) => parseInt(n, 10))
        : [parseInt(data.seat_number, 10)],
      payment_method: 'CHAPA',
    };
    const res = await api.post('/bookings', payload, {
      headers: { 'Idempotency-Key': data.idempotency_key },
    });
    const booking = res.data?.booking || res.booking || res.data;
    return {
      ...res,
      data: {
        booking: normalizeBooking(booking),
      },
    };
  },

  getMyBookings: async ({ page = 1, limit = 20 } = {}) => {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    const res = await api.get(`/bookings/my-bookings?${query}`);
    const list = res.data?.bookings || res.bookings || res.data || [];
    return {
      ...res,
      data: {
        bookings: list.map(normalizeBooking),
      },
    };
  },

  getBooking: async (id) => {
    const res = await api.get(`/bookings/${id}`);
    const booking = res.data?.booking || res.booking || res.data;
    return {
      ...res,
      data: {
        booking: normalizeBooking(booking),
      },
    };
  },

  processPayment: (id, data = {}) => {
    return api.post(`/bookings/${id}/pay`, {
      payment_method: 'CHAPA',
      return_url: data.return_url || `${window.location.origin}/my-bookings`,
    });
  },

  cancel: (id) => api.post(`/bookings/${id}/cancel`),

  confirmPayment: (params) => {
    const qs = new URLSearchParams(params).toString();
    return api.get(`/bookings/payments/confirm?${qs}`);
  },
};
