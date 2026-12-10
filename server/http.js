import multer from 'multer';
import { MAX_UPLOAD_BYTES, UploadError } from './storage.js';

/** Single-file upload held in memory, validated by storage.storeFile before anything is persisted. */
export const uploadOne = (field = 'file') => (req, res, next) => {
  multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 20 } })
    .single(field)(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: `File is too large. Maximum size is ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.` });
      }
      return res.status(400).json({ error: err.message || 'Upload failed.' });
    });
};

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Express 5 forwards async errors here. Known errors keep their message; others are hidden. */
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError || err instanceof UploadError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
  if (err.code === '23505') return res.status(409).json({ error: 'This record already exists.' });
  if (isConnectionError(err)) {
    console.error(`❌ ${req.method} ${req.path}: database unreachable (${err?.message || err?.type || 'network error'})`);
    return res.status(503).json({ error: 'The server cannot reach the database right now (internet connection problem). Nothing was saved — please try again in a moment.' });
  }
  console.error(`❌ ${req.method} ${req.path} failed:`, err.message || err.code || err.type || String(err));
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}

// ── Validation helpers ──────────────────────────────────────────────────────
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function str(v, { field, min = 0, max = 255, required = true } = {}) {
  const s = typeof v === 'string' ? v.trim() : (v == null ? '' : String(v).trim());
  if (!s && required) throw new HttpError(400, `${field} is required.`);
  if (s && s.length < min) throw new HttpError(400, `${field} must be at least ${min} characters.`);
  if (s.length > max) throw new HttpError(400, `${field} must be at most ${max} characters.`);
  return s || null;
}

export function oneOf(v, allowed, field) {
  if (!allowed.includes(v)) throw new HttpError(400, `${field} must be one of: ${allowed.join(', ')}.`);
  return v;
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    throw new HttpError(400, 'Password must be at least 8 characters and include a letter and a number.');
  }
  if (pw.length > 128) throw new HttpError(400, 'Password is too long.');
  return pw;
}

export function isoDate(v, field, { required = true } = {}) {
  if (!v && !required) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new HttpError(400, `${field} must be a valid date (YYYY-MM-DD).`);
  }
  return v;
}

// ── Tiny in-memory rate limiter (per process) for sensitive public endpoints ──
const buckets = new Map();
export function rateLimit({ windowMs, max, key = (req) => req.ip }) {
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMIT) return next();
    const k = `${req.path}:${key(req)}`;
    const now = Date.now();
    const b = buckets.get(k);
    if (!b || b.reset < now) {
      buckets.set(k, { count: 1, reset: now + windowMs });
      return next();
    }
    if (++b.count > max) {
      res.set('Retry-After', String(Math.ceil((b.reset - now) / 1000)));
      return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
    }
    next();
  };
}

/** True for network-level database failures (dropped WebSocket, DNS/TCP timeouts, fetch failures). */
export function isConnectionError(err) {
  const msg = String(err?.message || '');
  if (err?.type === 'error' && !err?.code) return true; // WebSocket ErrorEvent from the Neon driver
  return /fetch failed|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|Connection terminated|timeout exceeded when trying to connect|Error connecting to database/i.test(msg);
}
