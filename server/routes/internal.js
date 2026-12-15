import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import pool from '../db/pool.js';
import { runDueRecurring } from '../utils/runRecurring.js';

const router = Router();

function secretMatches(given) {
  const expected = process.env.CRON_SECRET;
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Called once a day by a scheduler (GitHub Actions). Not a user endpoint: it needs the shared secret.
router.post('/run-recurring', async (req, res) => {
  if (!process.env.CRON_SECRET) return res.status(503).json({ error: 'Not configured' });
  if (!secretMatches(req.headers['x-cron-secret'])) return res.status(401).json({ error: 'Unauthorized' });
  try {
    res.json({ ok: true, ...(await runDueRecurring(pool)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;