# Teguzh API Endpoint Reference

This file lists every application API route registered by the Teguzh Express API and the optional AI service. It is an endpoint inventory, not a full request/response schema; see the linked route files and the AI service's generated OpenAPI docs for payload details.

## Conventions

- The main API base path is `/api/v1`; the default local server is `http://localhost:5000`.
- `{id}`, `{routeId}`, and `{job_id}` are path parameters.
- Protected main API routes require `Authorization: Bearer <JWT>` and may additionally restrict access by role. Public and optional-authentication routes are noted in the implementation.
- The AI service defaults to `http://localhost:8001`. Its `/api/v1/*` routes require `X-API-Key` when `API_KEY` is configured; without a key, that middleware does not enforce authentication.

## Main Teguzh API (Express)

Health checks are mounted outside the versioned router:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | API and database health |
| `GET` | `/api/v1/health` | API and database health |

### Authentication — `/api/v1/auth`

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/auth/signup` | Register an account |
| `POST` | `/api/v1/auth/login` | Authenticate and obtain a token |
| `GET` | `/api/v1/auth/me` | Get the authenticated user's profile |
| `POST` | `/api/v1/auth/change-password` | Change password |
| `POST` | `/api/v1/auth/send-phone-verification` | Send a phone verification code |
| `POST` | `/api/v1/auth/verify-phone` | Verify a phone number |
| `POST` | `/api/v1/auth/verify-pending-registration` | Verify a pending registration |
| `POST` | `/api/v1/auth/resend-pending-registration` | Resend a pending-registration code |

### Companies — `/api/v1/companies`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/companies` | List companies |
| `GET` | `/api/v1/companies/{id}` | Get company details |
| `POST` | `/api/v1/companies` | Create/register a company |
| `PATCH` | `/api/v1/companies/{id}/status` | Change company status |

### Fleet and staff — `/api/v1/fleet`

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/fleet/buses` | Add a bus |
| `GET` | `/api/v1/fleet/buses` | List buses |
| `PATCH` | `/api/v1/fleet/buses/{id}/status` | Change bus status |
| `DELETE` | `/api/v1/fleet/buses/{id}` | Remove a bus |
| `POST` | `/api/v1/fleet/drivers` | Add a driver |
| `GET` | `/api/v1/fleet/drivers` | List drivers |
| `POST` | `/api/v1/fleet/staff` | Add staff |
| `GET` | `/api/v1/fleet/staff` | List staff |
| `POST` | `/api/v1/fleet/staff/{id}/reset-password` | Reset a staff member's password |
| `PATCH` | `/api/v1/fleet/staff/{id}/status` | Change staff status |

### Routes — `/api/v1/routes`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/routes` | List routes |
| `GET` | `/api/v1/routes/popular` | List popular routes |
| `GET` | `/api/v1/routes/suggestions` | Get route suggestions |
| `POST` | `/api/v1/routes` | Create a route |

### Schedules — `/api/v1/schedules`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/schedules` | List schedules |
| `GET` | `/api/v1/schedules/route/{routeId}` | List schedules for a route |
| `POST` | `/api/v1/schedules` | Create a schedule |

### Trips — `/api/v1/trips`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/trips` | Search trips |
| `POST` | `/api/v1/trips` | Create a trip |
| `GET` | `/api/v1/trips/operations` | List operational trips |
| `GET` | `/api/v1/trips/tracking/active` | List trips available for tracking |
| `GET` | `/api/v1/trips/{id}` | Get trip details |
| `GET` | `/api/v1/trips/{id}/seats` | Get trip seat availability |
| `GET` | `/api/v1/trips/{id}/tracking` | Get trip tracking information |
| `GET` | `/api/v1/trips/{id}/manifest` | Get a trip passenger manifest |
| `PATCH` | `/api/v1/trips/{id}/metrics` | Update trip metrics |

### Bookings and payments — `/api/v1/bookings`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/bookings` | List bookings |
| `GET` | `/api/v1/bookings/my-bookings` | List the current passenger's bookings |
| `POST` | `/api/v1/bookings` | Create a booking |
| `GET` | `/api/v1/bookings/{id}` | Get booking details |
| `POST` | `/api/v1/bookings/{id}/pay` | Start or confirm booking payment |
| `POST` | `/api/v1/bookings/{id}/cancel` | Cancel a booking |
| `POST` | `/api/v1/bookings/payments/webhook` | Receive payment-provider webhook events |
| `GET` | `/api/v1/bookings/payments/confirm` | Confirm a payment return |

Booking creation accepts `boarding_city` (a city or stop along the selected route). It is stored with the booking and ticket; the fare remains the full scheduled-route fare. Existing clients that omit it default to the route origin.

### Tickets — `/api/v1/tickets`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/tickets/my-tickets` | List the current passenger's tickets |
| `GET` | `/api/v1/tickets/{id}` | Get ticket details |
| `POST` | `/api/v1/tickets/verify` | Verify a ticket |

### AI integration endpoints — `/api/v1/ai`

These are endpoints on the main API that proxy or coordinate with the AI service.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/ai/health` | Check AI service availability |
| `POST` | `/api/v1/ai/demand` | Request demand forecast |
| `POST` | `/api/v1/ai/eta` | Request ETA prediction |
| `POST` | `/api/v1/ai/insights` | Generate AI insights |
| `POST` | `/api/v1/ai/operational-report` | Generate an operational report |
| `GET` | `/api/v1/ai/models/status` | Get AI model status |
| `GET` | `/api/v1/ai/models/metrics` | Get AI model metrics |

### Analytics — `/api/v1/analytics`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/analytics` | Get analytics summary |
| `GET` | `/api/v1/analytics/operational-report` | Get operational report data |
| `GET` | `/api/v1/analytics/csv` | Export analytics as CSV |
| `GET` | `/api/v1/analytics/audit-logs` | List audit logs |
| `GET` | `/api/v1/analytics/finance` | Get platform finance data |
| `GET` | `/api/v1/analytics/companies-comparison` | Compare companies |
| `GET` | `/api/v1/analytics/platform-config` | Get platform configuration |
| `PATCH` | `/api/v1/analytics/platform-config` | Update platform configuration |

### Notifications — `/api/v1/notifications`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/notifications` | List notifications |
| `PATCH` | `/api/v1/notifications/{id}/read` | Mark a notification as read |

### Feedback — `/api/v1/feedback`

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/feedback` | Submit trip feedback |
| `GET` | `/api/v1/feedback` | List feedback |

### Support — `/api/v1/support`

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/support` | Create a support request |
| `GET` | `/api/v1/support` | List support cases |
| `PATCH` | `/api/v1/support/{id}/company` | Assign a support case to a company |
| `PATCH` | `/api/v1/support/{id}/status` | Change support case status |

## AI service API (FastAPI, optional)

### Health and forecasts

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Health check |
| `POST` | `/api/v1/forecast/demand` | Generate a demand forecast |
| `POST` | `/api/v1/forecast/eta` | Generate an ETA forecast |

### Demand model operations

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/demand/train` | Train the demand model |
| `POST` | `/api/v1/demand/retrain` | Retrain the demand model |
| `GET` | `/api/v1/demand/status` | Get demand model status |

### Model operations and history

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/models/train` | Train models |
| `POST` | `/api/v1/models/retrain` | Retrain models |
| `GET` | `/api/v1/models/status` | Get model status |
| `GET` | `/api/v1/models/metrics` | Get model metrics |
| `GET` | `/api/v1/forecast/history` | Get forecast history |

### Training jobs

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/training/algorithms` | List available training algorithms |
| `POST` | `/api/v1/data/generate` | Generate a training dataset |
| `POST` | `/api/v1/training/jobs` | Create a training job |
| `GET` | `/api/v1/training/jobs/{job_id}` | Get training job status |
| `POST` | `/api/v1/training/jobs/{job_id}/select` | Select a training job/model |

### Insights and reporting

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/insights` | Generate AI insights |
| `POST` | `/api/v1/operational-report` | Generate an operational report |

### AI service utility endpoints

These are not business API routes, but are also served by the AI application:

| Method | Path | Availability |
|---|---|---|
| `GET` | `/` | AI web UI |
| `GET` | `/openapi.json` | OpenAPI schema |
| `GET` | `/docs` | Swagger UI; development only |
| `GET` | `/redoc` | ReDoc UI; development only |

## Documentation and implementation

- The AI service provides interactive docs at `http://localhost:8001/docs` outside production. Its OpenAPI schema is at `/openapi.json`.
- This inventory follows the Express route mounts in [`teguaz-TS/src/app.js`](./teguaz-TS/src/app.js) and the FastAPI registrations in [`teguaz-ai-module/app/main.py`](./teguaz-ai-module/app/main.py).
- The selected OpenAPI document at [`teguaz-TS/docs/openapi.json`](./teguaz-TS/docs/openapi.json) describes only a subset of the main API; this file is the broader route inventory.
