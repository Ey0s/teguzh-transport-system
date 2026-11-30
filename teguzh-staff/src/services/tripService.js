import api from './api';

// ── Driver: today's assigned trip ──────────────────────────────────────────
export const getDriverTrips = () => api.get('/trips/operations');

// ── Inspector: trips assigned to the signed-in inspector ───────────────────
// The backend scopes this endpoint by the authenticated inspector user ID.
export const getInspectorTrips = () => api.get('/trips/operations');

export const getTripDetails = (tripId) => api.get(`/trips/${tripId}`);

export const getPassengerManifest = async (tripId) => {
  const response = await api.get(`/trips/${tripId}/manifest`);
  return response?.data?.manifest ?? response?.manifest ?? response;
};

export const getTripTracking = async (tripId) => {
  const response = await api.get(`/trips/${tripId}/tracking`);
  return response?.data?.tracking ?? response?.tracking ?? response;
};

// Patch trip status or push telemetry (speed, lat/lon, etc.)
export const updateTripMetrics = (tripId, payload) =>
  api.patch(`/trips/${tripId}/metrics`, payload);

export const getSeatMap = (tripId) => api.get(`/trips/${tripId}/seats`);
