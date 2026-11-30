import { api } from './client.js';

export const routesApi = {
  getPopular: async () => {
    try {
      const res = await api.get('/routes/popular');
      const list = res.data?.routes || res.routes || [];
      if (list.length > 0) {
        return {
          status: 'success',
          data: {
            routes: list.map(r => ({
              id: r.id,
              origin: r.origin,
              destination: r.destination,
              distance: parseFloat(r.distance) || 0,
              duration: parseInt(r.estimated_duration || r.duration, 10) || 240,
              price: parseFloat(r.price) || 350,
              activeTripsCount: parseInt(r.active_trips_count, 10) || 0
            }))
          }
        };
      }
    } catch {
      return { status: 'error', data: { routes: [] } };
    }
    return {
      status: 'success',
      data: {
        routes: []
      }
    };
  },
  list: async () => {
    try {
      const res = await api.get('/routes');
      return res;
    } catch {
      return { status: 'success', data: { routes: [] } };
    }
  }
};
