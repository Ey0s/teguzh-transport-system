// API base URL. Configure EXPO_PUBLIC_API_URL in .env for the device/network
// being used. The Android-emulator address remains the fallback.
// • Android emulator  → http://10.0.2.2:5000/api/v1
// • Physical device   → http://<your-computer-LAN-IP>:5000/api/v1
export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:5000/api/v1';

// AsyncStorage keys — intentionally separate from the passenger app keys
// so both apps can coexist on the same device during development.
export const TOKEN_KEY = 'teguzh_staff_token';
export const USER_KEY  = 'teguzh_staff_user';

// Polling interval for live telemetry (ms)
export const TELEMETRY_POLL_MS = 8000;

// Maximum items shown in boarding log before "load more"
export const BOARDING_LOG_PAGE_SIZE = 30;
