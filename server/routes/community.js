import { Router } from 'express';
import { query } from '../db.js';
import { authenticateToken, requireRole, demoAccountsEnabled } from '../authMiddleware.js';
import { userToJson, lecturerStudentIds, canMessage, studentModuleIds } from '../access.js';
import { audit, notify, emitTo, newId } from '../services.js';
import { retryQueuedEmail } from '../mailer.js';
import { MAX_UPLOAD_BYTES } from '../storage.js';
import { HttpError, str } from '../http.js';

const router = Router();
const parseJson = (v, d) => (typeof v === 'string' ? JSON.parse(v) : (v ?? d));

// Public information shown on the landing / application pages.
router.get('/api/public/config', (req, res) => {
  res.json({
    admissionsEmail: process.env.ADMISSIONS_CONTACT_EMAIL || process.env.MAIL_REPLY_TO || null,
    admissionsPhone: process.env.ADMISSIONS_CONTACT_PHONE || null,
    admissionsHours: process.env.ADMISSIONS_OFFICE_HOURS || null,
    maxUploadMb: Math.round(MAX_UPLOAD_BYTES / 1024 / 1024),
    acceptedDocumentTypes: ['PDF', 'JPG', 'PNG', 'WEBP'],
    demoAccounts: demoAccountsEnabled(),
  });
});

// ── Users (scoped directory) ─────────────────────────────────────────────────
router.get('/api/users', authenticateToken, async (req, res) => {
  const me = req.user;
  let rows;
  if (me.role === 'admin') {
    rows = await query('SELECT * FROM users ORDER BY id ASC');
  } else if (me.role === 'success_officer') {
    rows = await query(`SELECT * FROM users WHERE role <> 'applicant' ORDER BY id ASC`);
  } else if (me.role === 'lecturer') {
    rows = await query(`SELECT * FROM users WHERE role IN ('admin','lecturer','success_officer') OR id = ANY($1) ORDER BY id ASC`,
      [await lecturerStudentIds(me.id)]);
  } else if (me.role === 'student') {
    const mods = await studentModuleIds(me.id);
    rows = await query(
      `SELECT * FROM users WHERE id = $1 OR role IN ('admin','success_officer')
         OR id IN (SELECT lecturer_id FROM modules WHERE id = ANY($2) AND lecturer_id IS NOT NULL) ORDER BY id ASC`,
      [me.id, mods]);
  } else {
    rows = await query('SELECT * FROM users WHERE id = $1', [me.id]);
  }
  res.json(rows.map(u => userToJson(u, me)));
});

// ── Messages (only your own conversations) ───────────────────────────────────
const msgToJson = (m) => ({ id: m.id, conversationId: m.conversation_id, fromId: m.from_id, toId: m.to_id, subject: m.subject, body: m.body, timestamp: m.timestamp, read: m.read });

router.get('/api/messages', authenticateToken, async (req, res) => {
  const rows = await query('SELECT * FROM messages WHERE from_id = $1 OR to_id = $1 ORDER BY timestamp ASC', [req.user.id]);
  res.json(rows.map(msgToJson));
});

router.post('/api/messages', authenticateToken, async (req, res) => {
  const toId = str(req.body?.toId, { field: 'Recipient' });
  const subject = str(req.body?.subject, { field: 'Subject', max: 255 });
  const body = str(req.body?.body, { field: 'Message', max: 5000 });
  if (!(await canMessage(req.user, toId))) throw new HttpError(403, 'You cannot send messages to this person.');
  const m = { id: newId('msg').slice(0, 45), conversationId: newId('conv').slice(0, 45), fromId: req.user.id, toId, subject, body, timestamp: new Date().toISOString(), read: false };
  await query(
    `INSERT INTO messages (id, conversation_id, from_id, to_id, subject, body, timestamp, read) VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE)`,
    [m.id, m.conversationId, m.fromId, m.toId, subject, body, m.timestamp]);
  await notify(toId, { title: `New message from ${req.user.name}`, body: subject });
  emitTo([toId, req.user.id], 'new_message', m);
  res.json(m);
});

// Mark a conversation as read. Only messages addressed to the current user can be changed.
router.patch('/api/messages/read', authenticateToken, async (req, res) => {
  const fromId = str(req.body?.fromId, { field: 'Conversation' });
  const rows = await query(
    'UPDATE messages SET read = TRUE WHERE to_id = $1 AND from_id = $2 AND read = FALSE RETURNING id', [req.user.id, fromId]);
  res.json({ success: true, updated: rows.map(r => r.id) });
});

// ── Notifications (only your own) ────────────────────────────────────────────
router.get('/api/notifications', authenticateToken, async (req, res) => {
  const rows = await query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY timestamp DESC LIMIT 200', [req.user.id]);
  res.json(rows.map(n => ({ id: n.id, userId: n.user_id, type: n.type, title: n.title, body: n.body, read: n.read, timestamp: n.timestamp })));
});

router.patch('/api/notifications/:id/read', authenticateToken, async (req, res) => {
  await query('UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ success: true, id: req.params.id });
});

router.patch('/api/notifications/read-all', authenticateToken, async (req, res) => {
  await query('UPDATE notifications SET read = TRUE WHERE user_id = $1', [req.user.id]);
  res.json({ success: true });
});

// ── Risk cases ───────────────────────────────────────────────────────────────
const caseToJson = (rc) => ({
  id: rc.id, studentId: rc.student_id, status: rc.status, priority: rc.priority, triggers: parseJson(rc.triggers, []),
  createdAt: rc.created_at, assignedTo: rc.assigned_to, interventions: parseJson(rc.interventions, []), nextFollowUp: rc.next_follow_up,
});

router.get('/api/risk-cases', authenticateToken, async (req, res) => {
  const me = req.user;
  let rows;
  if (me.role === 'admin' || me.role === 'success_officer') rows = await query('SELECT * FROM risk_cases');
  else if (me.role === 'lecturer') rows = await query('SELECT * FROM risk_cases WHERE student_id = ANY($1)', [await lecturerStudentIds(me.id)]);
  else if (me.role === 'student') rows = await query('SELECT * FROM risk_cases WHERE student_id = $1', [me.id]);
  else rows = [];
  // Students see their own case status but not staff intervention notes.
  res.json(rows.map(r => (me.role === 'student' ? { ...caseToJson(r), interventions: [] } : caseToJson(r))));
});

router.post('/api/risk-cases/:id/interventions', authenticateToken, requireRole('success_officer', 'lecturer', 'admin'), async (req, res) => {
  const action = str(req.body?.action, { field: 'Action', max: 2000 });
  const rc = (await query('SELECT * FROM risk_cases WHERE id = $1', [req.params.id]))[0];
  if (!rc) throw new HttpError(404, 'Case not found.');
  if (req.user.role === 'lecturer' && !(await lecturerStudentIds(req.user.id)).includes(rc.student_id)) {
    throw new HttpError(404, 'Case not found.');
  }
  const intervention = { id: newId('i'), date: new Date().toISOString().split('T')[0], action, by: req.user.id, outcome: 'Pending response' };
  // Append atomically in SQL so two staff adding notes at once don't overwrite each other.
  await query(`UPDATE risk_cases SET interventions = COALESCE(interventions, '[]'::jsonb) || $1::jsonb WHERE id = $2`,
    [JSON.stringify([intervention]), rc.id]);
  await audit(req.user.id, 'risk_case.intervention_added', 'risk_case', rc.id, { studentId: rc.student_id });
  emitTo(['role:success_officer', 'role:admin'], 'intervention_added', { caseId: rc.id, intervention });
  res.json(intervention);
});

// ── Email console (admin) ────────────────────────────────────────────────────
router.get('/api/email-queue', authenticateToken, requireRole('admin'), async (req, res) => {
  const rows = await query('SELECT * FROM email_queue ORDER BY COALESCE(created_at, now()) DESC, id DESC LIMIT 500');
  res.json(rows.map(e => ({
    id: e.id, to: e.recipient, subject: e.subject, status: e.status, sentAt: e.sent_at, template: e.template,
    error: e.error, retries: e.retries, provider: e.provider, category: e.category || 'transactional',
    lastAttemptAt: e.last_attempt_at, createdAt: e.created_at, sensitive: !!e.sensitive,
    canRetry: e.status === 'failed' && !e.sensitive && !!e.body_text,
  })));
});

router.post('/api/email-queue/:id/retry', authenticateToken, requireRole('admin'), async (req, res) => {
  const r = await retryQueuedEmail(req.params.id);
  if (r.error && r.code) throw new HttpError(r.code, r.error);
  await audit(req.user.id, 'email.retried', 'email', req.params.id, { result: r.status });
  res.json({ success: r.status === 'sent', delivered: r.status === 'sent', status: r.status, error: r.error || null });
});

router.get('/api/email-config', authenticateToken, requireRole('admin'), (req, res) => {
  const driver = process.env.MAIL_DRIVER || (process.env.BREVO_API_KEY ? 'brevo' : (process.env.SMTP_USER ? 'smtp' : 'test inbox (development)'));
  res.json({
    driver,
    fromName: process.env.MAIL_FROM_NAME || 'UniSphere Admissions',
    fromEmail: process.env.MAIL_FROM_EMAIL || process.env.SMTP_USER || null,
    replyTo: process.env.MAIL_REPLY_TO || null,
    newsletterListConfigured: !!process.env.BREVO_NEWSLETTER_LIST_ID,
  });
});

// ── Audit log (admin, read-only) ─────────────────────────────────────────────
router.get('/api/audit', authenticateToken, requireRole('admin'), async (req, res) => {
  const params = [];
  let where = 'WHERE 1=1';
  if (req.query.entityType) { params.push(String(req.query.entityType)); where += ` AND a.entity_type = $${params.length}`; }
  if (req.query.entityId) { params.push(String(req.query.entityId)); where += ` AND a.entity_id = $${params.length}`; }
  const rows = await query(
    `SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
     ${where} ORDER BY a.created_at DESC LIMIT 500`, params);
  res.json(rows.map(r => ({ id: r.id, action: r.action, entityType: r.entity_type, entityId: r.entity_id,
    details: parseJson(r.details, {}), actor: r.actor_name || 'System', actorId: r.actor_id, timestamp: r.created_at })));
});

export default router;
