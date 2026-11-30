import api from './api';

// Inspector: verify a QR code and mark ticket USED
export const verifyTicket = (qrCode) =>
  api.post('/tickets/verify', { qr_code: qrCode });

export const getTicketDetails = (ticketId) => api.get(`/tickets/${ticketId}`);
