import { api } from './client.js';

export const supportApi = {
  create: async (data) => {
    // Backend expects subject and description
    const payload = {
      subject: data.subject?.trim(),
      description: data.description?.trim(),
    };
    const res = await api.post('/support', payload);
    return res;
  },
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
