import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import groupRoutes from './routes/groups.js';
import internalRoutes from './routes/internal.js';
import { applySecurity } from './middleware/security.js';

// In production the server must never run with a missing secret.
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is required in production');
}

const app = express();

// Browsers may call this API only from the deployed frontend (CLIENT_URL) and local dev.
// Requests without an Origin header (tests, curl, server-to-server) are allowed.
const allowedOrigins = [process.env.CLIENT_URL, 'http://localhost:5173'].filter(Boolean);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    },
  }),
);
// Security headers and (in production) rate limits. Runs after CORS so error replies keep CORS headers.
applySecurity(app);
app.use(express.json());

app.get('/', (req, res) => res.send('SplitEase API is running'));

// Used by Render and UptimeRobot to check that the server is alive.
app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/auth', authRoutes);
app.use('/groups', groupRoutes);
app.use('/internal', internalRoutes);

export default app;