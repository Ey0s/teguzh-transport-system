# Teguzh Passenger Mobile

Expo passenger app for searching Ethiopian intercity trips, reserving seats, paying with Chapa, and managing travel.

## Run locally

Install the project's dependencies, then run `npm start`. Set the backend base URL before starting Expo:

```powershell
$env:EXPO_PUBLIC_API_URL = "http://<your-computer-lan-ip>:5000/api/v1"
npm start
```

Use the computer's LAN IP when testing on a physical phone. Android emulators can use `http://10.0.2.2:5000/api/v1`. The app falls back to the workspace's configured development API URL when the environment variable is not set.

## Passenger API coverage

The mobile app uses the backend's passenger endpoints directly:

- Account: signup, login, pending-registration OTP verification/resend, profile, password change, phone verification
- Trip search: popular routes, trip search/details, seat availability and authorized live tracking
- Bookings: seat reservation with an idempotency key, booking history/details, Chapa checkout/confirmation and cancellation
- Tickets: passenger ticket history and ticket details
- Updates: notification list and mark-as-read
- Help: support request list/create and trip feedback submission

Authenticated API calls attach the persisted bearer token. Chapa's hosted checkout opens in an in-app authentication session, and the app verifies payment and refreshes the booking when checkout closes. For automatic return after payment, set `MOBILE_PAYMENT_RETURN_URL` to the public HTTPS URL for `/api/v1/bookings/payments/mobile-return` and keep `MOBILE_PAYMENT_RETURN_DEEP_LINK` aligned with the Expo app scheme. Without that bridge, close the in-app checkout to return. Payment status is also updated by the backend webhook.
