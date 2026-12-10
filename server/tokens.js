import crypto from 'crypto';
import { query } from './db.js';
import { newId } from './services.js';

const TTL_MINUTES = { verify_email: 48 * 60, reset_password: 60, activate: 72 * 60 };

const hash = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

/** Create a single-use token. Only its hash is stored; the raw value goes in the emailed link. */
export async function createToken(userId, purpose) {
  const raw = crypto.randomBytes(32).toString('base64url');
  // Invalidate older unused tokens of the same purpose so only the newest link works.
  await query(`UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`, [userId, purpose]);
  await query(
    `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at)
     VALUES ($1,$2,$3,$4, now() + ($5 || ' minutes')::interval)`,
    [newId(), userId, purpose, hash(raw), String(TTL_MINUTES[purpose])]
  );
  return raw;
}

/** Atomically consume a token. Returns the user id, or null if invalid, expired, or already used. */
export async function consumeToken(raw, purposes) {
  if (!raw || typeof raw !== 'string') return null;
  const rows = await query(
    `UPDATE auth_tokens SET used_at = now()
     WHERE token_hash = $1 AND purpose = ANY($2) AND used_at IS NULL AND expires_at > now()
     RETURNING user_id, purpose`,
    [hash(raw), purposes]
  );
  return rows[0] || null;
}
