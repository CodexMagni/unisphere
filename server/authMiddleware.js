import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { query } from './db.js';
dotenv.config({ quiet: true });

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET must be set in production. Add it to your environment variables.');
}
if (!process.env.JWT_SECRET && process.env.NODE_ENV !== 'test') {
  console.warn('⚠️ JWT_SECRET is not set; using an insecure development-only secret.');
}
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-insecure-secret';

export function generateToken(user) {
  // Only identifiers go in the token; role/status are re-read from the database on every request.
  return jwt.sign({ id: user.id, tv: user.token_version || 0 }, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export const demoAccountsEnabled = () =>
  process.env.ENABLE_DEMO_ACCOUNTS === 'true' && process.env.NODE_ENV !== 'production';

/** Resolve a JWT to the current user row. Returns null if invalid or the account can't sign in. */
export async function userFromToken(token) {
  let decoded;
  try { decoded = verifyToken(token); } catch { return null; }
  const rows = await query('SELECT id, name, email, role, status, is_demo, token_version FROM users WHERE id = $1', [decoded.id]);
  const u = rows[0];
  if (!u || u.status === 'disabled') return null;
  // Sessions issued before the last password reset (or account disable) are no longer valid.
  if ((decoded.tv || 0) !== (u.token_version || 0)) return null;
  if (u.is_demo && !demoAccountsEnabled()) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, status: u.status };
}

export async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  const user = await userFromToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
  req.user = user;
  if (req.method !== 'GET' && req.get('Idempotency-Key')) return idempotent(req, res, next);
  next();
}

/**
 * Idempotency-Key support for writes: the first request with a key is processed and its
 * successful response stored; any retry with the same key gets that stored response instead of
 * creating a second record. Failed attempts release the key so the user can try again.
 */
async function idempotent(req, res, next) {
  const key = String(req.get('Idempotency-Key')).slice(0, 100);
  const path = req.originalUrl.split('?')[0].slice(0, 300);
  const claimed = await query(
    `INSERT INTO idempotency_keys (user_id, key, method, path) VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id, key) DO NOTHING RETURNING key`, [req.user.id, key, req.method, path]);
  if (!claimed.length) {
    const prev = (await query('SELECT * FROM idempotency_keys WHERE user_id = $1 AND key = $2', [req.user.id, key]))[0];
    if (!prev) return res.status(409).json({ error: 'Please retry the request.' });
    if (prev.method !== req.method || prev.path !== path) {
      return res.status(422).json({ error: 'This idempotency key was already used for a different request.' });
    }
    if (prev.status_code == null) return res.status(409).json({ error: 'This request is still being processed. Please wait a moment.' });
    res.set('Idempotent-Replay', 'true');
    return res.status(prev.status_code).json(prev.response);
  }
  const send = res.json.bind(res);
  res.json = (body) => {
    const store = res.statusCode < 400
      ? query('UPDATE idempotency_keys SET status_code = $3, response = $4 WHERE user_id = $1 AND key = $2',
        [req.user.id, key, res.statusCode, JSON.stringify(body ?? null)])
      : query('DELETE FROM idempotency_keys WHERE user_id = $1 AND key = $2', [req.user.id, key]);
    store.catch(err => console.error('Idempotency record failed:', err.message)).finally(() => send(body));
    return res;
  };
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do this.' });
    }
    next();
  };
}
