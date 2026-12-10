// End-to-end API tests for the admissions, privacy, teaching and email workflows.
// Runs against an in-memory PostgreSQL (PGlite) and an in-memory mail driver — no real data or email.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

Object.assign(process.env, {
  NODE_ENV: 'test',
  DB_DRIVER: 'pglite',
  MAIL_DRIVER: 'memory',
  UNISPHERE_NO_LISTEN: '1',
  JWT_SECRET: 'test-secret',
  FILE_STORAGE: 'database',
  APP_URL: 'http://app.test',
  // Pin values (rather than deleting them) so a developer's local .env can't change test behaviour.
  ENABLE_DEMO_ACCOUNTS: 'false',
  BREVO_API_KEY: '',
  SMTP_USER: '',
});

const { server, ready } = await import('../server/index.js');
const { query } = await import('../server/db.js');
const { memoryOutbox, queueEmail } = await import('../server/mailer.js');
const bcrypt = (await import('bcryptjs')).default;

let base;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

async function api(method, path, { token, body, file, fields, headers: extra = {} } = {}) {
  const headers = { ...extra };
  if (token) headers.authorization = `Bearer ${token}`;
  let payload;
  if (file) {
    payload = new FormData();
    for (const [k, v] of Object.entries(fields || {})) payload.append(k, v);
    payload.append('file', new Blob([file.data], { type: file.type || 'application/octet-stream' }), file.name);
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${base}${path}`, { method, headers, body: payload });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}

const login = async (email, password) => (await api('POST', '/api/auth/login', { body: { email, password } })).data.token;

async function seedFixtures() {
  const pw = await bcrypt.hash('Passw0rd!', 4);
  const users = [
    ['adm', 'Ada Admin', 'admin@test.edu', 'admin'],
    ['lec1', 'Lee Lecturer', 'lec1@test.edu', 'lecturer'],
    ['lec2', 'Liz Lecturer', 'lec2@test.edu', 'lecturer'],
    ['stu1', 'Sam Student', 'stu1@test.edu', 'student'],
    ['stu2', 'Sue Student', 'stu2@test.edu', 'student'],
    ['sso', 'Sol Support', 'sso@test.edu', 'success_officer'],
    ['demo1', 'Demo Person', 'demo@test.edu', 'admin'],
  ];
  for (const [id, name, email, role] of users) {
    await query(`INSERT INTO users (id, name, email, password, role, status) VALUES ($1,$2,$3,$4,$5,'active')`, [id, name, email, pw, role]);
  }
  await query(`UPDATE users SET is_demo = TRUE WHERE id = 'demo1'`);
  await query(`INSERT INTO programmes (id, name, faculty, years, credits, nqf, fee) VALUES ('p1','BSc Testing','Computing',3,360,7,50000)`);
  await query(`INSERT INTO modules (id, code, name, credits, semester, year, programme_id, lecturer_id, capacity, enrolled)
               VALUES ('m1','TST101','Testing 101',15,1,1,'p1','lec1',100,0), ('m2','TST102','Testing 102',15,1,1,'p1','lec2',100,0),
                      ('m9','OTH901','Other',15,1,1,'px','lec2',100,0)`);
  await query(`INSERT INTO enrolments (id, student_id, module_id, status) VALUES ('e1','stu1','m1','active'), ('e2','stu2','m2','active')`);
  await query(`INSERT INTO assessments (id, module_id, title, type, due_date, total_marks, weight) VALUES ('a1','m1','Lab 1','assignment','2099-01-01',100,20)`);
  await query(`INSERT INTO grades (id, assessment_id, student_id, mark, feedback) VALUES ('g1','a1','stu1',71,'ok')`);
  await query(`INSERT INTO messages (id, conversation_id, from_id, to_id, subject, body, timestamp) VALUES ('msg1','c1','lec1','stu1','Hi','Private','2025-01-01')`);
}

before(async () => {
  await ready;
  await seedFixtures();
  await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(r => server.close(r)));

const applicantBody = (email) => ({
  name: 'Ann Applicant', email, password: 'Secret123', phone: '+27 82 555 0101', idNumber: '9001015009087',
  dateOfBirth: '2000-01-01', address: '1 Main Road', programmeId: 'p1', studyMode: 'Full-time', year: 1, privacyConsent: true,
});

let A = {}; // primary applicant state shared across ordered tests

test('applicant creates an account, uploads documents, submits, and data persists across sign-in', async () => {
  const r = await api('POST', '/api/applicants', { body: applicantBody('ann@example.com') });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  A.token = r.data.token;
  A.appId = r.data.applicationId;
  assert.equal(r.data.user.role, 'applicant');

  // Verification email: sent, flagged sensitive, and its body (with the token) is not stored.
  const stored = await query(`SELECT * FROM email_queue WHERE template = 'verify_email' AND recipient = 'ann@example.com'`);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].status, 'sent');
  assert.equal(stored[0].body_text, null);

  // Duplicate account is refused.
  assert.equal((await api('POST', '/api/applicants', { body: applicantBody('ann@example.com') })).status, 409);

  // Submitting without documents fails with a clear message.
  const early = await api('POST', `/api/applications/${A.appId}/submit`, { token: A.token });
  assert.equal(early.status, 400);
  assert.match(early.data.error, /upload/i);

  // A file whose bytes are not a real PDF/image is refused even with a .pdf name.
  const fake = await api('POST', `/api/applications/${A.appId}/files`, { token: A.token, fields: { docType: 'id_document' },
    file: { data: Buffer.from('MZ this is an exe'), name: 'id.pdf', type: 'application/pdf' } });
  assert.equal(fake.status, 415);

  const up1 = await api('POST', `/api/applications/${A.appId}/files`, { token: A.token, fields: { docType: 'id_document' }, file: { data: PDF, name: 'id.pdf' } });
  const up2 = await api('POST', `/api/applications/${A.appId}/files`, { token: A.token, fields: { docType: 'academic_record' }, file: { data: PNG, name: 'matric.png' } });
  assert.equal(up1.status, 201);
  assert.equal(up2.status, 201);
  A.idFile = up1.data.file.id;
  A.matricFile = up2.data.file.id;

  const sub = await api('POST', `/api/applications/${A.appId}/submit`, { token: A.token });
  assert.equal(sub.status, 200);
  assert.equal(sub.data.application.status, 'submitted');
  // A retried submit does not send a second receipt.
  await api('POST', `/api/applications/${A.appId}/submit`, { token: A.token });
  assert.equal(memoryOutbox.filter(m => m.template === 'application_received' && m.to === 'ann@example.com').length, 1);

  // Sign in again: the application and files are still there.
  const token2 = await login('ann@example.com', 'Secret123');
  const mine = await api('GET', '/api/applications/mine', { token: token2 });
  assert.equal(mine.data.application.id, A.appId);
  assert.equal(mine.data.application.files.length, 2);

  // The applicant can download their own file, byte-for-byte.
  const dl = await api('GET', `/api/files/${A.idFile}/content`, { token: token2 });
  assert.equal(dl.status, 200);
  assert.ok(Buffer.compare(dl.data, PDF) === 0);
  assert.equal(dl.headers.get('cache-control'), 'private, no-store');
});

test('an applicant cannot see or modify another applicant\'s records or files', async () => {
  const other = await api('POST', '/api/applicants', { body: applicantBody('bob@example.com') });
  const t = other.data.token;
  assert.equal((await api('GET', `/api/applications/${A.appId}`, { token: t })).status, 404);
  assert.equal((await api('GET', `/api/files/${A.idFile}/content`, { token: t })).status, 404);
  assert.equal((await api('POST', `/api/applications/${A.appId}/files`, { token: t, fields: { docType: 'other' }, file: { data: PDF, name: 'x.pdf' } })).status, 404);
  assert.equal((await api('DELETE', `/api/files/${A.idFile}`, { token: t })).status, 404);
  const list = await api('GET', '/api/applications', { token: t });
  assert.ok(list.data.every(a => a.id !== A.appId));
  // Applicants can't use staff endpoints, and files are not exposed by any public static path.
  assert.equal((await api('POST', `/api/applications/${A.appId}/decision`, { token: t, body: { action: 'approve' } })).status, 403);
  assert.equal((await api('GET', `/uploads/anything.pdf`)).status, 404);
  assert.equal((await api('GET', `/api/files/${A.idFile}/content`)).status, 401);
});

test('staff review documents, request information, approve, and register exactly once', async () => {
  const admin = await login('admin@test.edu', 'Passw0rd!');

  // Request a replacement: applicant gets a notification and an email.
  const rev = await api('PATCH', `/api/files/${A.idFile}/review`, { token: admin, body: { decision: 'needs_replacement', note: 'Copy is blurry' } });
  assert.equal(rev.status, 200);
  assert.equal(rev.data.file.status, 'needs_replacement');
  assert.ok(memoryOutbox.some(m => m.template === 'document_replacement' && m.to === 'ann@example.com'));

  // Approval is blocked until required documents are verified.
  assert.equal((await api('POST', `/api/applications/${A.appId}/decision`, { token: admin, body: { action: 'approve' } })).status, 400);

  // Ask for more information (message is required and visible to the applicant).
  assert.equal((await api('POST', `/api/applications/${A.appId}/decision`, { token: admin, body: { action: 'request_info' } })).status, 400);
  const ri = await api('POST', `/api/applications/${A.appId}/decision`, { token: admin, body: { action: 'request_info', reason: 'Please upload a clearer ID copy.' } });
  assert.equal(ri.data.application.status, 'info_required');

  // Internal notes are never shown to the applicant.
  await api('POST', `/api/applications/${A.appId}/notes`, { token: admin, body: { body: 'INTERNAL: check with registrar', visibility: 'internal' } });
  const mine = await api('GET', '/api/applications/mine', { token: A.token });
  assert.equal(mine.data.application.status, 'info_required');
  assert.ok(mine.data.messages.some(m => m.body.includes('clearer ID')));
  assert.ok(!JSON.stringify(mine.data).includes('INTERNAL'));
  const notifs = await api('GET', '/api/notifications', { token: A.token });
  assert.ok(notifs.data.some(n => n.title === 'More information required'));

  // Applicant replaces the document and re-submits.
  const re = await api('POST', `/api/applications/${A.appId}/files`, { token: A.token, fields: { docType: 'id_document' }, file: { data: PDF, name: 'id-clear.pdf' } });
  A.idFile = re.data.file.id;
  assert.equal((await api('POST', `/api/applications/${A.appId}/submit`, { token: A.token })).data.application.status, 'submitted');

  for (const id of [A.idFile, A.matricFile]) {
    const v = await api('PATCH', `/api/files/${id}/review`, { token: admin, body: { decision: 'verified' } });
    assert.equal(v.data.file.status, 'verified');
    assert.equal(v.data.file.reviewedBy, 'adm');
    assert.ok(v.data.file.reviewedAt);
  }
  const ap = await api('POST', `/api/applications/${A.appId}/decision`, { token: admin, body: { action: 'approve' } });
  assert.equal(ap.data.application.status, 'approved');
  // A double-click / retry is rejected instead of re-applied.
  assert.equal((await api('POST', `/api/applications/${A.appId}/decision`, { token: admin, body: { action: 'approve' } })).status, 409);

  // No student record exists until registration.
  assert.equal((await query(`SELECT role FROM users WHERE LOWER(email) = 'ann@example.com'`))[0].role, 'applicant');
  assert.equal((await api('POST', `/api/applications/${A.appId}/register`, { token: admin })).status, 400, 'payment proof required first');

  const proof = await api('POST', `/api/applications/${A.appId}/files`, { token: A.token, fields: { docType: 'payment_proof' }, file: { data: PDF, name: 'proof.pdf' } });
  await api('PATCH', `/api/files/${proof.data.file.id}/review`, { token: admin, body: { decision: 'verified' } });

  // Two concurrent registration requests: exactly one student record and one set of enrolments.
  const [r1, r2] = await Promise.all([
    api('POST', `/api/applications/${A.appId}/register`, { token: admin }),
    api('POST', `/api/applications/${A.appId}/register`, { token: admin }),
  ]);
  assert.ok([r1.status, r2.status].includes(200));
  const again = await api('POST', `/api/applications/${A.appId}/register`, { token: admin });
  assert.equal(again.data.alreadyRegistered, true);

  const users = await query(`SELECT * FROM users WHERE LOWER(email) = 'ann@example.com'`);
  assert.equal(users.length, 1);
  assert.equal(users[0].role, 'student');
  assert.match(users[0].student_id, /^ST-\d+$/);
  const enrol = await query('SELECT * FROM enrolments WHERE student_id = $1', [users[0].id]);
  assert.equal(enrol.length, 2, 'enrolled in both p1 modules exactly once');

  const confirmations = memoryOutbox.filter(m => m.template === 'registration_confirmed' && m.to === 'ann@example.com');
  assert.equal(confirmations.length, 1);
  assert.ok(!confirmations[0].text.includes('Secret123'), 'no plaintext password in email');
  assert.ok(!/temporary password/i.test(confirmations[0].text));

  // The applicant's existing session now acts as a student (role is read from the DB).
  const me = await api('GET', '/api/auth/me', { token: A.token });
  assert.equal(me.data.role, 'student');
  const mine2 = await api('GET', '/api/applications/mine', { token: A.token });
  assert.equal(mine2.data.application.status, 'registered');

  const auditRows = await query(`SELECT action FROM audit_log WHERE entity_id = $1`, [A.appId]);
  const actions = auditRows.map(r => r.action);
  for (const a of ['application.created', 'application.submitted', 'application.status_changed', 'application.registered']) {
    assert.ok(actions.includes(a), `audit contains ${a}`);
  }
});

test('rejection requires a reason that the applicant can see', async () => {
  const admin = await login('admin@test.edu', 'Passw0rd!');
  const c = await api('POST', '/api/applicants', { body: applicantBody('cat@example.com') });
  const appId = c.data.applicationId;
  for (const docType of ['id_document', 'academic_record']) {
    await api('POST', `/api/applications/${appId}/files`, { token: c.data.token, fields: { docType }, file: { data: PDF, name: `${docType}.pdf` } });
  }
  await api('POST', `/api/applications/${appId}/submit`, { token: c.data.token });
  assert.equal((await api('POST', `/api/applications/${appId}/decision`, { token: admin, body: { action: 'reject' } })).status, 400);
  const rj = await api('POST', `/api/applications/${appId}/decision`, { token: admin, body: { action: 'reject', reason: 'Minimum requirements not met.' } });
  assert.equal(rj.data.application.status, 'rejected');
  const mine = await api('GET', '/api/applications/mine', { token: c.data.token });
  assert.equal(mine.data.application.decisionReason, 'Minimum requirements not met.');
  // Rejected applications are locked for the applicant.
  const late = await api('POST', `/api/applications/${appId}/files`, { token: c.data.token, fields: { docType: 'other' }, file: { data: PDF, name: 'x.pdf' } });
  assert.equal(late.status, 409);
});

test('lecturers are limited to their own modules; students to their own records', async () => {
  const lec1 = await login('lec1@test.edu', 'Passw0rd!');
  const lec2 = await login('lec2@test.edu', 'Passw0rd!');
  const stu1 = await login('stu1@test.edu', 'Passw0rd!');
  const stu2 = await login('stu2@test.edu', 'Passw0rd!');

  // lec2 does not teach m1.
  assert.equal((await api('POST', '/api/grades', { token: lec2, body: { assessmentId: 'a1', studentId: 'stu1', mark: 10 } })).status, 403);
  assert.equal((await api('POST', '/api/attendance', { token: lec2, body: { studentId: 'stu1', moduleId: 'm1', attended: 1, total: 2 } })).status, 403);
  assert.equal((await api('POST', '/api/announcements', { token: lec2, body: { moduleId: 'm1', title: 'x', body: 'y' } })).status, 403);
  assert.equal((await api('POST', '/api/assessments', { token: lec2, body: { moduleId: 'm1', title: 'x', type: 'assignment', dueDate: '2099-01-01', totalMarks: 10, weight: 5 } })).status, 403);
  const lec2Grades = await api('GET', '/api/grades', { token: lec2 });
  assert.ok(lec2Grades.data.every(g => g.assessmentId !== 'a1'));

  // lec1 can grade their own student, within the assessment's marks.
  assert.equal((await api('POST', '/api/grades', { token: lec1, body: { assessmentId: 'a1', studentId: 'stu1', mark: 150 } })).status, 400);
  assert.equal((await api('POST', '/api/grades', { token: lec1, body: { assessmentId: 'a1', studentId: 'stu1', mark: 80, feedback: 'Good' } })).status, 200);
  // ...but not a student who isn't enrolled in the module.
  assert.equal((await api('POST', '/api/grades', { token: lec1, body: { assessmentId: 'a1', studentId: 'stu2', mark: 80 } })).status, 400);

  // Students only see their own grades, messages, and notifications.
  const g2 = await api('GET', '/api/grades', { token: stu2 });
  assert.ok(g2.data.every(g => g.studentId === 'stu2'));
  const m2 = await api('GET', '/api/messages', { token: stu2 });
  assert.ok(m2.data.every(m => m.fromId === 'stu2' || m.toId === 'stu2'));
  const n2 = await api('GET', '/api/notifications', { token: stu2 });
  assert.ok(n2.data.every(n => n.userId === 'stu2'));
  // A student can't message another student or read their contact details.
  assert.equal((await api('POST', '/api/messages', { token: stu1, body: { toId: 'stu2', subject: 'hi', body: 'x' } })).status, 403);
  const dir = await api('GET', '/api/users', { token: stu1 });
  assert.ok(!dir.data.some(u => u.id === 'stu2'));
  // Students can't post grades.
  assert.equal((await api('POST', '/api/grades', { token: stu1, body: { assessmentId: 'a1', studentId: 'stu1', mark: 100 } })).status, 403);
});

test('teachers publish materials and assignments; drafts stay hidden from students', async () => {
  const lec1 = await login('lec1@test.edu', 'Passw0rd!');
  const stu1 = await login('stu1@test.edu', 'Passw0rd!');
  const stu2 = await login('stu2@test.edu', 'Passw0rd!');

  const mat = await api('POST', '/api/modules/m1/materials', { token: lec1, fields: { title: 'Week 1 notes', status: 'draft' }, file: { data: PDF, name: 'w1.pdf' } });
  assert.equal(mat.status, 201);
  assert.equal((await api('GET', '/api/materials', { token: stu1 })).data.length, 0, 'draft hidden');
  assert.equal((await api('GET', `/api/files/${mat.data.file.id}/content`, { token: stu1 })).status, 404);
  await api('PATCH', `/api/materials/${mat.data.id}`, { token: lec1, body: { status: 'published' } });
  assert.equal((await api('GET', '/api/materials', { token: stu1 })).data.length, 1);
  assert.equal((await api('GET', `/api/files/${mat.data.file.id}/content`, { token: stu1 })).status, 200);
  // Not enrolled in m1:
  assert.equal((await api('GET', `/api/files/${mat.data.file.id}/content`, { token: stu2 })).status, 404);

  const asg = await api('POST', '/api/assessments', { token: lec1, body: { moduleId: 'm1', title: 'Essay', type: 'assignment', dueDate: '2099-06-01', totalMarks: 50, weight: 10, status: 'published', allowSubmission: true } });
  assert.equal(asg.status, 201);
  const sub = await api('POST', `/api/assessments/${asg.data.id}/submission`, { token: stu1, file: { data: PDF, name: 'essay.pdf' } });
  assert.equal(sub.status, 201);
  assert.equal((await api('POST', `/api/assessments/${asg.data.id}/submission`, { token: stu2, file: { data: PDF, name: 'essay.pdf' } })).status, 404);
  const subs = await api('GET', `/api/submissions?assessmentId=${asg.data.id}`, { token: lec1 });
  assert.equal(subs.data.length, 1);
});

test('email failures are recorded, visible, retryable once, and never shown as sent', async () => {
  const admin = await login('admin@test.edu', 'Passw0rd!');
  process.env.MAIL_MEMORY_FAIL = 'true';
  const r = await queueEmail({ to: 'x@example.com', subject: 'Hello', text: 'Body', template: 'test', idempotencyKey: 'test-fail-1' });
  delete process.env.MAIL_MEMORY_FAIL;
  assert.equal(r.status, 'failed');

  const q = await api('GET', '/api/email-queue', { token: admin });
  const rec = q.data.find(e => e.id === r.id);
  assert.equal(rec.status, 'failed');
  assert.ok(rec.error);
  assert.equal(rec.canRetry, true);

  // Same idempotency key -> no duplicate send.
  const dup = await queueEmail({ to: 'x@example.com', subject: 'Hello', text: 'Body', idempotencyKey: 'test-fail-1' });
  assert.equal(dup.duplicate, true);

  const retry = await api('POST', `/api/email-queue/${r.id}/retry`, { token: admin });
  assert.equal(retry.data.status, 'sent');
  assert.equal((await api('POST', `/api/email-queue/${r.id}/retry`, { token: admin })).status, 409);

  // Sensitive (password link) emails can't be re-sent from the console.
  const sens = (await query(`SELECT id FROM email_queue WHERE sensitive = TRUE LIMIT 1`))[0];
  await query(`UPDATE email_queue SET status = 'failed' WHERE id = $1`, [sens.id]);
  assert.equal((await api('POST', `/api/email-queue/${sens.id}/retry`, { token: admin })).status, 409);
});

test('Brevo driver sends server-side with the API key and records provider errors', async () => {
  const calls = [];
  let fail = false;
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', () => {
      calls.push({ path: req.url, key: req.headers['api-key'], body: JSON.parse(body) });
      res.writeHead(fail ? 400 : 201, { 'content-type': 'application/json' });
      res.end(JSON.stringify(fail ? { code: 'invalid_parameter', message: 'sender not verified' } : { messageId: '<abc@brevo>' }));
    });
  });
  await new Promise(r => mock.listen(0, r));
  Object.assign(process.env, { MAIL_DRIVER: 'brevo', BREVO_API_KEY: 'xkeysib-test', BREVO_API_BASE: `http://127.0.0.1:${mock.address().port}`,
    MAIL_FROM_EMAIL: 'admissions@school.example', MAIL_FROM_NAME: 'UniSphere Admissions', MAIL_REPLY_TO: 'rineramakuela@gmail.com' });
  try {
    const ok = await queueEmail({ to: 'y@example.com', subject: 'S', text: 'T', template: 't' });
    assert.equal(ok.status, 'sent');
    assert.equal(calls[0].path, '/v3/smtp/email');
    assert.equal(calls[0].key, 'xkeysib-test');
    assert.deepEqual(calls[0].body.sender, { name: 'UniSphere Admissions', email: 'admissions@school.example' });
    assert.equal(calls[0].body.replyTo.email, 'rineramakuela@gmail.com');

    fail = true;
    const bad = await queueEmail({ to: 'y@example.com', subject: 'S', text: 'T', template: 't' });
    assert.equal(bad.status, 'failed');
    assert.match(bad.error, /sender not verified/);

    // The key is never exposed through public configuration.
    const cfg = await api('GET', '/api/public/config');
    assert.ok(!JSON.stringify(cfg.data).includes('xkeysib'));
  } finally {
    Object.assign(process.env, { MAIL_DRIVER: 'memory' });
    for (const k of ['BREVO_API_KEY', 'BREVO_API_BASE', 'MAIL_FROM_EMAIL', 'MAIL_REPLY_TO']) delete process.env[k];
    mock.close();
  }
});

test('attendance registers are saved per session and re-saving a date does not double count', async () => {
  const lec1 = await login('lec1@test.edu', 'Passw0rd!');
  const lec2 = await login('lec2@test.edu', 'Passw0rd!');
  const date = '2025-02-03';
  assert.equal((await api('POST', '/api/attendance/register', { token: lec2, body: { moduleId: 'm1', date, present: {} } })).status, 403);
  const r1 = await api('POST', '/api/attendance/register', { token: lec1, body: { moduleId: 'm1', date, present: { stu1: true } } });
  assert.equal(r1.status, 200);
  const first = r1.data.attendance.find(a => a.studentId === 'stu1');
  const again = await api('POST', '/api/attendance/register', { token: lec1, body: { moduleId: 'm1', date, present: { stu1: false } } });
  const second = again.data.attendance.find(a => a.studentId === 'stu1');
  assert.equal(second.total, first.total, 'same session updated, not added');
  assert.equal(second.attended, first.attended - 1);
  const loaded = await api('GET', `/api/attendance/register?moduleId=m1&date=${date}`, { token: lec1 });
  assert.equal(loaded.data.present.stu1, false);
});

test('profile updates save contact details and newsletter opt-in', async () => {
  const stu2 = await login('stu2@test.edu', 'Passw0rd!');
  const r = await api('PATCH', '/api/me', { token: stu2, body: { phone: '+27 11 555 0000', marketingOptIn: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.user.phone, '+27 11 555 0000');
  assert.equal(r.data.user.marketingOptIn, true);
  assert.equal(r.data.newsletter.synced, false, 'no Brevo list configured in tests');
  const photo = await api('POST', '/api/me/photo', { token: stu2, file: { data: PDF, name: 'me.png' } });
  assert.equal(photo.status, 415, 'a PDF renamed to .png is rejected');
  const ok = await api('POST', '/api/me/photo', { token: stu2, file: { data: PNG, name: 'me.png' } });
  assert.equal(ok.status, 201);
});

test('password reset uses a single-use link; demo accounts are disabled by default', async () => {
  const oldSession = await login('stu1@test.edu', 'Passw0rd!');
  assert.equal((await api('GET', '/api/auth/me', { token: oldSession })).status, 200);
  await api('POST', '/api/auth/forgot-password', { body: { email: 'stu1@test.edu' } });
  const mail = memoryOutbox.filter(m => m.template === 'password_reset').at(-1);
  const token = mail.text.match(/token=([\w-]+)/)[1];
  assert.equal((await api('POST', '/api/auth/reset-password', { body: { token, password: 'NewPass123' } })).status, 200);
  assert.equal((await api('POST', '/api/auth/reset-password', { body: { token, password: 'Other123' } })).status, 400);
  assert.ok(await login('stu1@test.edu', 'NewPass123'));
  // Resetting the password signs out every existing session.
  assert.equal((await api('GET', '/api/auth/me', { token: oldSession })).status, 401);
  // Unknown emails get the same response (no account enumeration).
  const unknown = await api('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
  assert.equal(unknown.status, 200);

  const demo = await api('POST', '/api/auth/login', { body: { email: 'demo@test.edu', password: 'Passw0rd!' } });
  assert.equal(demo.status, 403);
  assert.deepEqual((await api('GET', '/api/demo/accounts')).data, []);
});

// ── Persistence: everything saved is read back from the database on a fresh session ──────────

test('saved records are still there when fetched again with a new session (reload / other device)', async () => {
  const lec1 = await login('lec1@test.edu', 'Passw0rd!');
  const admin = await login('admin@test.edu', 'Passw0rd!');
  const sso = await login('sso@test.edu', 'Passw0rd!');

  const msg = await api('POST', '/api/messages', { token: lec1, body: { toId: 'stu1', subject: 'Persist me', body: 'Saved message body' } });
  const ann = await api('POST', '/api/announcements', { token: lec1, body: { moduleId: 'm1', title: 'Persisted notice', body: 'Lab moved' } });
  const grade = await api('POST', '/api/grades', { token: lec1, body: { assessmentId: 'a1', studentId: 'stu1', mark: 64, feedback: 'Persisted feedback' } });
  await query(`INSERT INTO risk_cases (id, student_id, status, priority, triggers, created_at) VALUES ('rc1','stu2','review','medium','[]','2025-01-01') ON CONFLICT DO NOTHING`);
  const iv = await api('POST', '/api/risk-cases/rc1/interventions', { token: sso, body: { action: 'Called the student' } });
  const prog = await api('PATCH', '/api/programmes/p1', { token: admin, body: { fee: 61000, applicationDeadline: '2099-09-30' } });
  const enrol = await api('POST', '/api/enrolments', { token: admin, body: { studentId: 'stu2', moduleId: 'm1' } });
  for (const r of [msg, ann, grade, iv, prog, enrol]) assert.ok(r.status < 300, JSON.stringify(r.data));

  // "Reload": brand-new sessions read everything back from PostgreSQL.
  const stu1 = await login('stu1@test.edu', 'NewPass123');
  const stu2 = await login('stu2@test.edu', 'Passw0rd!');
  assert.ok((await api('GET', '/api/messages', { token: stu1 })).data.some(m => m.id === msg.data.id && m.body === 'Saved message body'));
  assert.ok((await api('GET', '/api/announcements', { token: stu1 })).data.some(a => a.id === ann.data.id && a.title === 'Persisted notice'));
  const g = (await api('GET', '/api/grades', { token: stu1 })).data.find(x => x.assessmentId === 'a1');
  assert.equal(g.mark, 64);
  assert.equal(g.feedback, 'Persisted feedback');
  const sso2 = await login('sso@test.edu', 'Passw0rd!');
  assert.ok((await api('GET', '/api/risk-cases', { token: sso2 })).data.find(c => c.id === 'rc1').interventions.some(i => i.action === 'Called the student'));
  const p = (await api('GET', '/api/programmes')).data.find(x => x.id === 'p1');
  assert.equal(p.fee, 61000);
  assert.equal(p.applicationDeadline, '2099-09-30');
  assert.ok((await api('GET', '/api/enrolments', { token: stu2 })).data.some(e => e.moduleId === 'm1'));

  // Read status persists too.
  const notif = (await api('GET', '/api/notifications', { token: stu1 })).data[0];
  await api('PATCH', `/api/notifications/${notif.id}/read`, { token: stu1 });
  await api('PATCH', '/api/messages/read', { token: stu1, body: { fromId: 'lec1' } });
  const stu1b = await login('stu1@test.edu', 'NewPass123');
  assert.equal((await api('GET', '/api/notifications', { token: stu1b })).data.find(n => n.id === notif.id).read, true);
  assert.ok((await api('GET', '/api/messages', { token: stu1b })).data.filter(m => m.fromId === 'lec1' && m.toId === 'stu1').every(m => m.read));

  // Withdrawing an enrolment is saved and removes it from the student's view.
  const w = await api('PATCH', `/api/enrolments/${enrol.data.id}`, { token: admin, body: { status: 'withdrawn' } });
  assert.equal(w.data.status, 'withdrawn');
  assert.ok(!(await api('GET', '/api/enrolments', { token: stu2 })).data.some(e => e.moduleId === 'm1'));
  assert.ok((await api('GET', '/api/enrolments', { token: admin })).data.some(e => e.id === enrol.data.id && e.status === 'withdrawn'));
});

test('profile photo is stored as binary in PostgreSQL, survives a new session, and stays private', async () => {
  const stu1 = await login('stu1@test.edu', 'NewPass123');
  const photo = Buffer.concat([PNG, Buffer.from('unique-photo-bytes')]);
  const up = await api('POST', '/api/me/photo', { token: stu1, file: { data: photo, name: 'me.png' } });
  assert.equal(up.status, 201);

  const blob = await query(`SELECT b.data FROM files f JOIN file_blobs b ON b.storage_key = f.storage_key WHERE f.id = $1`, [up.data.photoFileId]);
  assert.ok(Buffer.compare(Buffer.from(blob[0].data), photo) === 0, 'bytes stored in BYTEA');

  const again = await login('stu1@test.edu', 'NewPass123');
  const me = await api('GET', '/api/auth/me', { token: again });
  assert.equal(me.data.photoFileId, up.data.photoFileId);
  const dl = await api('GET', `/api/files/${up.data.photoFileId}/content`, { token: again });
  assert.ok(Buffer.compare(dl.data, photo) === 0);

  // Another student and an anonymous visitor cannot read it.
  const stu2 = await login('stu2@test.edu', 'Passw0rd!');
  assert.equal((await api('GET', `/api/files/${up.data.photoFileId}/content`, { token: stu2 })).status, 404);
  assert.equal((await api('GET', `/api/files/${up.data.photoFileId}/content`)).status, 401);
  assert.equal((await api('DELETE', `/api/files/${up.data.photoFileId}`, { token: stu2 })).status, 404);
});

test('retried writes with the same Idempotency-Key are saved once', async () => {
  const lec1 = await login('lec1@test.edu', 'Passw0rd!');
  const headers = { 'Idempotency-Key': 'retry-test-1' };
  const body = { toId: 'stu1', subject: 'Retry once', body: 'Only one copy please' };
  const a = await api('POST', '/api/messages', { token: lec1, body, headers });
  const b = await api('POST', '/api/messages', { token: lec1, body, headers });
  assert.equal(a.data.id, b.data.id);
  assert.equal(b.headers.get('idempotent-replay'), 'true');
  assert.equal((await query(`SELECT COUNT(*)::int AS n FROM messages WHERE subject = 'Retry once'`))[0].n, 1);

  // Same for uploads.
  const fh = { 'Idempotency-Key': 'retry-upload-1' };
  const u1 = await api('POST', '/api/modules/m1/materials', { token: lec1, headers: fh, fields: { title: 'Retry upload', status: 'draft' }, file: { data: PDF, name: 'r.pdf' } });
  const u2 = await api('POST', '/api/modules/m1/materials', { token: lec1, headers: fh, fields: { title: 'Retry upload', status: 'draft' }, file: { data: PDF, name: 'r.pdf' } });
  assert.equal(u1.data.id, u2.data.id);
  assert.equal((await query(`SELECT COUNT(*)::int AS n FROM course_materials WHERE title = 'Retry upload'`))[0].n, 1);

  // A failed attempt frees the key so the user can retry with corrected input.
  const bad = await api('POST', '/api/messages', { token: lec1, body: { toId: 'stu1', subject: '', body: 'x' }, headers: { 'Idempotency-Key': 'retry-test-2' } });
  assert.equal(bad.status, 400);
  const good = await api('POST', '/api/messages', { token: lec1, body: { toId: 'stu1', subject: 'Fixed', body: 'x' }, headers: { 'Idempotency-Key': 'retry-test-2' } });
  assert.equal(good.status, 200);
});

test('users cannot change records that are not theirs', async () => {
  const stu1 = await login('stu1@test.edu', 'NewPass123');
  const stu2 = await login('stu2@test.edu', 'Passw0rd!');
  const lec2 = await login('lec2@test.edu', 'Passw0rd!');

  // Another user's notification is untouched.
  const n = (await query(`SELECT id FROM notifications WHERE user_id = 'stu1' AND read = FALSE LIMIT 1`))[0]
    || (await query(`INSERT INTO notifications (id, user_id, type, title, body, read, timestamp) VALUES ('n-own','stu1','info','t','b',FALSE,'2025-01-01') RETURNING id`))[0];
  await api('PATCH', `/api/notifications/${n.id}/read`, { token: stu2 });
  assert.equal((await query('SELECT read FROM notifications WHERE id = $1', [n.id]))[0].read, false);
  // Marking a conversation read only touches messages sent to you.
  await query(`INSERT INTO messages (id, conversation_id, from_id, to_id, subject, body, timestamp, read) VALUES ('m-priv','c9','lec1','stu1','s','b','2025-01-02',FALSE)`);
  await api('PATCH', '/api/messages/read', { token: stu2, body: { fromId: 'lec1' } });
  assert.equal((await query(`SELECT read FROM messages WHERE id = 'm-priv'`))[0].read, false);

  // Lecturer 2 can't edit lecturer 1's materials; students can't manage enrolments.
  const lec1 = await login('lec1@test.edu', 'Passw0rd!');
  const mat = await api('POST', '/api/modules/m1/materials', { token: lec1, fields: { title: 'Mine', status: 'draft' }, file: { data: PDF, name: 'mine.pdf' } });
  assert.equal(mat.status, 201, 'material really exists before testing access');
  // 404 (not 403): the server does not reveal that another lecturer's record exists.
  assert.equal((await api('PATCH', `/api/materials/${mat.data.id}`, { token: lec2, body: { status: 'published' } })).status, 404);
  assert.equal((await api('DELETE', `/api/materials/${mat.data.id}`, { token: lec2 })).status, 404);
  assert.equal((await query('SELECT status FROM course_materials WHERE id = $1', [mat.data.id]))[0].status, 'draft', 'unchanged');
  assert.equal((await api('POST', '/api/enrolments', { token: stu1, body: { studentId: 'stu1', moduleId: 'm2' } })).status, 403);
  assert.equal((await api('PATCH', '/api/programmes/p1', { token: stu1, body: { fee: 1 } })).status, 403);
  assert.equal((await api('PATCH', '/api/me', { token: stu2, body: { phone: '+27 21 000 0000' } })).data.user.id, 'stu2', 'profile edits only affect yourself');
});

test('database constraints reject duplicates and invalid values even outside the API', async () => {
  await assert.rejects(query(`INSERT INTO enrolments (id, student_id, module_id, status) VALUES ('dup-e','stu1','m1','active')`), /duplicate|unique/i);
  await assert.rejects(query(`INSERT INTO grades (id, assessment_id, student_id, mark) VALUES ('dup-g','a1','stu1',10)`), /duplicate|unique/i);
  await assert.rejects(query(`INSERT INTO grades (id, assessment_id, student_id, mark) VALUES ('neg-g','a1','stu2',-5)`), /check|violates/i);
  await assert.rejects(query(`UPDATE applications SET status = 'bogus' WHERE id = (SELECT id FROM applications LIMIT 1)`), /check|violates/i);
  await assert.rejects(query(`INSERT INTO enrolments (id, student_id, module_id, status) VALUES ('ghost','no-such-user','m1','active')`), /foreign key/i);
});
