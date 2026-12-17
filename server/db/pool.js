import 'dotenv/config';
import pg from 'pg';

pg.types.setTypeParser(20, (value) => Number(value));

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX) || 10,
  idleTimeoutMillis: 30_000,
  // Neon wakes up from autosuspend on the first query, which can take a few seconds.
  connectionTimeoutMillis: 15_000,
  // Client-side limit: a query that hangs longer than this fails instead of blocking a request forever.
  query_timeout: 20_000,
});

// Neon may close idle connections. Without this handler that error would crash the whole server.
pool.on('error', (err) => {
  console.error('Idle database client error:', err.message);
});

export default pool;