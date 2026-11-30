import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

const poolConfig = {
  user:                    env.db.user,
  password:                env.db.password,
  host:                    env.db.host,
  database:                env.db.name,
  port:                    env.db.port,
  max:                     env.db.poolMax,        // configurable via DB_POOL_MAX
  idleTimeoutMillis:       30_000,
  connectionTimeoutMillis: 5_000,                 // raised from 2s to 5s for load spikes
};

// SSL is opt-in via DB_SSL=true (for cloud/remote DBs).
// Certificate verification is ON by default — set DB_SSL_REJECT_UNAUTHORIZED=false only
// in environments where you control the CA (e.g., self-signed internal CA).
if (env.db.ssl) {
  poolConfig.ssl = { rejectUnauthorized: env.db.sslRejectUnauthorized };
}

const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('❌ DB pool error:', err.message);
});

export const query = (text, params) => pool.query(text, params);

export const transaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

export default pool;
