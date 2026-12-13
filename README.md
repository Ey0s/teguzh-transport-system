# Teguzh Transport System

Teguzh ("traveler") is a multi-company public bus transportation platform. It brings passengers, bus operators, and transport staff together through a shared API for discovering trips, managing bookings, issuing tickets, and coordinating operations.

## What's included

- **Passenger booking:** Search trips, view seat availability, reserve seats, manage tickets, and access support.
- **Operator and staff tools:** Web administration and mobile workflows for company operations and staff.
- **Core API:** A Node.js/Express REST API backed by PostgreSQL, with role-based access and company-scoped data.
- **Payments and messaging:** Chapa payment workflows and configurable SMS/OTP integrations.
- **AI services:** An optional FastAPI module for forecasting and operational-report narratives.

## System architecture

```text
Passenger web ------\
Passenger mobile ----+--> Teguzh REST API --> PostgreSQL
Staff mobile --------+
Admin web -----------/             |
                                    +--> AI module (optional)
```

## Repository layout

| Directory | Application |
|---|---|
| [`teguaz-TS/`](./teguaz-TS/) | Express API, PostgreSQL schema, migrations, and backend tests |
| [`teguaz-admin-frontend/`](./teguaz-admin-frontend/) | React/Vite administration web app |
| [`teguzh-passenger/`](./teguzh-passenger/) | React/Vite passenger web app |
| [`teguzh-mobile/`](./teguzh-mobile/) | Expo passenger mobile app |
| [`teguzh-staff/`](./teguzh-staff/) | Expo staff mobile app |
| [`teguaz-ai-module/`](./teguaz-ai-module/) | Optional FastAPI forecasting and reporting services |

Each application has its own dependencies; install them from that application's directory.

## Prerequisites

- Node.js 18 or later for the API; a current Node.js LTS release is recommended for the web and Expo apps.
- PostgreSQL for the API.
- Python 3 for the optional AI module.
- Expo tooling and a simulator or Expo Go for mobile development.

## Get started

### 1. Start the API

```powershell
cd teguaz-TS
npm install
Copy-Item .env.example .env
```

On macOS/Linux, use `cp .env.example .env` instead. Edit `.env` with your PostgreSQL connection details and a `JWT_SECRET` of at least 32 characters. Create the database named by `DB_NAME`, then run the migrations and start the API:

```powershell
npm run migrate
npm run dev
```

The API listens on port `5000` by default. The migration command must succeed before the server starts. See the [backend deployment guide](./teguaz-TS/docs/DEPLOYMENT.md) for database provisioning, upgrades, worker configuration, and database tests.

### 2. Run a web app

In a separate terminal, install and start the admin app:

```powershell
cd teguaz-admin-frontend
npm install
npm run dev
```

The admin app uses `http://localhost:5000/api/v1` in development and `https://teguaz-backend.onrender.com/api/v1` in production. Set `VITE_API_URL` at build time to override either default.

For the passenger web app:

```powershell
cd teguzh-passenger
npm install
npm run dev
```

Vite serves the app on port `5173` and proxies `/api/v1` requests to `http://localhost:5000`. Set `VITE_API_URL` to override the API base URL.

### 3. Run a mobile app (optional)

From either `teguzh-mobile/` or `teguzh-staff/`:

```powershell
npm install
npm start
```

Set `EXPO_PUBLIC_API_URL` to the API URL reachable from the device, for example `http://<your-computer-lan-ip>:5000/api/v1`. For an Android emulator, use `http://10.0.2.2:5000/api/v1`. A physical phone must use the computer's LAN IP, not `localhost`.

### 4. Run the AI module (optional)

From `teguaz-ai-module/`, create and activate a Python virtual environment, then install the requirements:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn main:app --reload --port 8001
```

On macOS/Linux, activate with `source .venv/bin/activate` and copy the example with `cp .env.example .env`. The module's interactive API documentation is available at `http://localhost:8001/docs`. To enable backend-to-AI authentication, set matching `AI_MODULE_API_KEY` and `API_KEY` values in the API and AI module environment files.

## Tests

Run backend tests from `teguaz-TS/`:

```powershell
npm test
```

Database integration tests require a dedicated test database, separate from the application database. Follow the [database test instructions](./teguaz-TS/docs/DEPLOYMENT.md#database-tests) before running them.

The passenger web app provides `npm run lint` and `npm run build`; the admin app provides `npm run build`.

## Configuration and security

- Keep real `.env` files and credentials local; never commit secrets. The repository ignores environment files and includes `.env.example` templates.
- Use a unique, strong `JWT_SECRET`. Configure production database, CORS, SMS, and payment settings for your deployment.
- The AI module is optional. Its sample-data mode supports local exploration; connect and configure a real data repository before using it with production data.

## Documentation

- [Backend technical documentation index](./teguaz-TS/docs/README.md)
- [Backend setup and deployment](./teguaz-TS/docs/DEPLOYMENT.md)
- [Backend project README](./teguaz-TS/README.md)
- [AI module README](./teguaz-ai-module/README.md)
- [Passenger mobile README](./teguzh-mobile/README.md)
- [Git workflow](./teguaz-TS/docs/09_Git_Workflow.md)
