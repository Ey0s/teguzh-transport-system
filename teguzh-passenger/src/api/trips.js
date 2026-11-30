import { api } from './client.js';
import { normalizeTrip, normalizeSeatMap } from './normalizer.js';

export const tripsApi = {
  search: async (params = {}) => {
    // Only pass non-empty query params
    const cleanParams = {};
    if (params.origin) cleanParams.origin = params.origin;
    if (params.destination) cleanParams.destination = params.destination;
    if (params.date) cleanParams.date = params.date;
    const qs = new URLSearchParams(cleanParams).toString();
    const res = await api.get(`/trips${qs ? `?${qs}` : ''}`);
    const list = res.data?.trips || res.trips || res.data || [];
    return {
      ...res,
      data: {
        trips: list.map(normalizeTrip),
      },
    };
  },
  getDetails: async (id) => {
    const res = await api.get(`/trips/${id}`);
    const trip = res.data?.trip || res.trip || res.data;
    return {
      ...res,
      data: {
        trip: normalizeTrip(trip),
      },
    };
  },
  getSeatMap: async (id) => {
    const res = await api.get(`/trips/${id}/seats`);
    return {
      ...res,
      data: {
        seatMap: normalizeSeatMap(res.data || res),
      },
    };
  },
  getTracking: async (id) => {
    const res = await api.get(`/trips/${id}/tracking`);
    return res;
  },
  getActiveTrackable: async () => {
    const res = await api.get('/trips/tracking/active');
    return res;
  },
};
