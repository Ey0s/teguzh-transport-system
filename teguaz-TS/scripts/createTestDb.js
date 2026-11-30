import 'dotenv/config';
import pg from 'pg';

const { Client } = pg;
const testDatabase = process.env.TEST_DB_NAME;

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to create a test database while NODE_ENV=production.');
}
if (!testDatabase) {
  throw new Error('TEST_DB_NAME is required.');
}
// Case-insensitive comparison — matches the identical guard in scripts/runDbTests.js.
// PostgreSQL database names are case-insensitive at the server level, so
// "Teguaz_DB" and "teguaz_db" refer to the same database.
if (testDatabase.toLowerCase() === (process.env.DB_NAME || '').toLowerCase()) {
  throw new Error(`TEST_DB_NAME "${testDatabase}" must differ from DB_NAME "${process.env.DB_NAME}" (case-insensitive comparison).`);
}
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(testDatabase)) {
  throw new Error('TEST_DB_NAME contains invalid PostgreSQL identifier characters.');
}

const client = new Client({
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
});

await client.connect();
try {
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [testDatabase]);
  if (rowCount) {
    console.log(`Dedicated test database already exists: ${testDatabase}`);
  } else {
    await client.query(`CREATE DATABASE "${testDatabase}"`);
    console.log(`Created dedicated test database: ${testDatabase}`);
  }
} finally {
  await client.end();
}