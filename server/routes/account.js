import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { query, withTransaction } from '../db.js';
import { generateToken, authenticateToken, requireRole, demoAccountsEnabled } from '../authMiddleware.js';
import { userToJson } from '../access.js';
import { audit, newId, emitTo } from '../services.js';
import { queueEmail, templates, appUrl, syncNewsletterSubscription } from '../mailer.js';
import { createToken, consumeToken } from '../tokens.js';
import { storeFile, ALLOWED, getFileMeta, deleteFile } from '../storage.js';
import { HttpError, str, oneOf, validatePassword, isoDate, EMAIL_RE, rateLimit, uploadOne } from '../http.js';

const router = Router();

const STUDY_MODES = ['Full-time', 'Part-time', 'Distance'];
const initialsOf = (name) => name.split(/\s+/).map(p => p[0]).filter(Boolean).join('').slice(0, 2).toUpperCase() || 'U';

async function findUserByLogin(email) {
  const rows = await query(
    `SELECT * FROM users WHERE LOWER(email) = $1 OR LOWER(student_email) = $1 OR LOWER(personal_email) = $1
     ORDER BY CASE WHEN LOWER(email) = $1 THEN 0 ELSE 1 END LIMIT 1`, [email]);
  return rows[0] || null;
}

function sessionResponse(u) {
  return { success: true, token: generateToken(u), role: u.role, user: userToJson(u, u) };
}

async function sendVerification(user) {
  const raw = await createToken(user.id, 'verify_email');
  const t = templates.verifyEmail({ name: user.name, link: appUrl(`/verify-email?token=${raw}`) });
  return queueEmail({ to: user.email, toName: user.name, ...t, template: 'verify_email', sensitive: true, userId: user.id });
}

// ── Sign in ─────────────────────────────────────────────────────────────────
router.post('/api/auth/login',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: req => `${req.ip}:${String(req.body?.email || '').toLowerCase()}` }),
  async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) return res.status(400).json({ success: false, error: 'Email and password are required.' });

    let u = await findUserByLogin(email);

    // Legacy applications (made before applicant accounts existed) are linked to a new account on first sign-in.
    if (!u) {
      const apps = await query(
        `SELECT * FROM applications WHERE (LOWER(email) = $1 OR LOWER(personal_email) = $1)
           AND applicant_user_id IS NULL AND password_hash IS NOT NULL
         ORDER BY submitted DESC LIMIT 1`, [email]);
      const legacy = apps[0];
      if (legacy && await bcrypt.compare(password, legacy.password_hash)) {
        const id = newId('u_');
        await query(
          `INSERT INTO users (id, name, email, personal_email, password, role, status, avatar, phone, email_verified)
           VALUES ($1,$2,$3,$3,$4,'applicant','active',$5,$6,FALSE)`,
          [id, legacy.name, email, legacy.password_hash, initialsOf(legacy.name), legacy.phone]);
        await query('UPDATE applications SET applicant_user_id = $1 WHERE id = $2', [id, legacy.id]);
        await audit(id, 'applicant.linked_legacy_application', 'application', legacy.id);
        u = (await query('SELECT * FROM users WHERE id = $1', [id]))[0];
        return res.json(sessionResponse(u));
      }
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    if (!u.password?.startsWith('$2') || !(await bcrypt.compare(password, u.password))) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }
    if (u.is_demo && !demoAccountsEnabled()) {
      return res.status(403).json({ success: false, error: 'Demo accounts are disabled on this server.' });
    }
    if (u.status === 'disabled') {
      return res.status(403).json({ success: false, error: 'This account has been disabled. Please contact the university.' });
    }
    if (u.status === 'invited') {
      return res.status(403).json({ success: false, error: 'Please activate your account using the link in your invitation email.' });
    }
    await audit(u.id, 'auth.login', 'user', u.id);
    res.json(sessionResponse(u));
  });

// Demo sign-in: only when ENABLE_DEMO_ACCOUNTS=true outside production. No passwords in the browser.
router.get('/api/demo/accounts', async (req, res) => {
  if (!demoAccountsEnabled()) return res.json([]);
  const rows = await query(`SELECT id, name, role FROM users WHERE is_demo = TRUE ORDER BY role, name`);
  res.json(rows);
});

router.post('/api/demo/login', async (req, res) => {
  if (!demoAccountsEnabled()) return res.status(404).json({ error: 'Demo accounts are disabled.' });
  const rows = await query('SELECT * FROM users WHERE id = $1 AND is_demo = TRUE', [String(req.body?.userId || '')]);
  if (!rows.length) return res.status(404).json({ error: 'Demo account not found.' });
  res.json(sessionResponse(rows[0]));
});

// ── Applicant sign-up: creates the account and a draft application ────────────
router.post('/api/applicants', rateLimit({ windowMs: 60 * 60 * 1000, max: 10 }), async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, { field: 'Full name', min: 2, max: 120 });
  const email = str(b.email, { field: 'Email', max: 255 }).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please enter a valid email address.');
  const password = validatePassword(b.password);
  const phone = str(b.phone, { field: 'Phone number', max: 30 });
  if (!/^\+?[\d\s-]{7,20}$/.test(phone)) throw new HttpError(400, 'Please enter a valid phone number (digits, spaces, + and - only).');
  const idNumber = str(b.idNumber, { field: 'ID or passport number', min: 4, max: 30 });
  if (!/^[A-Za-z0-9]+$/.test(idNumber)) throw new HttpError(400, 'ID or passport number may contain letters and digits only.');
  const dateOfBirth = isoDate(b.dateOfBirth, 'Date of birth');
  const age = (Date.now() - Date.parse(dateOfBirth)) / (365.25 * 86400000);
  if (age < 15 || age > 100) throw new HttpError(400, 'Please check your date of birth.');
  const address = str(b.address, { field: 'Address', max: 500, required: false });
  const studyMode = oneOf(b.studyMode || 'Full-time', STUDY_MODES, 'Study mode');
  const year = Number(b.year || 1);
  if (!Number.isInteger(year) || year < 1 || year > 6) throw new HttpError(400, 'Year of study must be between 1 and 6.');
  if (b.privacyConsent !== true) throw new HttpError(400, 'Please accept the privacy notice to continue.');
  const marketingOptIn = b.marketingOptIn === true;

  const progRows = await query('SELECT * FROM programmes WHERE id = $1 OR name = $1', [String(b.programmeId || '')]);
  const prog = progRows[0];
  if (!prog) throw new HttpError(400, 'Please choose a programme.');
  if (prog.is_open === false) throw new HttpError(400, `Applications for ${prog.name} are currently closed.`);

  if (await findUserByLogin(email)) {
    throw new HttpError(409, 'An account with this email already exists. Please sign in to continue your application.');
  }

  const userId = newId('u_');
  const hash = await bcrypt.hash(password, 10);
  const appId = `APP-${crypto.randomInt(100000, 1000000)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  // Account and draft application are created in one transaction: both are saved or neither is.
  await withTransaction(async (tx) => {
  await tx(
    `INSERT INTO users (id, name, email, personal_email, password, role, status, avatar, phone, id_number,
       date_of_birth, address, study_mode, programme, year, email_verified, marketing_opt_in, marketing_opt_in_at)
     VALUES ($1,$2,$3,$3,$4,'applicant','active',$5,$6,$7,$8,$9,$10,$11,$12,FALSE,$13,$14)`,
    [userId, name, email, hash, initialsOf(name), phone, idNumber, dateOfBirth, address, studyMode, prog.name, year,
      marketingOptIn, marketingOptIn ? new Date().toISOString() : null]
  );

  await tx(
    `INSERT INTO applications (id, name, email, personal_email, programme, programme_id, status, submitted, docs, score,
       phone, id_number, date_of_birth, address, study_mode, year, applicant_user_id, updated_at)
     VALUES ($1,$2,$3,$3,$4,$5,'draft',$6,'[]',0,$7,$8,$9,$10,$11,$12,$13, now())`,
    [appId, name, email, prog.name, prog.id, new Date().toISOString().split('T')[0], phone, idNumber, dateOfBirth,
      address, studyMode, year, userId]
  );
  });

  await audit(userId, 'applicant.account_created', 'user', userId);
  await audit(userId, 'application.created', 'application', appId, { status: 'draft', programme: prog.name });

  const u = (await query('SELECT * FROM users WHERE id = $1', [userId]))[0];
  const emailResult = await sendVerification(u);
  if (marketingOptIn) syncNewsletterSubscription(email, name, true).catch(() => {});

  res.status(201).json({ ...sessionResponse(u), applicationId: appId, verificationEmail: emailResult.status });
});

// ── Email verification & password reset ──────────────────────────────────────
router.post('/api/auth/verify-email', async (req, res) => {
  const t = await consumeToken(req.body?.token, ['verify_email']);
  if (!t) return res.status(400).json({ error: 'This verification link is invalid or has expired. Sign in and request a new one.' });
  await query('UPDATE users SET email_verified = TRUE WHERE id = $1', [t.user_id]);
  await audit(t.user_id, 'auth.email_verified', 'user', t.user_id);
  emitTo(t.user_id, 'account_updated', {});
  res.json({ success: true });
});

router.post('/api/auth/resend-verification', authenticateToken, rateLimit({ windowMs: 15 * 60 * 1000, max: 3, key: req => req.user.id }), async (req, res) => {
  const u = (await query('SELECT * FROM users WHERE id = $1', [req.user.id]))[0];
  if (u.email_verified) return res.json({ success: true, alreadyVerified: true });
  const r = await sendVerification(u);
  if (r.status !== 'sent') return res.status(502).json({ error: 'We could not send the email right now. Please try again later.' });
  res.json({ success: true });
});

router.post('/api/auth/forgot-password', rateLimit({ windowMs: 15 * 60 * 1000, max: 5 }), async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const u = email ? await findUserByLogin(email) : null;
  if (u && !u.is_demo && u.status !== 'disabled') {
    const raw = await createToken(u.id, 'reset_password');
    const t = templates.passwordReset({ name: u.name, link: appUrl(`/reset-password?token=${raw}`) });
    await queueEmail({ to: u.personal_email || u.email, toName: u.name, ...t, template: 'password_reset', sensitive: true, userId: u.id });
    await audit(u.id, 'auth.password_reset_requested', 'user', u.id);
  }
  // Same response whether or not the account exists, so emails can't be enumerated.
  res.json({ success: true, message: 'If an account exists for that email, a reset link has been sent.' });
});

router.post('/api/auth/reset-password', rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }), async (req, res) => {
  const password = validatePassword(req.body?.password);
  const t = await consumeToken(req.body?.token, ['reset_password', 'activate']);
  if (!t) return res.status(400).json({ error: 'This link is invalid or has expired. Please request a new one.' });
  await query(
    `UPDATE users SET password = $1, email_verified = TRUE, token_version = COALESCE(token_version, 0) + 1,
       status = CASE WHEN status = 'invited' THEN 'active' ELSE status END WHERE id = $2`,
    [await bcrypt.hash(password, 10), t.user_id]);
  await audit(t.user_id, t.purpose === 'activate' ? 'auth.account_activated' : 'auth.password_reset', 'user', t.user_id);
  res.json({ success: true });
});

// ── Current user & profile ───────────────────────────────────────────────────
router.get('/api/auth/me', authenticateToken, async (req, res) => {
  const u = (await query('SELECT * FROM users WHERE id = $1', [req.user.id]))[0];
  res.json(userToJson(u, u));
});

router.patch('/api/me', authenticateToken, async (req, res) => {
  const b = req.body || {};
  const u = (await query('SELECT * FROM users WHERE id = $1', [req.user.id]))[0];
  const phone = b.phone === undefined ? u.phone : str(b.phone, { field: 'Phone', max: 30, required: false });
  if (phone && !/^\+?[\d\s-]{7,20}$/.test(phone)) throw new HttpError(400, 'Please enter a valid phone number.');
  const address = b.address === undefined ? u.address : str(b.address, { field: 'Address', max: 500, required: false });
  const optIn = b.marketingOptIn === undefined ? !!u.marketing_opt_in : b.marketingOptIn === true;

  await query(
    `UPDATE users SET phone = $1, address = $2, marketing_opt_in = $3,
       marketing_opt_in_at = CASE WHEN $3 AND NOT COALESCE(marketing_opt_in, FALSE) THEN now() ELSE marketing_opt_in_at END
     WHERE id = $4`, [phone, address, optIn, u.id]);

  let newsletter = null;
  if (optIn !== !!u.marketing_opt_in) {
    newsletter = await syncNewsletterSubscription(u.personal_email || u.email, u.name, optIn);
    await audit(u.id, optIn ? 'newsletter.opted_in' : 'newsletter.opted_out', 'user', u.id, { synced: newsletter.synced });
  }
  await audit(u.id, 'profile.updated', 'user', u.id);
  const fresh = (await query('SELECT * FROM users WHERE id = $1', [u.id]))[0];
  res.json({ user: userToJson(fresh, fresh), newsletter });
});

router.post('/api/me/photo', authenticateToken, uploadOne('file'), async (req, res) => {
  const meta = await storeFile({ file: req.file, allowed: ALLOWED.photo, maxBytes: 2 * 1024 * 1024,
    ownerUserId: req.user.id, kind: 'profile_photo' });
  const old = (await query('SELECT photo_file_id FROM users WHERE id = $1', [req.user.id]))[0]?.photo_file_id;
  await query(`UPDATE users SET photo_file_id = $1 WHERE id = $2`, [meta.id, req.user.id]);
  await query(`UPDATE files SET status = 'active' WHERE id = $1`, [meta.id]);
  if (old) { const o = await getFileMeta(old); if (o) await deleteFile(o); }
  await audit(req.user.id, 'profile.photo_updated', 'user', req.user.id);
  res.status(201).json({ photoFileId: meta.id });
});

router.delete('/api/me/photo', authenticateToken, async (req, res) => {
  const old = (await query('SELECT photo_file_id FROM users WHERE id = $1', [req.user.id]))[0]?.photo_file_id;
  await query('UPDATE users SET photo_file_id = NULL WHERE id = $1', [req.user.id]);
  if (old) { const o = await getFileMeta(old); if (o) await deleteFile(o); }
  await audit(req.user.id, 'profile.photo_removed', 'user', req.user.id);
  res.json({ success: true });
});

// ── Admin: staff accounts (activated by emailed link, never a plaintext password) ──
router.post('/api/admin/users', authenticateToken, requireRole('admin'), async (req, res) => {
  const b = req.body || {};
  const name = str(b.name, { field: 'Name', min: 2, max: 120 });
  const email = str(b.email, { field: 'Email' }).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please enter a valid email address.');
  const role = oneOf(b.role, ['lecturer', 'success_officer', 'admin'], 'Role');
  const faculty = str(b.faculty, { field: 'Faculty', max: 255, required: false });
  if (await findUserByLogin(email)) throw new HttpError(409, 'A user with this email already exists.');

  const id = newId('u_');
  // Random unusable password until the person activates their account.
  const placeholder = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
  await query(
    `INSERT INTO users (id, name, email, password, role, status, avatar, faculty, email_verified)
     VALUES ($1,$2,$3,$4,$5,'invited',$6,$7,FALSE)`, [id, name, email, placeholder, role, initialsOf(name), faculty]);
  const raw = await createToken(id, 'activate');
  const t = templates.accountActivation({ name, role: role.replace('_', ' '), link: appUrl(`/reset-password?token=${raw}&activate=1`) });
  const mail = await queueEmail({ to: email, toName: name, ...t, template: 'account_activation', sensitive: true, userId: id });
  await audit(req.user.id, 'user.invited', 'user', id, { role });
  const u = (await query('SELECT * FROM users WHERE id = $1', [id]))[0];
  res.status(201).json({ user: userToJson(u, req.user), activationEmail: mail.status });
});

router.patch('/api/admin/users/:id', authenticateToken, requireRole('admin'), async (req, res) => {
  const status = oneOf(req.body?.status, ['active', 'disabled'], 'Status');
  if (req.params.id === req.user.id) throw new HttpError(400, 'You cannot change the status of your own account.');
  const rows = await query(
    `UPDATE users SET status = $1, token_version = COALESCE(token_version, 0) + CASE WHEN $1::varchar = 'disabled' THEN 1 ELSE 0 END
     WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (!rows.length) throw new HttpError(404, 'User not found.');
  await audit(req.user.id, status === 'disabled' ? 'user.disabled' : 'user.enabled', 'user', req.params.id);
  res.json(userToJson(rows[0], req.user));
});

export default router;
