import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import { query } from './db.js';
import { emitTo, newId, maskEmail } from './services.js';
dotenv.config({ quiet: true });

/**
 * Email outbox.
 *  - Every message is recorded in `email_queue` before sending, keyed by an idempotency key so a
 *    retried action never sends the same message twice.
 *  - Delivery results (sent/failed + provider error) are stored for admins to inspect and retry.
 *  - Messages with secrets (password reset / activation links) are flagged `sensitive`: their body
 *    is never stored, so they cannot be read or re-sent from the admin console.
 *
 * Drivers (MAIL_DRIVER): brevo | smtp | ethereal | memory. Default: brevo when BREVO_API_KEY is set,
 * smtp when SMTP_USER is set, otherwise the Ethereal test inbox (development only).
 */

const APP_URL = () => (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
export const appUrl = (path = '') => `${APP_URL()}${path}`;

function driverName() {
  if (process.env.MAIL_DRIVER) return process.env.MAIL_DRIVER;
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return 'smtp';
  return process.env.NODE_ENV === 'production' ? 'unconfigured' : 'ethereal';
}

function sender() {
  return {
    name: process.env.MAIL_FROM_NAME || 'UniSphere Admissions',
    email: process.env.MAIL_FROM_EMAIL || process.env.SMTP_USER || '',
  };
}

function replyTo() {
  if (!process.env.MAIL_REPLY_TO) return null;
  return { email: process.env.MAIL_REPLY_TO, name: process.env.MAIL_REPLY_TO_NAME || sender().name };
}

// In-memory capture used by the test suite (MAIL_DRIVER=memory).
export const memoryOutbox = [];

let smtpTransport = null;
async function getSmtpTransport(kind) {
  if (smtpTransport) return smtpTransport;
  if (kind === 'ethereal') {
    const acct = await nodemailer.createTestAccount();
    smtpTransport = nodemailer.createTransport({ host: 'smtp.ethereal.email', port: 587, secure: false, auth: { user: acct.user, pass: acct.pass } });
    console.log('✉️ [DEV] No email provider configured — using an Ethereal test inbox. Messages are NOT delivered to real recipients.');
  } else if (process.env.SMTP_SERVICE === 'gmail' && !process.env.SMTP_HOST) {
    smtpTransport = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
  } else {
    smtpTransport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 465,
      secure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      tls: { rejectUnauthorized: process.env.SMTP_ALLOW_SELF_SIGNED !== 'true' },
    });
  }
  return smtpTransport;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderHtml(subject, text) {
  // Escape everything, then turn bare URLs into links.
  const body = escapeHtml(text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#224b3b;font-weight:600">$1</a>');
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:620px;margin:0 auto;padding:24px;border:1px solid #e1e7dc;border-radius:12px;background:#fff">
  <div style="background:#224b3b;padding:20px;border-radius:8px;text-align:center">
    <div style="color:#fff;font-size:24px;font-weight:700">UniSphere</div>
    <div style="color:#d7ed9f;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;margin-top:4px">${escapeHtml(sender().name)}</div>
  </div>
  <h2 style="color:#17241f;font-size:18px;margin:24px 0 8px">${escapeHtml(subject)}</h2>
  <div style="white-space:pre-wrap;color:#17241f;line-height:1.6;font-size:14px">${body}</div>
  <div style="border-top:1px solid #e1e7dc;margin-top:24px;padding-top:12px;font-size:12px;color:#879187;text-align:center">
    This is a transactional message about your UniSphere account or application.
  </div>
</div>`;
}

async function deliver({ to, toName, subject, text, template }) {
  const driver = driverName();
  const html = renderHtml(subject, text);

  if (driver === 'memory') {
    memoryOutbox.push({ to, subject, text, template });
    if (process.env.MAIL_MEMORY_FAIL === 'true') throw new Error('Simulated provider failure');
    return { provider: 'memory', messageId: newId('mem-') };
  }

  if (driver === 'unconfigured') {
    throw new Error('No email provider is configured (set BREVO_API_KEY and MAIL_FROM_EMAIL).');
  }

  if (driver === 'brevo') {
    const from = sender();
    if (!process.env.BREVO_API_KEY) throw new Error('BREVO_API_KEY is not set.');
    if (!from.email) throw new Error('MAIL_FROM_EMAIL is not set (must be a sender verified in Brevo).');
    const res = await fetch(`${process.env.BREVO_API_BASE || 'https://api.brevo.com'}/v3/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: from,
        to: [{ email: to, ...(toName ? { name: toName } : {}) }],
        ...(replyTo() ? { replyTo: replyTo() } : {}),
        subject,
        textContent: text,
        htmlContent: html,
        tags: [template || 'general'],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Brevo ${res.status}: ${data.message || data.code || 'request failed'}`);
    return { provider: 'brevo', messageId: data.messageId || null };
  }

  const transport = await getSmtpTransport(driver);
  const from = sender();
  const info = await transport.sendMail({
    from: from.email ? `"${from.name}" <${from.email}>` : from.name,
    ...(replyTo() ? { replyTo: `"${replyTo().name}" <${replyTo().email}>` } : {}),
    to, subject, text, html,
  });
  const preview = nodemailer.getTestMessageUrl?.(info);
  if (preview) console.log(`✉️ [DEV] Test inbox preview: ${preview}`);
  return { provider: driver, messageId: info.messageId };
}

async function attempt(row, text) {
  try {
    const result = await deliver({ to: row.recipient, toName: row.to_name, subject: row.subject, text, template: row.template });
    await query(
      `UPDATE email_queue SET status='sent', sent_at=$1, error=NULL, provider=$2, provider_message_id=$3,
         retries = COALESCE(retries,0) + 1, last_attempt_at = now() WHERE id=$4`,
      [new Date().toISOString(), result.provider, result.messageId, row.id]
    );
    emitTo('role:admin', 'email_queue_updated', { id: row.id, status: 'sent' });
    return { id: row.id, status: 'sent' };
  } catch (err) {
    const error = String(err.message || err).slice(0, 500);
    await query(
      `UPDATE email_queue SET status='failed', error=$1, provider=$2, retries = COALESCE(retries,0) + 1, last_attempt_at = now() WHERE id=$3`,
      [error, driverName(), row.id]
    );
    console.error(`❌ [EMAIL FAILED] ${row.template || 'email'} to ${maskEmail(row.recipient)}: ${error}`);
    emitTo('role:admin', 'email_queue_updated', { id: row.id, status: 'failed' });
    return { id: row.id, status: 'failed', error };
  }
}

/**
 * Record and send a transactional email. Returns { id, status: 'sent'|'failed', duplicate? }.
 * Never throws for delivery problems — callers decide how to surface a failed status.
 */
export async function queueEmail({ to, toName, subject, text, template = 'general', idempotencyKey, sensitive = false, userId = null }) {
  if (!to) return { status: 'failed', error: 'No recipient address.' };
  const key = idempotencyKey || newId('email-');
  const rows = await query(
    `INSERT INTO email_queue (id, recipient, subject, status, template, retries, idempotency_key, category, body_text, sensitive, user_id)
     VALUES ($1,$2,$3,'sending',$4,0,$5,'transactional',$6,$7,$8)
     ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [newId('em-'), to, subject, template, key, sensitive ? null : text, sensitive, userId]
  );
  if (!rows.length) {
    const existing = await query('SELECT id, status FROM email_queue WHERE idempotency_key = $1', [key]);
    return { id: existing[0]?.id, status: existing[0]?.status, duplicate: true };
  }
  const row = { ...rows[0], to_name: toName };
  emitTo('role:admin', 'email_queue_updated', { id: row.id, status: 'sending' });
  return attempt(row, text);
}

/** Retry a failed, non-sensitive message. Atomic claim prevents two admins re-sending at once. */
export async function retryQueuedEmail(id) {
  const rows = await query(
    `UPDATE email_queue SET status='sending' WHERE id=$1 AND status='failed'
       AND COALESCE(sensitive, FALSE) = FALSE AND body_text IS NOT NULL RETURNING *`,
    [id]
  );
  if (!rows.length) {
    const r = await query('SELECT status, sensitive, body_text FROM email_queue WHERE id=$1', [id]);
    if (!r.length) return { error: 'Email record not found.', code: 404 };
    if (r[0].sensitive) return { error: 'Security emails (password links) cannot be re-sent. Ask the user to request a new link.', code: 409 };
    if (!r[0].body_text) return { error: 'This legacy record has no stored message body to re-send.', code: 409 };
    return { error: `Only failed emails can be retried (current status: ${r[0].status}).`, code: 409 };
  }
  return attempt(rows[0], rows[0].body_text);
}

/** Backwards-compatible helper used by older modules (e.g. the risk engine). */
export async function sendEmail({ to, subject, body, template, idempotencyKey }) {
  const r = await queueEmail({ to, subject, text: body, template, idempotencyKey });
  return { success: r.status === 'sent', error: r.error };
}

// ── Marketing / newsletter (Brevo contacts) — strictly opt-in and separate from transactional mail ──
export async function syncNewsletterSubscription(email, name, subscribed) {
  const listId = Number(process.env.BREVO_NEWSLETTER_LIST_ID);
  if (!process.env.BREVO_API_KEY || !listId) return { synced: false, reason: 'Newsletter list not configured' };
  const base = process.env.BREVO_API_BASE || 'https://api.brevo.com';
  const headers = { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' };
  try {
    const res = subscribed
      ? await fetch(`${base}/v3/contacts`, { method: 'POST', headers, body: JSON.stringify({ email, attributes: { FIRSTNAME: name || '' }, listIds: [listId], updateEnabled: true }) })
      : await fetch(`${base}/v3/contacts/lists/${listId}/contacts/remove`, { method: 'POST', headers, body: JSON.stringify({ emails: [email] }) });
    if (!res.ok && res.status !== 204) {
      const data = await res.json().catch(() => ({}));
      // Removing a contact that is not on the list is not an error for us.
      if (!subscribed && data.code === 'invalid_parameter') return { synced: true };
      return { synced: false, reason: `Brevo ${res.status}: ${data.message || 'request failed'}` };
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}

// ── Templates ────────────────────────────────────────────────────────────────
const sign = '\n\nKind regards,\nUniSphere Admissions Office';

export const templates = {
  verifyEmail: ({ name, link }) => ({
    subject: 'Confirm your email address',
    text: `Dear ${name},\n\nPlease confirm your email address to secure your UniSphere applicant account:\n\n${link}\n\nThis link expires in 48 hours. If you did not create an account, you can ignore this email.${sign}`,
  }),
  passwordReset: ({ name, link }) => ({
    subject: 'Reset your UniSphere password',
    text: `Dear ${name},\n\nWe received a request to reset your password. Use this link to choose a new one:\n\n${link}\n\nThe link expires in 1 hour and can be used once. If you did not request this, ignore this email — your password will not change.${sign}`,
  }),
  accountActivation: ({ name, role, link }) => ({
    subject: 'Activate your UniSphere staff account',
    text: `Dear ${name},\n\nAn account has been created for you on UniSphere (${role}). Set your password to activate it:\n\n${link}\n\nThe link expires in 72 hours.${sign}`,
  }),
  applicationReceived: ({ name, appId, programme }) => ({
    subject: `Application received — ${appId}`,
    text: `Dear ${name},\n\nThank you for applying to ${programme}. Your application reference is ${appId}.\n\nOur admissions team will review your documents. You can track the status at any time:\n\n${appUrl('/applicant')}${sign}`,
  }),
  infoRequested: ({ name, appId, message }) => ({
    subject: `Action required on your application ${appId}`,
    text: `Dear ${name},\n\nThe Admissions Office needs more information before we can continue:\n\n${message}\n\nPlease sign in to upload the requested items:\n\n${appUrl('/applicant')}${sign}`,
  }),
  documentNeedsReplacement: ({ name, appId, docLabel, note }) => ({
    subject: `Please replace a document — ${appId}`,
    text: `Dear ${name},\n\nYour ${docLabel} could not be verified${note ? `: ${note}` : '.'}\n\nPlease sign in and upload a replacement:\n\n${appUrl('/applicant')}${sign}`,
  }),
  applicationApproved: ({ name, appId, programme }) => ({
    subject: `Your application has been approved — ${appId}`,
    text: `Dear ${name},\n\nCongratulations! Your application for ${programme} has been approved.\n\nNext step: upload your registration/payment proof in the applicant portal so we can complete your registration:\n\n${appUrl('/applicant')}${sign}`,
  }),
  applicationRejected: ({ name, appId, programme, reason }) => ({
    subject: `Update on your application ${appId}`,
    text: `Dear ${name},\n\nThank you for your application for ${programme}. After careful review we are unable to offer you a place at this time.\n\nReason: ${reason}\n\nIf you have questions, please reply to this email or contact the Admissions Office.${sign}`,
  }),
  registrationConfirmed: ({ name, studentId, studentEmail, programme, moduleCount }) => ({
    subject: `Registration confirmed — Student number ${studentId}`,
    text: `Dear ${name},\n\nYour registration for ${programme} is complete.\n\nStudent number: ${studentId}\nStudent login: ${studentEmail} (you can also keep signing in with your personal email)\nModules enrolled: ${moduleCount}\n\nSign in with the password you created when you applied:\n${appUrl('/login')}\n\nForgotten it? Reset it here: ${appUrl('/forgot-password')}\n\nNext steps: check your timetable, download your module materials, and introduce yourself to your lecturers.${sign}`,
  }),
  newMessage: ({ name, appId }) => ({
    subject: `New message about your application ${appId}`,
    text: `Dear ${name},\n\nThe Admissions Office sent you a message about your application. Sign in to read it:\n\n${appUrl('/applicant')}${sign}`,
  }),
};
