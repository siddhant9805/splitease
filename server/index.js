import { createServer } from 'node:http';
import app from './app.js';
import pool from './db/pool.js';
import { attachRealtime, closeRealtime } from './utils/realtime.js';

const PORT = process.env.PORT || 5000;
const server = createServer(app);

// A request that takes longer than this is cut off instead of holding a connection forever.
server.requestTimeout = 30_000;
server.headersTimeout = 35_000;
// Render's proxy keeps connections open for about 60 seconds. Staying above that avoids random 502 errors.
server.keepAliveTimeout = 65_000;

attachRealtime(server);
server.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));

// Render sends SIGTERM when it restarts or redeploys the service. Finish running requests, close the
// sockets and the database pool, then exit. If that takes too long, exit anyway.
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down`);
  setTimeout(() => process.exit(1), 10_000).unref();
  try {
    await closeRealtime();
    await new Promise((resolve) => {
      server.close(() => resolve());
      server.closeIdleConnections();
    });
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(1);
  }
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));