// Override with EXPO_PUBLIC_API_URL for a physical device or a different backend.
// Android emulators can use 10.0.2.2 to reach the host machine's localhost.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://teguaz-backend.onrender.com/api/v1').replace(/\/$/, '');
export const TOKEN_KEY = 'teguzh_token';
export const USER_KEY = 'teguzh_user';
export const PAYMENT_RETURN_URL = 'teguzh://payment-return';
