/**
 * scripts/migrate.js
 *
 * Usage:
 *   node scripts/migrate.js              # normal upgrade: apply any pending migrations
 *   node scripts/migrate.js --fresh      # reset schema_migrations and re-apply all
 *                                          (blocked when NODE_ENV=production)
 *   node scripts/migrate.js --check      # exit 0 if up-to-date, exit 1 if migrations pending
 *                                          (used by the API startup guard)
 *
 * Fresh-install sequence
 * ──────────────────────
 * 1. Ensure the target PostgreSQL database exists (createdb teguaz_db).
 * 2. Run: npm run migrate
 *    → initializeSchema() creates all tables + indexes (idempotent DDL).
 *    → The numbered .sql migration files in migrations/ are applied in order.
 * 3. Start the backend with SUPER_ADMIN_* configured in .env.
 *    → The API seeds the initial SUPER_ADMIN if none exists.
 *
 * Upgrade sequence
 * ────────────────
 * 1. Pull latest code.
 * 2. Run: node scripts/migrate.js
 *    → initializeSchema() re-runs (all statements are IF NOT EXISTS — safe).
 *    → Only migration files not yet recorded in schema_migrations are applied.
 * 3. Restart API and worker processes.
 *
 * --fresh flag
 * ────────────
 * Drops all rows from schema_migrations and re-runs every migration file.
 * This is the correct way to verify a clean install on a blank database without
 * dropping the schema itself.  It is intentionally blocked in production.
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import pool, { transaction } from '../src/config/db.js';
import { initializeSchema } from '../src/config/initDb.js';

const directory  = path.dirname(fileURLToPath(import.meta.url));
const args       = new Set(process.argv.slice(2));
const isFresh    = args.has('--fresh');
const isCheckOnly = args.has('--check');

// --fresh is not allowed in production — it would cause every migration to re-run,
// which is safe for idempotent SQL but operationally surprising and easily avoidable.
if (isFresh && process.env.NODE_ENV === 'production') {
  console.error('❌ --fresh is not allowed when NODE_ENV=production.');
  process.exit(1);
}

async function migrate() {
  // ── 1. Apply the full schema DDL (idempotent — safe on any existing DB) ───
  await initializeSchema();

  // ── 2. Ensure the migrations tracking table exists ─────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Mark the initDb baseline so the runner never tries to apply it as a file.
  await pool.query(`
    INSERT INTO schema_migrations (version)
    VALUES ('000_initDb_baseline')
    ON CONFLICT (version) DO NOTHING
  `);

  // ── 3. --fresh: reset tracking so all files are treated as unapplied ───────
  if (isFresh) {
    await pool.query(`DELETE FROM schema_migrations WHERE version <> '000_initDb_baseline'`);
    console.log('🔄 --fresh: reset migration history (baseline retained).');
  }

  // ── 4. Collect and sort migration files ────────────────────────────────────
  const migrationDir = path.join(directory, '../migrations');
  const files = (await fs.readdir(migrationDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  // ── 5. --check: report pending count and exit ──────────────────────────────
  if (isCheckOnly) {
    const pending = [];
    for (const file of files) {
      const { rowCount } = await pool.query(
        'SELECT 1 FROM schema_migrations WHERE version = $1',
        [file],
      );
      if (!rowCount) pending.push(file);
    }
    if (pending.length === 0) {
      console.log('✅ Database is up-to-date. No pending migrations.');
      return;
    }
    console.error(`❌ ${pending.length} migration(s) pending:\n  ${pending.join('\n  ')}`);
    process.exitCode = 1;
    return;
  }

  // ── 6. Apply pending migrations atomically ─────────────────────────────────
  let applied = 0;
  for (const file of files) {
    const { rowCount } = await pool.query(
      'SELECT 1 FROM schema_migrations WHERE version = $1',
      [file],
    );
    if (rowCount) continue; // already applied

    const sql = await fs.readFile(path.join(migrationDir, file), 'utf8');
    await transaction(async (client) => {
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version) VALUES ($1)',
        [file],
      );
    });
    console.log(`✅ Applied migration: ${file}`);
    applied += 1;
  }

  if (applied === 0) {
    console.log('ℹ️  No new migrations to apply — database is up-to-date.');
  } else {
    console.log(`🏁 ${applied} migration(s) applied successfully.`);
  }
}

migrate()
  .catch((error) => {
    console.error('❌ Migration failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
