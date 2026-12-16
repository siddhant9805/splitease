import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';

const WINDOW_MS = 15 * 60 * 1000;
const TOO_MANY = { error: 'Too many requests. Please wait a few minutes and try again.' };

export function createLimiter({ limit, windowMs = WINDOW_MS }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: TOO_MANY,
  });
}

// Security headers always, rate limits only in production. In development and in the automated
// tests many users are created from one IP, so limits would only get in the way there.
export function applySecurity(app) {
  // Render puts one proxy in front of the server. Without this every visitor looks like the same IP.
  app.set('trust proxy', 1);
  app.use(helmet());

  if (process.env.NODE_ENV === 'production') {
    app.use('/auth/login', createLimiter({ limit: 10 }));
    app.use('/auth/register', createLimiter({ limit: 10 }));
    app.use(createLimiter({ limit: 300 }));
  }
}