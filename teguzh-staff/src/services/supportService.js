import api from './api';

export const getSupportRequests = () => api.get('/support');

export const createSupportRequest = (subject, description) =>
  api.post('/support', { subject, description });

export const updateSupportStatus = (id, status) =>
  api.patch(`/support/${id}/status`, { status });
