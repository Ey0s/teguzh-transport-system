import { api } from './client.js';
import { normalizeTicket } from './normalizer.js';

export const ticketsApi = {
  getMyTickets: async () => {
    const res = await api.get('/tickets/my-tickets');
    const list = res.data?.tickets || res.tickets || res.data || [];
    return {
      ...res,
      data: {
        tickets: list.map(normalizeTicket),
      },
    };
  },
  getTicket: async (id) => {
    const res = await api.get(`/tickets/${id}`);
    const ticket = res.data?.ticket || res.ticket || res.data;
    return {
      ...res,
      data: {
        ticket: normalizeTicket(ticket),
      },
    };
  },
};
