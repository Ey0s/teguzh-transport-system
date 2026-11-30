import { api } from './client.js';

export const feedbackApi = {
  create: (data) => api.post('/feedback', data),
};
