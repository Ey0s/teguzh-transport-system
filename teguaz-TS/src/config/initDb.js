import pool from './db.js';
import { hashPassword } from '../utils/security.js';

/**
 * SQL to initialize the PostgreSQL schema for Teguzh.
 * Executed in strict order of foreign key dependencies.
 * All statements are idempotent (IF NOT EXISTS / IF NOT EXISTS).
 */
const schemaQueries = `
  -- 1. USERS TABLE
  -- company_id links COMPANY_ADMIN / INSPECTOR users to their tenant without
  -- requiring a driver record (fixes the COMPANY_ADMIN companyId=null JWT bug).
  CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(20) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(30) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    force_password_change BOOLEAN NOT NULL DEFAULT FALSE,
    phone_verified_at TIMESTAMP WITH TIME ZONE,
    company_id UUID,
    profile_image TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 2. BUS COMPANIES TABLE (Tenant)
  CREATE TABLE IF NOT EXISTS bus_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    phone VARCHAR(20) NOT NULL,
    address TEXT,
    license_number VARCHAR(50) UNIQUE NOT NULL,
    logo TEXT,
    license_document TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- Back-fill FK after bus_companies exists
  ALTER TABLE users
    ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES bus_companies(id) ON DELETE SET NULL;

  -- 3. DRIVERS TABLE
  CREATE TABLE IF NOT EXISTS drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    company_id UUID NOT NULL REFERENCES bus_companies(id) ON DELETE RESTRICT,
    license_number VARCHAR(100) UNIQUE NOT NULL,
    license_expiry DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 4. PASSENGERS TABLE
  CREATE TABLE IF NOT EXISTS passengers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 5. BUSES TABLE
  CREATE TABLE IF NOT EXISTS buses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES bus_companies(id) ON DELETE RESTRICT,
    plate_number VARCHAR(30) UNIQUE NOT NULL,
    bus_type VARCHAR(50) NOT NULL,
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    manufacture_year INTEGER,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 6. ROUTES TABLE
  CREATE TABLE IF NOT EXISTS routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES bus_companies(id) ON DELETE SET NULL,
    origin VARCHAR(150) NOT NULL,
    destination VARCHAR(150) NOT NULL,
    distance DECIMAL(10,2) NOT NULL CHECK (distance > 0),
    estimated_duration INTEGER NOT NULL CHECK (estimated_duration > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  ALTER TABLE routes ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES bus_companies(id) ON DELETE SET NULL;

  -- 7. SCHEDULES TABLE
  CREATE TABLE IF NOT EXISTS schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    route_id UUID NOT NULL REFERENCES routes(id) ON DELETE RESTRICT,
    departure_time TIME NOT NULL,
    arrival_time TIME NOT NULL,
    price DECIMAL(10,2) NOT NULL CHECK (price > 0),
    days_of_week VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_arrival_different_from_departure CHECK (arrival_time <> departure_time)
  );

  -- 8. TRIPS TABLE (trip_date is inline — no ALTER needed on fresh installs)
  CREATE TABLE IF NOT EXISTS trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    schedule_id UUID NOT NULL REFERENCES schedules(id) ON DELETE RESTRICT,
    bus_id UUID NOT NULL REFERENCES buses(id) ON DELETE RESTRICT,
    driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
    inspector_id UUID REFERENCES users(id) ON DELETE RESTRICT,
    trip_date DATE NOT NULL DEFAULT CURRENT_DATE,
    trip_status VARCHAR(30) NOT NULL DEFAULT 'SCHEDULED',
    actual_departure TIMESTAMP WITH TIME ZONE,
    actual_arrival TIMESTAMP WITH TIME ZONE,
    current_latitude DECIMAL(9,6),
    current_longitude DECIMAL(9,6),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 9. BOOKINGS TABLE
  CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_reference VARCHAR(40) UNIQUE,
    idempotency_key VARCHAR(128),
    passenger_id UUID NOT NULL REFERENCES passengers(id) ON DELETE RESTRICT,
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE RESTRICT,
    seat_number INTEGER NOT NULL CHECK (seat_number > 0),
    boarding_city VARCHAR(150),
    booking_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    booking_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE,
    total_price DECIMAL(10,2) NOT NULL CHECK (total_price >= 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS booking_seats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE RESTRICT,
    seat_number INTEGER NOT NULL CHECK (seat_number > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (trip_id, seat_number)
  );

  INSERT INTO booking_seats (booking_id, trip_id, seat_number)
  SELECT b.id, b.trip_id, b.seat_number
  FROM bookings b
  WHERE NOT EXISTS (SELECT 1 FROM booking_seats bs WHERE bs.booking_id = b.id)
  ON CONFLICT (trip_id, seat_number) DO NOTHING;

  -- 10. TICKETS TABLE
  CREATE TABLE IF NOT EXISTS tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    ticket_number VARCHAR(100) UNIQUE NOT NULL,
    qr_code TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    issued_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 11. PAYMENTS TABLE
  CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    amount DECIMAL(10,2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'ETB',
    payment_method VARCHAR(30) NOT NULL,
    payment_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    transaction_reference VARCHAR(150) UNIQUE,
    checkout_url TEXT,
    initialization_attempts INTEGER NOT NULL DEFAULT 0,
    -- Tracks when the payment initialization call was last attempted (owned by bookingService).
    last_initialization_at TIMESTAMP WITH TIME ZONE,
    -- Lease timestamp owned exclusively by the reconciliation worker.
    -- Kept separate from last_initialization_at so the two concerns never overlap.
    reconciliation_claimed_at TIMESTAMP WITH TIME ZONE,
    paid_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS payment_audits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
    event_type VARCHAR(40) NOT NULL,
    provider_reference VARCHAR(150),
    provider_status VARCHAR(40),
    amount DECIMAL(10,2),
    currency VARCHAR(10),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (payment_id, event_type, provider_reference)
  );

  CREATE TABLE IF NOT EXISTS refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID UNIQUE NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
    booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    amount DECIMAL(10,2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'ETB',
    provider_reference VARCHAR(150) NOT NULL,
    provider_idempotency_key VARCHAR(150) UNIQUE NOT NULL,
    -- Chapa-assigned refund identifier returned by POST /v1/refund/<tx_ref>.
    -- Use this ref with the verify endpoint to check refund status (not the payment tx_ref).
    chapa_refund_ref VARCHAR(150),
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    next_attempt_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_error TEXT,
    resolved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS admin_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(80) NOT NULL,
    target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 12. NOTIFICATIONS TABLE
  CREATE TABLE IF NOT EXISTS notifications (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      VARCHAR(150) NOT NULL,
    message    TEXT NOT NULL,
    type       VARCHAR(50) NOT NULL DEFAULT 'SYSTEM',
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  -- MIGRATION COMPATIBILITY (009): idempotency + delivery tracking
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(150);
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(20) NOT NULL DEFAULT 'DELIVERED';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_idempotency_key
    ON notifications (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_notifications_retry
    ON notifications (delivery_status, created_at)
    WHERE delivery_status = 'FAILED';

  -- 13. FEEDBACK TABLE
  CREATE TABLE IF NOT EXISTS feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    passenger_id UUID NOT NULL REFERENCES passengers(id) ON DELETE CASCADE,
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    message TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- 14. SUPPORT REQUESTS TABLE
  CREATE TABLE IF NOT EXISTS support_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
    company_id UUID REFERENCES bus_companies(id) ON DELETE SET NULL,
    refund_id UUID REFERENCES refunds(id) ON DELETE SET NULL,
    subject VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP WITH TIME ZONE
  );
  ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;
  ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES bus_companies(id) ON DELETE SET NULL;
  ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS refund_id UUID REFERENCES refunds(id) ON DELETE SET NULL;
  CREATE INDEX IF NOT EXISTS idx_support_requests_booking ON support_requests(booking_id);
  CREATE INDEX IF NOT EXISTS idx_support_requests_company ON support_requests(company_id);

  -- INDEXES FOR HIGH-PERFORMANCE SEARCHES
  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
  CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);
  CREATE INDEX IF NOT EXISTS idx_drivers_company ON drivers(company_id);
  CREATE INDEX IF NOT EXISTS idx_buses_company ON buses(company_id);
  CREATE INDEX IF NOT EXISTS idx_routes_company ON routes(company_id);
  CREATE INDEX IF NOT EXISTS idx_trips_schedule ON trips(schedule_id);
  CREATE INDEX IF NOT EXISTS idx_trips_date ON trips(trip_date);
  CREATE INDEX IF NOT EXISTS idx_bookings_trip ON bookings(trip_id);
  CREATE INDEX IF NOT EXISTS idx_bookings_passenger ON bookings(passenger_id);
  CREATE INDEX IF NOT EXISTS idx_booking_seats_booking ON booking_seats(booking_id);
  CREATE INDEX IF NOT EXISTS idx_schedules_route ON schedules(route_id, status);
  CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
  -- CONCURRENCY SAFEGUARD — prevent double booking at DB level
  DROP INDEX IF EXISTS idx_prevent_double_booking;

  -- MIGRATION COMPATIBILITY: add trip_date if upgrading an existing DB
  ALTER TABLE trips ADD COLUMN IF NOT EXISTS trip_date DATE NOT NULL DEFAULT CURRENT_DATE;
  ALTER TABLE trips ADD COLUMN IF NOT EXISTS current_speed DECIMAL(6,2);
  ALTER TABLE trips ADD COLUMN IF NOT EXISTS inspector_id UUID REFERENCES users(id) ON DELETE RESTRICT;
  -- MIGRATION COMPATIBILITY: add company_id to users if upgrading an existing DB
  ALTER TABLE users ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES bus_companies(id) ON DELETE SET NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS force_password_change BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE bookings ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE;
  ALTER TABLE bookings ADD COLUMN IF NOT EXISTS boarding_city VARCHAR(150);
  ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_reference VARCHAR(40);
  ALTER TABLE bookings ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS checkout_url TEXT;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS initialization_attempts INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS last_initialization_at TIMESTAMP WITH TIME ZONE;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS reconciliation_claimed_at TIMESTAMP WITH TIME ZONE;
  ALTER TABLE refunds ADD COLUMN IF NOT EXISTS chapa_refund_ref VARCHAR(150);
  CREATE INDEX IF NOT EXISTS idx_refunds_chapa_ref ON refunds(chapa_refund_ref) WHERE chapa_refund_ref IS NOT NULL;
  UPDATE bookings SET booking_reference = 'TG-' || UPPER(REPLACE(id::text, '-', '')) WHERE booking_reference IS NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_reference ON bookings(booking_reference);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_passenger_idempotency_compat
    ON bookings (passenger_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
  -- MIGRATION COMPATIBILITY: add used_at to tickets if upgrading an existing DB
  ALTER TABLE tickets ADD COLUMN IF NOT EXISTS used_at TIMESTAMP WITH TIME ZONE;
  -- MIGRATION COMPATIBILITY: add phone verification state to existing users
  ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMP WITH TIME ZONE;
  ALTER TABLE bus_companies ADD COLUMN IF NOT EXISTS license_document TEXT;
  ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_arrival_after_departure;
  ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_arrival_different_from_departure;
  ALTER TABLE schedules ADD CONSTRAINT chk_arrival_different_from_departure CHECK (arrival_time <> departure_time);
  -- Date-driven scheduling: legacy weekday templates are now published as dated trips.
  UPDATE schedules SET days_of_week = 'DAILY' WHERE days_of_week <> 'DAILY';

  CREATE TABLE IF NOT EXISTS phone_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    phone_number VARCHAR(20) NOT NULL,
    otp_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'expired')),
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS pending_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone_number VARCHAR(20) NOT NULL,
    password_hash TEXT NOT NULL,
    otp_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'expired')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sms_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    verification_id UUID REFERENCES phone_verifications(id) ON DELETE SET NULL,
    pending_registration_id UUID REFERENCES pending_registrations(id) ON DELETE SET NULL,
    phone_number VARCHAR(20) NOT NULL,
    message TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processing_at TIMESTAMP WITH TIME ZONE,
    sent_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT
  );

  ALTER TABLE sms_jobs ADD COLUMN IF NOT EXISTS pending_registration_id UUID REFERENCES pending_registrations(id) ON DELETE SET NULL;
  CREATE INDEX IF NOT EXISTS idx_pending_registrations_email ON pending_registrations(email, status);

  CREATE INDEX IF NOT EXISTS idx_phone_verifications_user_status ON phone_verifications(user_id, status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sms_jobs_phone_created ON sms_jobs(phone_number, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sms_jobs_pending_registration_created
    ON sms_jobs(pending_registration_id, created_at DESC)
    WHERE pending_registration_id IS NOT NULL;
`;

/**
 * Seeds the initial SUPER_ADMIN account from environment variables.
 * Only runs if no SUPER_ADMIN already exists — idempotent.
 */
export async function seedSuperAdmin() {
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE role = 'SUPER_ADMIN' LIMIT 1`
  );
  if (rows.length > 0) {
    console.log('ℹ️  SUPER_ADMIN already exists — skipping seed.');
    return;
  }

  const required = ['SUPER_ADMIN_EMAIL', 'SUPER_ADMIN_PASSWORD', 'SUPER_ADMIN_NAME', 'SUPER_ADMIN_PHONE'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) throw new Error(`Initial SUPER_ADMIN provisioning requires: ${missing.join(', ')}`);
  const email = process.env.SUPER_ADMIN_EMAIL;
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const fullName = process.env.SUPER_ADMIN_NAME;
  const phone = process.env.SUPER_ADMIN_PHONE;
  if (password.toLowerCase().includes('changeme') || password.length < 12) {
    throw new Error('SUPER_ADMIN_PASSWORD must be a non-default value of at least 12 characters.');
  }

  const password_hash = await hashPassword(password);
  const { rows: insertedRows } = await pool.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, status, force_password_change)
     VALUES ($1, $2, $3, $4, 'SUPER_ADMIN', 'ACTIVE', TRUE)
     RETURNING id`,
    [fullName, email.toLowerCase().trim(), phone, password_hash]
  );
  await pool.query(
    `INSERT INTO admin_audit_log (target_user_id, action, metadata) VALUES ($1, 'SUPER_ADMIN_CREATED', $2::jsonb)`,
    [insertedRows[0].id, JSON.stringify({ provisioning: 'environment' })],
  );
  console.log(`✅ SUPER_ADMIN seeded: ${email}`);
}

/**
 * Runs schema DDL then seeds bootstrap data.
 */
export const initializeSchema = async () => {
  console.log('⚡ Starting Teguzh database schema initialization...');
  try {
    await pool.query(schemaQueries);
    console.log('✅ All database tables and indexes initialized.');
  } catch (error) {
    console.error('❌ Failed to initialize database schema!', error.message);
    throw error;
  }
};

export const initializeDatabase = async () => {
  await initializeSchema();
  await seedSuperAdmin();
};

// Execute directly if run via CLI: node src/config/initDb.js
if (process.argv[1] && process.argv[1].endsWith('initDb.js')) {
  initializeDatabase()
    .then(() => {
      console.log('🏁 Database initialization complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('💥 Database initialization aborted.', err);
      process.exit(1);
    });
}
