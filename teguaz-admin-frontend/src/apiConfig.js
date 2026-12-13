const LOCAL_API_URL = 'http://localhost:5000/api/v1';
const PRODUCTION_API_URL = 'https://teguaz-backend.onrender.com/api/v1';

export const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? PRODUCTION_API_URL : LOCAL_API_URL);
