import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL, TOKEN_KEY } from '../constants/Config';

const api = axios.create({
  baseURL: API_URL,
  timeout: 12000,
  headers: { 'Content-Type': 'application/json' },
});

// ── Request: attach Bearer token from storage ──────────────────────────────
api.interceptors.request.use(
  async (config) => {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (error) => Promise.reject(error),
);

// ── Response: unwrap data, normalise errors ────────────────────────────────
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response) {
      const message = error.response.data?.message || 'Something went wrong.';
      return Promise.reject({ ...error.response.data, message, status: error.response.status });
    }
    if (error.request) {
      return Promise.reject({ message: 'No response from server. Check your connection.' });
    }
    return Promise.reject({ message: error.message });
  },
);

export default api;
