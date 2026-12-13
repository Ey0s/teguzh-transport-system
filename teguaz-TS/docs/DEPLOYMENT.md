# Deployment & Provisioning Guide

## Schema management: one definition, two entry points

The schema has **one canonical definition** — `src/config/initDb.js`. The `scripts/migrate.js` runner calls `initializeSchema()` from that file as its very first step, so there is no competing schema definition. Migrations under `migrations/*.sql` are additive ALTER TABLE / CREATE INDEX statements that extend the baseline for existing databases.

| File | Purpose |
|---|---|
| `src/config/initDb.js` | Full DDL for every table and index. Single source of truth. |
| `scripts/migrate.js` | Runs `initializeSchema()` then applies numbered `.sql` migration files in order. |
| `migrations/*.sql` | Additive changes (new columns, indexes). All use `IF NOT EXISTS` / `IF EXISTS`. |

---

## Fresh install (first-time setup)

Run once before starting the API or worker for the first time:

```bash
# 1. Copy environment file and fill in all required values
cp .env.example .env

# Required variables:
#   DB_USER, DB_PASSWORD, DB_HOST, DB_PORT, DB_NAME
#   JWT_SECRET (minimum 32 characters)
#   SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, SUPER_ADMIN_NAME, SUPER_ADMIN_PHONE
#   CHAPA_SECRET_KEY (required in production)

# 2. Ensure the target PostgreSQL database exists
# createdb teguaz_db   (or use your DB client)

# 3. Apply the schema and numbered migrations
npm run migrate

# 4. Start the backend; it creates the initial SUPER_ADMIN if one is missing
npm start
```

`migrate.js` will:
1. Create all tables and indexes via `initializeSchema()` (idempotent — safe to re-run)
2. Create the `schema_migrations` tracking table
3. Apply each numbered migration file that has not been applied yet

When the backend starts, it creates the initial SUPER_ADMIN if none exists, using the four `SUPER_ADMIN_*` environment variables above. An existing SUPER_ADMIN is left unchanged. Set a unique `SUPER_ADMIN_PASSWORD` of at least 12 characters; the account is marked to require a password change.

For passenger-web Chapa checkout, add the deployed frontend origin to `CORS_ORIGINS` (origin only, no path), for example `https://astonishing-paletas-eb0bc7.netlify.app`. Keep any other frontend origins already in the list. Set `CHAPA_RETURN_URL` to a public page such as `https://astonishing-paletas-eb0bc7.netlify.app/my-bookings`. The API validates custom payment return URLs against this origin allowlist.

For automatic mobile Chapa return, set `MOBILE_PAYMENT_RETURN_URL` to the public HTTPS API URL ending in `/api/v1/bookings/payments/mobile-return`. Set `MOBILE_PAYMENT_RETURN_DEEP_LINK` to the deep link registered by the Expo app (default: `teguzh://payment-return`). The return URL must be reachable by the payer's browser. If the bridge URL is unset, mobile checkout still works but the passenger must close the in-app checkout to return to the app.

> **Note:** Never run `node src/config/initDb.js` directly on an upgrade — it will try to apply `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements idempotently, but the numbered migrations own those changes for upgrade paths. Always use `migrate.js`.

---

## Upgrade (existing installation)

```bash
# 1. Pull latest code
git pull

# 2. Apply any new migrations (safe to run even if nothing is new)
node scripts/migrate.js

# 3. Restart the API and worker
```

`migrate.js` skips any migration already recorded in `schema_migrations`, so it is safe to run on every deploy.

---

## Running the worker

The payment reconciliation worker is embedded in the API process by default (`ENABLE_PAYMENT_WORKER=true`). To run it as a standalone process instead:

```bash
ENABLE_PAYMENT_WORKER=false node src/server.js   # API without worker
node scripts/runWorker.js                          # standalone worker
```

**The migration step must complete before either process starts.** Both the API and the worker assume all columns referenced in the code exist in the database.

---

## Database tests

Tests require a **dedicated** test database that is completely separate from the application database. The runner refuses to run if `TEST_DB_NAME` equals `DB_NAME`.

```bash
# 1. Create the test database
createdb teguaz_test

# 2. Provision it (same migrate script, different target)
TEST_DB_NAME=teguaz_test DB_NAME=teguaz_test node scripts/migrate.js

# 3. Run tests
TEST_DB_NAME=teguaz_test node scripts/runDbTests.js
```

The runner sets `DB_NAME=TEST_DB_NAME` for the child process so all fixtures are written only to the test database. Tests clean up after themselves with `finally` blocks, but should never be pointed at a database that contains production data.

---

## Migration file naming

New migrations must follow the numbered prefix convention and use `IF NOT EXISTS` / `IF EXISTS` for idempotency:

```
migrations/
  001_phone_verification.sql
  002_booking_operations.sql
  003_refund_security.sql
  004_authoritative_booking_seats.sql
  005_remove_unused_reports.sql
  006_restore_booking_seat_constraint.sql
  007_refund_chapa_ref.sql
  008_payment_reconciliation_lease.sql
  009_your_new_change.sql   ← next migration
```

Each migration is applied exactly once (enforced by the `schema_migrations` table). Never edit an already-applied migration — add a new numbered file instead.
