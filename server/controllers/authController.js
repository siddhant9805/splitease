import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import pool from '../db/pool.js';
import { checkPassword } from '../utils/passwordPolicy.js';

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().max(254).email(),
  password: z.string().max(1000), // real rules are in checkPassword; this only stops huge bodies
});
// Login keeps no strength rules so users who registered before the new policy can still sign in.
const loginSchema = z.object({
  email: z.string().max(254).email(),
  password: z.string().min(1).max(1000),
});

// Used when the email does not exist, so that case still pays for one bcrypt compare.
// Without this, "unknown email" answers much faster than "wrong password" and reveals who is registered.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing-only', 10);

const makeToken = (userId) =>
  jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

export async function register(req, res) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
  }
  const { name, email, password } = parsed.data;
  const passwordProblem = checkPassword(password);
  if (passwordProblem) return res.status(400).json({ error: passwordProblem });
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [name, email.toLowerCase(), hash]
    );
    res.status(201).json({ user: rows[0], token: makeToken(rows[0].id) });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function login(req, res) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });
  const { email, password } = parsed.data;
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1',
      [email.toLowerCase()]
    );
    const user = rows[0];
    const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !passwordOk) {
      return res.status(401).json({ error: 'Wrong email or password' });
    }
    res.json({ user: { id: user.id, name: user.name, email: user.email }, token: makeToken(user.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}

export async function me(req, res) {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, upi_id, default_currency, created_at FROM users WHERE id = $1',
      [req.userId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json({ user: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
}