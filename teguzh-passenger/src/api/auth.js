import { api } from './client.js';

export const authApi = {
  signup: (data) => api.post('/auth/signup', data),
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
  changePassword: (data) => api.post('/auth/change-password', data),
  sendPhoneVerification: (data) => api.post('/auth/send-phone-verification', data),
  verifyPhone: (data) => api.post('/auth/verify-phone', data),
  verifyPendingRegistration: (data) => api.post('/auth/verify-pending-registration', data),
  resendPendingRegistration: (data) => api.post('/auth/resend-pending-registration', data),
};
