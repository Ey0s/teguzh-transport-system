# SMS OTP Verification

## Existing code reused

- `src/services/authService.js` still owns signup and login. Signup keeps its existing response fields and additionally attempts the initial phone verification SMS.
- `src/routes/authRoutes.js`, `authController.js`, `validators/index.js`, `authLimiter`, JWT authentication, `userRepository`, and the existing PostgreSQL pool/transaction helper are reused.
- Existing password, JWT, ticket, and role verification behavior is unchanged.

## New files

- `src/utils/phone.js`: normalizes numbers to E.164-style values. Local Ethiopian numbers use `DEFAULT_COUNTRY_CODE=251`.
- `src/repositories/phoneVerificationRepository.js`: stores hashed OTPs, attempts, expiry, and single-use state.
- `src/repositories/smsJobRepository.js`: stores the SMS queue/audit record and provider status.
- `src/services/phoneVerificationService.js`: generates and verifies OTPs, applies expiry, attempt, cooldown, and request limits.
- `src/services/smsService.js`: provider abstraction. It contains `console`, `android_gateway`, and `smsethiopia` providers.
- `migrations/001_phone_verification.sql`: standalone migration. The same idempotent SQL is also run by `src/config/initDb.js` during normal startup.

## Environment

Copy these values into `teguaz-TS/.env`:

```env
SMS_PROVIDER=console
DEFAULT_COUNTRY_CODE=251
OTP_HASH_SECRET=use_a_separate_random_secret_at_least_32_characters
OTP_TTL_MS=300000
OTP_MAX_ATTEMPTS=5
SMS_REQUEST_WINDOW_MS=900000
SMS_MAX_REQUESTS_PER_WINDOW=3
SMS_REQUEST_COOLDOWN_MS=60000
SMS_GATEWAY_TIMEOUT_MS=8000
SMSETHIOPIA_API_KEY=your_api_key_from_the_smsethiopia_dashboard

# Required only for SMS_PROVIDER=android_gateway.
# This is the exact local API endpoint documented by capcom6/android-sms-gateway.
ANDROID_SMS_GATEWAY_URL=http://192.168.1.100:8080/message
ANDROID_SMS_GATEWAY_USERNAME=the_username_shown_in_the_app
ANDROID_SMS_GATEWAY_PASSWORD=the_password_shown_in_the_app
```

The identified GitHub app's local server uses HTTP Basic Auth, not a bearer token. Its documented request is `POST /message` with:

```json
{
  "textMessage": { "text": "Your Teguzh verification code is 123456. It expires in 5 minutes." },
  "phoneNumbers": ["+2519XXXXXXXX"]
}
```

For SMSEthiopia, set `SMS_PROVIDER=smsethiopia` and configure `SMSETHIOPIA_API_KEY` in the backend `.env`. The backend sends `POST https://smsethiopia.com/api/sms/send` with the API key in the `KEY` header and `msisdn`/`text` JSON fields. The key must never be placed in frontend code. The adapter accepts either documented success response (`sent: true` or `status: "success"`).

Do not put gateway credentials in frontend code. `ANDROID_SMS_GATEWAY_URL` must be the endpoint shown above, not just the phone host. `SMS_PROVIDER=console` prints the OTP only for development and is rejected when `NODE_ENV=production`.

## Start the backend

From `teguaz-TS`:

```powershell
npm install
npm run dev
```

The server initializes the schema and listens on `PORT` (default `5000`). To use the real phone, set `SMS_PROVIDER=android_gateway` and restart the backend.

## Android SMS Gateway setup

1. Install the `capcom6/android-sms-gateway` APK version compatible with Android 6.
2. Grant SMS permissions and insert the SIM card with SMS credit.
3. Open the app and enable `Local Server`.
4. Choose `Offline` to activate the local server.
5. Leave the app running and note the displayed username, password, local IP, and port. The documented default port is `8080`.
6. Put the Android phone and Windows PC on the same Wi-Fi/LAN. Configure the three Android environment variables, then restart Node.js.
7. Test the phone directly before testing registration:

```powershell
curl.exe -u "USERNAME:PASSWORD" -H "Content-Type: application/json" `
  -d '{"textMessage":{"text":"Teguzh gateway test"},"phoneNumbers":["+2519XXXXXXXX"]}' `
  http://PHONE_IP:8080/message
```

Find the phone's local IP in the app's `Local Server` section. If it is not shown, use Android Settings > Wi-Fi > connected network > IP address. The address may change after reconnecting; update `.env` or reserve the address in the router.

## API flow

Pending registration routes are public but require the signed registration token returned by signup. Existing authenticated phone-verification routes remain available for already-created users. All routes are mounted under `/api/v1/auth`.

### 1. Register

```powershell
curl.exe -X POST http://localhost:5000/api/v1/auth/signup `
  -H "Content-Type: application/json" `
  -d '{"full_name":"Test Passenger","email":"test@example.com","phone":"0912345678","password":"StrongPass123"}'
```

Signup stores only a temporary pending registration, creates a hashed OTP and `sms_jobs` row, and attempts the SMS. No `users` or `passengers` row is created until the OTP succeeds. The response contains a signed `registration_token`.

If the gateway times out or its connection drops, delivery may be unconfirmed even if the SMS arrives. Signup returns the registration token so the user can enter the code if received or resend it after the cooldown. Definite provider rejections mark the SMS job failed and remove the pending registration so the email can be retried. A prior pending registration whose latest SMS job failed is also cleared when the user starts signup again.

### 2. Request another OTP

The signup screen enables **Resend verification code** one minute after the initial SMS. The backend enforces the same cooldown and limits pending registrations to three SMS requests per fifteen minutes. Use the registration token returned by signup:

```powershell
curl.exe -X POST http://localhost:5000/api/v1/auth/resend-pending-registration `
  -H "Content-Type: application/json" `
  -d '{"registration_token":"REGISTRATION_TOKEN_HERE"}'
```

Each successful resend invalidates the previous code and starts a new one-minute cooldown.

### 3. Verify

```powershell
curl.exe -X POST http://localhost:5000/api/v1/auth/verify-pending-registration `
  -H "Content-Type: application/json" `
  -d '{"registration_token":"REGISTRATION_TOKEN_HERE","otp":"123456"}'
```

The OTP is hashed with HMAC-SHA-256, expires after five minutes, allows five failed attempts, and is marked verified/single-use in one PostgreSQL transaction. The actual OTP is never logged when using the Android provider.

## Troubleshooting

- `503 Verification SMS could not be sent`: confirm the app's Local Server is active, the PC and phone share a network, the URL includes `/message`, and the Basic Auth credentials exactly match the app.
- `401` or `403` from the phone: the local-server username/password is wrong. This app does not use `ANDROID_SMS_GATEWAY_TOKEN` for local mode.
- Timeout or connection refused: check the phone IP, Windows firewall, Wi-Fi client isolation, and port `8080`. Run the direct curl test first.
- Gateway accepts the request but no SMS arrives: check SIM signal, SMS balance, carrier restrictions, and that the app has `SEND_SMS` permission.
- Invalid phone number: send `+2519XXXXXXXX` or a local Ethiopian number such as `0912345678`; other countries must include their international country code.
- Expired/incorrect/max attempts: request a new OTP. Old pending OTPs are invalidated when a new request is accepted.
- `Too many verification SMS requests`: wait for the cooldown/window to pass. This protects the SIM and prevents SMS abuse.
- Console OTP not visible: confirm `SMS_PROVIDER=console`, check the backend terminal, and remember it is development-only.
