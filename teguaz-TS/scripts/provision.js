import pool from '../src/config/db.js';
import { initializeDatabase } from '../src/config/initDb.js';

console.log('📦 Provisioning initial database schema and baseline data...');

initializeDatabase()
  .then(() => {
    console.log('✅ Initial database provisioning complete.');
  })
  .catch((error) => {
    console.error('❌ Database provisioning failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
