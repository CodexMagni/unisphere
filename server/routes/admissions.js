import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { query, withTransaction } from '../db.js';
import { authenticateToken, requireRole } from '../authMiddleware.js';
import { audit, notify, emitTo, newId } from '../services.js';
import { queueEmail, templates, appUrl } from '../mailer.js';
import { createToken } from '../tokens.js';
import { storeFile, ALLOWED, getFileMeta, readFileBytes, deleteFile, fileToJson, sniffMime } from '../storage.js';
import { HttpError, str, oneOf, uploadOne } from '../http.js';
import { canManageModule, isEnrolled, enrolmentId } from '../access.js';

const router = Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DOC_TYPES = {
  id_document: 'ID or passport copy',
  academic_record: 'Academic record / matric certificate',
  proof_of_address: 'Proof of address',
  payment_proof: 'Registration / payment proof',
  other: 'Supporting document',
};
const REQUIRED_TO_SUBMIT = ['id_document', 'academic_record'];
const requirePaymentProof = () => process.env.REQUIRE_PAYMENT_PROOF !== 'false';

// Applicant may upload / edit while the application is in one of these states.
const APPLICANT_EDITABLE = ['draft', 'submitted', 'under_review', 'info_required', 'approved'];
const OPEN_STATUSES = ['draft', 'submitted', 'under_review', 'info_required', 'approved', 'registering'];

const TRANSITIONS = {
  start_review: { from: ['submitted'], to: 'under_review' },
  request_info: { from: ['submitted', 'under_review', 'approved'], to: 'info_required' },
  approve: { from: ['submitted', 'under_review'], to: 'approved' },
  reject: { from: ['submitted', 'under_review', 'info_required', 'approved'], to: 'rejected' },
};

const parseJson = (v, d) => (typeof v === 'string' ? JSON.parse(v) : (v ?? d));

async function loadApplication(id) {
  return (await query('SELECT * FROM applications WHERE id = $1', [id]))[0] || null;
}

/** Load an application the user may see, or throw 404 (existence is not revealed to others). */
async function applicationFor(user, id) {
  const app = await loadApplication(id);
  if (!app) throw new HttpError(404, 'Application not found.');
  if (user.role === 'admin') return app;
  if (app.applicant_user_id && app.applicant_user_id === user.id) return app;
  throw new HttpError(404, 'Application not found.');
}

async function activeFiles(appId) {
  return query(`SELECT * FROM files WHERE application_id = $1 AND deleted_at IS NULL AND status <> 'replaced'
                ORDER BY created_at ASC`, [appId]);
}

function appToJson(a, { files = null, isStaff = false } = {}) {
  const out = {
    id: a.id,
    name: a.name,
    email: a.personal_email || a.email,
    personalEmail: a.personal_email || a.email,
    programme: a.programme,
    programmeId: a.programme_id,
    status: a.status,
    submitted: a.submitted,
    submittedAt: a.submitted_at,
    updatedAt: a.updated_at,
    studyMode: a.study_mode || 'Full-time',
    year: a.year || 1,
    phone: a.phone,
    studentId: a.student_id,
    studentEmail: a.student_email,
    decisionReason: a.status === 'rejected' ? a.decision_reason : (isStaff ? a.decision_reason : null),
    applicantUserId: a.applicant_user_id,
    // Legacy uploads are listed by name only; their bytes are served via /api/files after import.
    docs: parseJson(a.docs, []).map(d => (typeof d === 'object' ? { name: d.name } : { name: d })),
  };
  if (isStaff) Object.assign(out, { idNumber: a.id_number, dateOfBirth: a.date_of_birth, address: a.address, decidedBy: a.decided_by, decidedAt: a.decided_at });
  if (files) out.files = files.map(fileToJson);
  return out;
}

async function timeline(appId) {
  const rows = await query(
    `SELECT action, details, created_at FROM audit_log WHERE entity_type = 'application' AND entity_id = $1
       AND action IN ('application.created','application.submitted','application.status_changed','application.registered')
     ORDER BY created_at ASC`, [appId]);
  return rows.map(r => ({ action: r.action, status: parseJson(r.details, {}).to || parseJson(r.details, {}).status, at: r.created_at }));
}

async function applicantContact(app) {
  return { to: app.personal_email || app.email, toName: app.name, userId: app.applicant_user_id };
}

async function notifyApplicant(app, { title, body, type = 'info' }) {
  if (app.applicant_user_id) await notify(app.applicant_user_id, { type, title, body });
  emitTo([app.applicant_user_id, 'role:admin'], 'application_updated', { id: app.id });
}

// ── Listing & detail ─────────────────────────────────────────────────────────
router.get('/api/applications', authenticateToken, async (req, res) => {
  if (req.user.role === 'admin') {
    const rows = await query('SELECT * FROM applications ORDER BY COALESCE(submitted_at, updated_at) DESC NULLS LAST, submitted DESC');
    const counts = await query(
      `SELECT application_id, status, COUNT(*)::int AS n FROM files
       WHERE application_id IS NOT NULL AND deleted_at IS NULL AND status <> 'replaced' GROUP BY application_id, status`);
    const byApp = {};
    for (const c of counts) (byApp[c.application_id] ||= {})[c.status] = c.n;
    return res.json(rows.map(a => ({ ...appToJson(a, { isStaff: true }), fileCounts: byApp[a.id] || {} })));
  }
  const rows = await query('SELECT * FROM applications WHERE applicant_user_id = $1 ORDER BY updated_at DESC', [req.user.id]);
  res.json(rows.map(a => appToJson(a)));
});

router.get('/api/applications/mine', authenticateToken, async (req, res) => {
  const rows = await query('SELECT * FROM applications WHERE applicant_user_id = $1 ORDER BY updated_at DESC NULLS LAST LIMIT 1', [req.user.id]);
  if (!rows.length) return res.json({ application: null });
  const app = rows[0];
  const notes = await query(
    `SELECT n.id, n.body, n.created_at, n.author_id, u.name AS author_name, u.role AS author_role
     FROM application_notes n LEFT JOIN users u ON u.id = n.author_id
     WHERE n.application_id = $1 AND n.visibility = 'applicant' ORDER BY n.created_at ASC`, [app.id]);
  res.json({
    application: appToJson(app, { files: await activeFiles(app.id) }),
    messages: notes.map(n => ({ id: n.id, body: n.body, at: n.created_at, fromApplicant: n.author_id === req.user.id, authorName: n.author_id === req.user.id ? 'You' : 'Admissions Office' })),
    timeline: await timeline(app.id),
    docTypes: DOC_TYPES,
    requiredToSubmit: REQUIRED_TO_SUBMIT,
    paymentProofRequired: requirePaymentProof(),
  });
});

router.get('/api/applications/:id', authenticateToken, async (req, res) => {
  const app = await applicationFor(req.user, req.params.id);
  const isStaff = req.user.role === 'admin';
  const notes = await query(
    `SELECT n.*, u.name AS author_name FROM application_notes n LEFT JOIN users u ON u.id = n.author_id
     WHERE n.application_id = $1 ${isStaff ? '' : "AND n.visibility = 'applicant'"} ORDER BY n.created_at ASC`, [app.id]);
  const history = isStaff ? await query(
    `SELECT a.action, a.details, a.created_at, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
     WHERE (a.entity_type = 'application' AND a.entity_id = $1)
        OR (a.entity_type = 'file' AND a.details->>'applicationId' = $1)
     ORDER BY a.created_at DESC LIMIT 200`, [app.id]) : [];
  const files = await query(
    `SELECT f.*, u.name AS reviewer_name FROM files f LEFT JOIN users u ON u.id = f.reviewed_by
     WHERE f.application_id = $1 AND f.deleted_at IS NULL ORDER BY f.created_at ASC`, [app.id]);
  res.json({
    application: appToJson(app, { isStaff }),
    files: files.map(f => ({ ...fileToJson(f), reviewerName: isStaff ? f.reviewer_name : undefined })),
    notes: notes.map(n => ({ id: n.id, body: n.body, visibility: n.visibility, at: n.created_at, authorName: n.author_name, authorId: n.author_id })),
    history: history.map(h => ({ action: h.action, details: parseJson(h.details, {}), at: h.created_at, actor: h.actor_name || 'System' })),
    docTypes: DOC_TYPES,
  });
});

// ── Documents ────────────────────────────────────────────────────────────────
router.post('/api/applications/:id/files', authenticateToken, uploadOne('file'), async (req, res) => {
  const app = await applicationFor(req.user, req.params.id);
  const isStaff = req.user.role === 'admin';
  if (!isStaff && !APPLICANT_EDITABLE.includes(app.status)) {
    throw new HttpError(409, 'Documents can no longer be changed for this application.');
  }
  const docType = oneOf(req.body?.docType, Object.keys(DOC_TYPES), 'Document type');
  const count = await query(`SELECT COUNT(*)::int AS n FROM files WHERE application_id = $1 AND deleted_at IS NULL AND status <> 'replaced'`, [app.id]);
  if (count[0].n >= 15) throw new HttpError(409, 'This application already has the maximum number of documents.');

  const meta = await storeFile({ file: req.file, allowed: ALLOWED.document, ownerUserId: app.applicant_user_id || req.user.id,
    kind: 'application_document', docType, applicationId: app.id });

  // A new upload of the same type supersedes any copy that staff asked to be replaced.
  await query(
    `UPDATE files SET status = 'replaced' WHERE application_id = $1 AND doc_type = $2 AND id <> $3
       AND status = 'needs_replacement' AND deleted_at IS NULL`, [app.id, docType, meta.id]);
  await query('UPDATE applications SET updated_at = now() WHERE id = $1', [app.id]);
  await audit(req.user.id, 'file.uploaded', 'file', meta.id, { applicationId: app.id, docType, size: meta.size_bytes });
  emitTo('role:admin', 'application_updated', { id: app.id });
  res.status(201).json({ file: fileToJson(meta) });
});

router.patch('/api/files/:id/review', authenticateToken, requireRole('admin'), async (req, res) => {
  const meta = await getFileMeta(req.params.id);
  if (!meta || meta.kind !== 'application_document') throw new HttpError(404, 'Document not found.');
  const decision = oneOf(req.body?.decision, ['verified', 'needs_replacement'], 'Decision');
  const note = str(req.body?.note, { field: 'Note', max: 1000, required: decision === 'needs_replacement' });
  const rows = await query(
    `UPDATE files SET status = $1, review_note = $2, reviewed_by = $3, reviewed_at = now()
     WHERE id = $4 AND deleted_at IS NULL AND status IN ('pending','verified','needs_replacement') RETURNING *`,
    [decision, note, req.user.id, meta.id]);
  if (!rows.length) throw new HttpError(409, 'This document has been replaced or removed.');
  await audit(req.user.id, `file.${decision}`, 'file', meta.id, { applicationId: meta.application_id, docType: meta.doc_type, note });

  const app = await loadApplication(meta.application_id);
  if (decision === 'needs_replacement' && app) {
    const docLabel = DOC_TYPES[meta.doc_type] || 'document';
    await notifyApplicant(app, { type: 'warning', title: 'Please replace a document', body: `${docLabel}: ${note}` });
    const t = templates.documentNeedsReplacement({ name: app.name, appId: app.id, docLabel, note });
    await queueEmail({ ...(await applicantContact(app)), ...t, template: 'document_replacement',
      idempotencyKey: `file:${meta.id}:needs_replacement:${new Date(rows[0].reviewed_at).toISOString()}` });
  } else if (app) {
    emitTo([app.applicant_user_id, 'role:admin'], 'application_updated', { id: app.id });
  }
  res.json({ file: fileToJson(rows[0]) });
});

// ── Submission & messages ────────────────────────────────────────────────────
router.post('/api/applications/:id/submit', authenticateToken, async (req, res) => {
  const app = await applicationFor(req.user, req.params.id);
  if (app.applicant_user_id !== req.user.id) throw new HttpError(403, 'Only the applicant can submit this application.');
  if (!['draft', 'info_required'].includes(app.status)) {
    return res.json({ application: appToJson(app), alreadySubmitted: true });
  }
  const files = await activeFiles(app.id);
  const missing = REQUIRED_TO_SUBMIT.filter(t => !files.some(f => f.doc_type === t && f.status !== 'needs_replacement'));
  if (missing.length) {
    throw new HttpError(400, `Please upload: ${missing.map(t => DOC_TYPES[t]).join(', ')}.`);
  }
  const rows = await query(
    `UPDATE applications SET status = 'submitted', submitted_at = COALESCE(submitted_at, now()), submitted = $2, updated_at = now()
     WHERE id = $1 AND status IN ('draft','info_required') RETURNING *`, [app.id, new Date().toISOString().split('T')[0]]);
  if (!rows.length) return res.json({ application: appToJson(await loadApplication(app.id)), alreadySubmitted: true });
  const updated = rows[0];
  const firstSubmission = app.status === 'draft';
  await audit(req.user.id, 'application.submitted', 'application', app.id, { from: app.status, to: 'submitted' });

  let receipt = null;
  if (firstSubmission) {
    const t = templates.applicationReceived({ name: app.name, appId: app.id, programme: app.programme });
    receipt = await queueEmail({ ...(await applicantContact(app)), ...t, template: 'application_received', idempotencyKey: `app:${app.id}:received` });
  }
  await notifyApplicant(updated, { title: firstSubmission ? 'Application submitted' : 'Application re-submitted', body: `Your application ${app.id} is with the Admissions Office.` });
  emitTo('role:admin', 'new_application_submitted', appToJson(updated, { isStaff: true }));
  res.json({ application: appToJson(updated, { files: await activeFiles(app.id) }), receiptEmail: receipt?.status || null });
});

router.post('/api/applications/:id/notes', authenticateToken, async (req, res) => {
  const app = await applicationFor(req.user, req.params.id);
  const isStaff = req.user.role === 'admin';
  const body = str(req.body?.body, { field: 'Message', max: 4000 });
  const visibility = isStaff ? oneOf(req.body?.visibility || 'internal', ['internal', 'applicant'], 'Visibility') : 'applicant';
  const id = newId('note-');
  await query(`INSERT INTO application_notes (id, application_id, author_id, visibility, body) VALUES ($1,$2,$3,$4,$5)`,
    [id, app.id, req.user.id, visibility, body]);
  await audit(req.user.id, visibility === 'internal' ? 'application.internal_note' : 'application.message', 'application', app.id, { noteId: id });

  let emailStatus = null;
  if (isStaff && visibility === 'applicant') {
    await notifyApplicant(app, { title: 'New message from Admissions', body: body.slice(0, 140) });
    const t = templates.newMessage({ name: app.name, appId: app.id });
    emailStatus = (await queueEmail({ ...(await applicantContact(app)), ...t, template: 'application_message', idempotencyKey: `note:${id}` })).status;
  } else if (!isStaff) {
    emitTo('role:admin', 'application_updated', { id: app.id });
  }
  res.status(201).json({ note: { id, body, visibility, at: new Date().toISOString() }, emailStatus });
});

// ── Staff decisions ──────────────────────────────────────────────────────────
router.post('/api/applications/:id/decision', authenticateToken, requireRole('admin'), async (req, res) => {
  const action = oneOf(req.body?.action, Object.keys(TRANSITIONS), 'Action');
  const { from, to } = TRANSITIONS[action];
  const app = await applicationFor(req.user, req.params.id);
  const reason = str(req.body?.reason, { field: action === 'reject' ? 'Reason' : 'Message', max: 2000,
    required: action === 'reject' || action === 'request_info' });

  if (action === 'approve') {
    const files = await activeFiles(app.id);
    const unverified = REQUIRED_TO_SUBMIT.filter(t => !files.some(f => f.doc_type === t && f.status === 'verified'));
    if (unverified.length) throw new HttpError(400, `Verify these documents before approving: ${unverified.map(t => DOC_TYPES[t]).join(', ')}.`);
  }

  const rows = await query(
    `UPDATE applications SET status = $1::varchar, updated_at = now(),
       decided_by = CASE WHEN $1::varchar IN ('approved','rejected') THEN $3::varchar ELSE decided_by END,
       decided_at = CASE WHEN $1::varchar IN ('approved','rejected') THEN now() ELSE decided_at END,
       decision_reason = CASE WHEN $1::varchar = 'rejected' THEN $4::text ELSE decision_reason END
     WHERE id = $2 AND status = ANY($5) RETURNING *`,
    [to, app.id, req.user.id, reason, from]);
  if (!rows.length) {
    const current = await loadApplication(app.id);
    throw new HttpError(409, `This application is now "${current.status.replace('_', ' ')}", so it can't be changed that way. Refresh to see the latest.`);
  }
  const updated = rows[0];
  await audit(req.user.id, 'application.status_changed', 'application', app.id, { from: app.status, to, reason: reason || undefined });

  const stamp = new Date(updated.updated_at).toISOString();
  const contact = await applicantContact(app);
  let mail = null;
  if (action === 'request_info') {
    const noteId = newId('note-');
    await query(`INSERT INTO application_notes (id, application_id, author_id, visibility, body) VALUES ($1,$2,$3,'applicant',$4)`,
      [noteId, app.id, req.user.id, reason]);
    await notifyApplicant(updated, { type: 'warning', title: 'More information required', body: reason.slice(0, 140) });
    mail = await queueEmail({ ...contact, ...templates.infoRequested({ name: app.name, appId: app.id, message: reason }), template: 'info_requested', idempotencyKey: `app:${app.id}:${to}:${stamp}` });
  } else if (action === 'approve') {
    await notifyApplicant(updated, { type: 'success', title: 'Application approved', body: 'Upload your registration/payment proof to complete registration.' });
    mail = await queueEmail({ ...contact, ...templates.applicationApproved({ name: app.name, appId: app.id, programme: app.programme }), template: 'application_approved', idempotencyKey: `app:${app.id}:${to}:${stamp}` });
  } else if (action === 'reject') {
    await notifyApplicant(updated, { type: 'danger', title: 'Application outcome', body: 'A decision has been made on your application.' });
    mail = await queueEmail({ ...contact, ...templates.applicationRejected({ name: app.name, appId: app.id, programme: app.programme, reason }), template: 'application_rejected', idempotencyKey: `app:${app.id}:${to}:${stamp}` });
  } else {
    await notifyApplicant(updated, { title: 'Application under review', body: 'An admissions officer is reviewing your application.' });
  }
  res.json({ application: appToJson(updated, { isStaff: true }), emailStatus: mail?.status || null });
});

/**
 * Official registration. Creates the student record (by upgrading the applicant account) and
 * enrolments exactly once. An atomic claim (approved -> registering) stops concurrent or retried
 * requests from doing the work twice; every step is idempotent so a failed attempt can be retried.
 */
router.post('/api/applications/:id/register', authenticateToken, requireRole('admin'), async (req, res) => {
  const app = await applicationFor(req.user, req.params.id);
  if (app.status === 'registered') {
    return res.json({ alreadyRegistered: true, application: appToJson(app, { isStaff: true }) });
  }
  if (requirePaymentProof()) {
    const proof = await query(`SELECT 1 FROM files WHERE application_id = $1 AND doc_type = 'payment_proof' AND status = 'verified' AND deleted_at IS NULL`, [app.id]);
    if (!proof.length) throw new HttpError(400, 'Verify the registration/payment proof before completing registration.');
  }
  const claimed = await query(
    `UPDATE applications SET status = 'registering', updated_at = now()
     WHERE id = $1 AND (status = 'approved' OR (status = 'registering' AND updated_at < now() - interval '5 minutes'))
     RETURNING *`, [app.id]);
  if (!claimed.length) {
    const current = await loadApplication(app.id);
    if (current.status === 'registered') return res.json({ alreadyRegistered: true, application: appToJson(current, { isStaff: true }) });
    throw new HttpError(409, current.status === 'registering'
      ? 'Registration is already in progress for this application.'
      : 'Only approved applications can be registered.');
  }
  const a = claimed[0];

  try {
    // 1. Student number (kept on the application so a retry reuses it).
    let studentId = a.student_id;
    let studentEmail = a.student_email;
    if (!studentId) {
      const n = (await query(`SELECT nextval('student_number_seq') AS n`))[0].n;
      studentId = `ST-${n}`;
      studentEmail = `st${n}@${process.env.STUDENT_EMAIL_DOMAIN || 'unisphere.com'}`;
      await query('UPDATE applications SET student_id = $1, student_email = $2 WHERE id = $3', [studentId, studentEmail, a.id]);
    }

    const prog = (await query('SELECT * FROM programmes WHERE id = $1 OR name = $2 LIMIT 1', [a.programme_id || '', a.programme]))[0];
    let modules = prog ? await query('SELECT id FROM modules WHERE programme_id = $1 AND year = $2', [prog.id, a.year || 1]) : [];
    if (!modules.length && prog) modules = await query('SELECT id FROM modules WHERE programme_id = $1', [prog.id]);
    const moduleIds = modules.map(m => m.id);

    // 2. Student record: upgrade the applicant's own account (or create one for legacy applications).
    let userId = a.applicant_user_id || a.user_id;
    let needsActivation = false;
    if (!userId) {
      userId = newId('u_');
      needsActivation = !a.password_hash;
      const pw = a.password_hash || await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      await query(
        `INSERT INTO users (id, name, email, personal_email, password, role, status, avatar)
         VALUES ($1,$2,$3,$3,$4,'applicant','active',$5) ON CONFLICT DO NOTHING`,
        [userId, a.name, (a.personal_email || a.email).toLowerCase(), pw, a.name.slice(0, 2).toUpperCase()]);
      await query('UPDATE applications SET applicant_user_id = $1 WHERE id = $2', [userId, a.id]);
    }
    // Student record, enrolments and the application status are committed together (all or nothing).
    const done = await withTransaction(async (tx) => {
      const upgraded = await tx(
        `UPDATE users SET role = 'student', status = 'active', student_id = $2, student_email = $3, programme = $4,
           faculty = $5, year = $6, study_mode = $7, phone = COALESCE(phone, $8), id_number = COALESCE(id_number, $9),
           date_of_birth = COALESCE(date_of_birth, $10), address = COALESCE(address, $11), modules = $12
         WHERE id = $1 AND role IN ('applicant','student') RETURNING id`,
        [userId, studentId, studentEmail, prog?.name || a.programme, prog?.faculty || null, a.year || 1, a.study_mode || 'Full-time',
          a.phone, a.id_number, a.date_of_birth, a.address, JSON.stringify(moduleIds)]);
      if (!upgraded.length) throw new HttpError(409, 'The applicant account could not be converted to a student account (it may belong to staff).');
      for (const modId of moduleIds) {
        await tx(`INSERT INTO enrolments (id, student_id, module_id, status) VALUES ($1,$2,$3,'active')
                  ON CONFLICT (student_id, module_id) DO NOTHING`, [enrolmentId(userId, modId), userId, modId]);
      }
      if (moduleIds.length) {
        await tx(`UPDATE modules SET enrolled = (SELECT COUNT(*) FROM enrolments e WHERE e.module_id = modules.id AND e.status = 'active') WHERE id = ANY($1)`, [moduleIds]);
      }
      return (await tx(
        `UPDATE applications SET status = 'registered', user_id = $2, updated_at = now() WHERE id = $1 AND status = 'registering' RETURNING *`,
        [a.id, userId]))[0];
    });
    if (!done) throw new HttpError(409, 'Registration was interrupted. Please try again.');
    await audit(req.user.id, 'application.registered', 'application', a.id, { to: 'registered', studentId, modules: moduleIds.length });
    await audit(req.user.id, 'enrolment.created', 'user', userId, { applicationId: a.id, moduleIds });

    // 5. Confirmation — no password is ever sent. Legacy accounts without a password get a set-password link.
    const contact = { to: a.personal_email || a.email, toName: a.name, userId };
    const t = templates.registrationConfirmed({ name: a.name, studentId, studentEmail, programme: prog?.name || a.programme, moduleCount: moduleIds.length });
    const mail = await queueEmail({ ...contact, ...t, template: 'registration_confirmed', idempotencyKey: `app:${a.id}:registered` });
    if (needsActivation) {
      const raw = await createToken(userId, 'activate');
      const act = templates.passwordReset({ name: a.name, link: appUrl(`/reset-password?token=${raw}&activate=1`) });
      await queueEmail({ ...contact, ...act, template: 'account_activation', sensitive: true });
    }
    await notify(userId, { type: 'success', title: 'Registration complete', body: `Welcome! Your student number is ${studentId}.` });
    emitTo(userId, 'account_updated', {});
    emitTo('role:admin', 'application_updated', { id: a.id });
    emitTo('role:admin', 'new_student_registered', { id: userId, name: a.name, studentId, programme: prog?.name || a.programme });

    res.json({ application: appToJson(done, { isStaff: true }), studentId, studentEmail, moduleCount: moduleIds.length, emailStatus: mail.status });
  } catch (err) {
    // Release the claim so the registration can be retried safely.
    await query(`UPDATE applications SET status = 'approved' WHERE id = $1 AND status = 'registering'`, [a.id]).catch(() => {});
    throw err;
  }
});

// ── File access (all private files go through here) ─────────────────────────
async function canAccessFile(user, f) {
  if (user.role === 'admin') return true;
  switch (f.kind) {
    case 'application_document': {
      const app = f.application_id ? await loadApplication(f.application_id) : null;
      return !!app && app.applicant_user_id === user.id;
    }
    case 'profile_photo':
      return f.owner_user_id === user.id || ['lecturer', 'success_officer'].includes(user.role);
    case 'course_material': {
      if (await canManageModule(user, f.module_id)) return true;
      const m = await query(`SELECT 1 FROM course_materials WHERE file_id = $1 AND status = 'published'`, [f.id]);
      return m.length > 0 && user.role === 'student' && await isEnrolled(user.id, f.module_id);
    }
    case 'student_record':
      return f.owner_user_id === user.id;
    case 'submission':
      return f.owner_user_id === user.id || await canManageModule(user, f.module_id);
    default:
      return false;
  }
}

router.get('/api/files/:id/content', authenticateToken, async (req, res) => {
  const f = await getFileMeta(req.params.id);
  if (!f || !(await canAccessFile(req.user, f))) throw new HttpError(404, 'File not found.');
  const bytes = await readFileBytes(f);
  if (!bytes) throw new HttpError(410, 'This file is no longer available.');
  if (f.kind === 'application_document' && req.user.role === 'admin') {
    // Staff access to applicant documents is recorded for privacy accountability.
    await audit(req.user.id, 'file.accessed', 'file', f.id, { applicationId: f.application_id });
  }
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';
  res.set({
    'Content-Type': f.mime_type,
    'Content-Length': String(bytes.length),
    'Content-Disposition': `${disposition}; filename="${encodeURIComponent(f.original_name)}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
  });
  res.send(bytes);
});

router.delete('/api/files/:id', authenticateToken, async (req, res) => {
  const f = await getFileMeta(req.params.id);
  if (!f || !(await canAccessFile(req.user, f))) throw new HttpError(404, 'File not found.');
  if (f.kind === 'application_document' && req.user.role !== 'admin') {
    const app = await loadApplication(f.application_id);
    if (!APPLICANT_EDITABLE.includes(app.status) || f.status === 'verified') {
      throw new HttpError(409, 'Verified documents can only be removed by the Admissions Office.');
    }
  } else if (f.kind === 'course_material' && !(await canManageModule(req.user, f.module_id))) {
    throw new HttpError(403, 'You can only remove materials from your own modules.');
  } else if (f.kind === 'submission') {
    throw new HttpError(409, 'Submissions are replaced by submitting again, not deleted.');
  } else if (f.kind === 'profile_photo' && f.owner_user_id !== req.user.id && req.user.role !== 'admin') {
    throw new HttpError(403, 'You can only remove your own photo.');
  }
  await deleteFile(f);
  if (f.kind === 'course_material') await query('UPDATE course_materials SET file_id = NULL WHERE file_id = $1', [f.id]);
  await audit(req.user.id, 'file.deleted', 'file', f.id, { applicationId: f.application_id, kind: f.kind, docType: f.doc_type });
  if (f.application_id) emitTo('role:admin', 'application_updated', { id: f.application_id });
  res.json({ success: true });
});

// ── Retention ────────────────────────────────────────────────────────────────
export const retentionDays = () => Number(process.env.RETENTION_REJECTED_DAYS || 365);

/** Permanently remove document bytes for applications rejected longer than the retention period. */
export async function runRetention(actorId = null) {
  const files = await query(
    `SELECT f.* FROM files f JOIN applications a ON a.id = f.application_id
     WHERE f.deleted_at IS NULL AND a.status = 'rejected' AND a.decided_at < now() - ($1 || ' days')::interval`,
    [String(retentionDays())]);
  for (const f of files) {
    await deleteFile(f);
    await audit(actorId, 'file.purged_retention', 'file', f.id, { applicationId: f.application_id });
  }
  return { purged: files.length };
}

router.get('/api/admin/retention', authenticateToken, requireRole('admin'), async (req, res) => {
  const eligible = await query(
    `SELECT COUNT(*)::int AS n FROM files f JOIN applications a ON a.id = f.application_id
     WHERE f.deleted_at IS NULL AND a.status = 'rejected' AND a.decided_at < now() - ($1 || ' days')::interval`,
    [String(retentionDays())]);
  res.json({ rejectedRetentionDays: retentionDays(), eligibleFiles: eligible[0].n });
});

router.post('/api/admin/retention/run', authenticateToken, requireRole('admin'), async (req, res) => {
  const r = await runRetention(req.user.id);
  await audit(req.user.id, 'retention.run', 'system', null, r);
  res.json(r);
});

// ── One-time import of legacy public uploads into private storage ────────────
async function importDocList({ docs, dir, ownerUserId, applicationId, kind, ref }) {
  let imported = 0;
  for (const d of docs) {
    if (typeof d !== 'object' || !d.filename) continue;
    let buffer;
    try { buffer = await fs.readFile(path.join(dir, path.basename(d.filename))); } catch { continue; }
    if (!sniffMime(buffer)) continue;
    // Already imported for this owner? (matched by content hash, so restarts never duplicate files)
    const sha = crypto.createHash('sha256').update(buffer).digest('hex');
    const done = await query('SELECT 1 FROM files WHERE owner_user_id = $1 AND sha256 = $2 AND deleted_at IS NULL LIMIT 1', [ownerUserId, sha]);
    if (done.length) continue;
    const key = `${ref}/${d.filename}`.slice(-80);
    const meta = await storeFile({ file: { buffer, size: buffer.length, originalname: d.name || d.filename },
      allowed: ALLOWED.material, maxBytes: 50 * 1024 * 1024, ownerUserId, kind, docType: 'other', applicationId });
    await audit(null, 'file.legacy_imported', 'legacy_upload', key, { fileId: meta.id, applicationId, ownerUserId });
    imported++;
  }
  return imported;
}

export async function importLegacyUploads() {
  const dir = path.join(__dirname, '..', '..', 'uploads');
  let imported = 0;
  const apps = await query(`SELECT id, applicant_user_id, docs FROM applications WHERE docs::text LIKE '%filename%'`);
  for (const app of apps) {
    imported += await importDocList({ docs: parseJson(app.docs, []), dir, ownerUserId: app.applicant_user_id || `legacy:${app.id}`,
      applicationId: app.id, kind: 'application_document', ref: app.id });
  }
  // Documents copied onto student records by the old approval flow.
  const users = await query(`SELECT id, documents FROM users WHERE documents::text LIKE '%filename%'`);
  for (const u of users) {
    imported += await importDocList({ docs: parseJson(u.documents, []), dir, ownerUserId: u.id, applicationId: null, kind: 'student_record', ref: u.id });
  }
  if (imported) console.log(`📦 Imported ${imported} legacy upload(s) into private storage. The public uploads/ folder is no longer served and can be archived.`);
}

export default router;
