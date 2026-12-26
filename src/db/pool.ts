import { Pool, PoolClient } from 'pg';
import { config } from '../config';

if (!config.databaseUrl) {
  console.warn('[DB] WARNING: DATABASE_URL is not set. Set it in Railway environment variables.');
}

const isLocalhost =
  config.databaseUrl.includes('localhost') ||
  config.databaseUrl.includes('127.0.0.1');

export const pool = new Pool({
  connectionString: config.databaseUrl || undefined,
  ssl: config.databaseUrl && !isLocalhost ? { rejectUnauthorized: false } : undefined,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected pool error:', err.message);
});

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
