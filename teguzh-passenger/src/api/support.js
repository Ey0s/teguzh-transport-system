import { api } from './client.js';

export const supportApi = {
  create: async (data) => {
    // Backend expects subject and description
    const payload = {
      subject: data.subject?.trim(),
      description: data.description?.trim(),
      ...(data.booking_id ? { booking_id: data.booking_id } : {}),
      ...(!data.booking_id && data.company_id ? { company_id: data.company_id } : {}),
    };
    const res = await api.post('/support', payload);
    return res;
  },
  assignCompany: async (requestId, companyId) => api.patch(`/support/${requestId}/company`, { company_id: companyId }),
  list: async () => {
    const res = await api.get('/support');
    return {
      ...res,
      data: {
        requests: res.data?.requests || res.requests || res.data || [],
      },
    };
  },
};
