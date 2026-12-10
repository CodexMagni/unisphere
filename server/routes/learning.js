import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticateToken, requireRole } from '../authMiddleware.js';
import { visibleModuleIds, canManageModule, isEnrolled, lecturerModuleIds, enrolmentId } from '../access.js';
import { audit, notify, emitTo, newId } from '../services.js';
import { evaluateStudentRisk } from '../riskEngine.js';
import { storeFile, ALLOWED, getFileMeta, deleteFile, fileToJson } from '../storage.js';
import { HttpError, str, oneOf, isoDate, uploadOne } from '../http.js';

const router = Router();
const parseJson = (v, d) => (typeof v === 'string' ? JSON.parse(v) : (v ?? d));

/** SQL fragment + params restricting `col` to the viewer's modules (null = unrestricted). */
function scope(ids, col, params) {
  if (ids === null) return '';
  params.push(ids);
  return ` AND ${col} = ANY($${params.length})`;
}

async function studentsOfModule(moduleId) {
  return (await query(`SELECT student_id FROM enrolments WHERE module_id = $1 AND status = 'active'`, [moduleId])).map(r => r.student_id);
}
async function lecturerOf(moduleId) {
  return (await query('SELECT lecturer_id FROM modules WHERE id = $1', [moduleId]))[0]?.lecturer_id || null;
}

// ── Programmes (public catalogue; admin managed) ──────────────────────────────
const programmeToJson = (p) => ({
  ...p,
  fee: Number(p.fee),
  careerOpportunities: parseJson(p.career_opportunities, []),
  requirements: parseJson(p.requirements, {}),
  intakeDate: p.intake_date,
  applicationDeadline: p.application_deadline,
  isOpen: p.is_open !== false,
});

router.get('/api/programmes', async (req, res) => {
  const rows = await query('SELECT * FROM programmes ORDER BY id ASC');
  res.json(rows.map(programmeToJson));
});

function programmeFields(b, partial = false) {
  const f = {};
  const want = (k) => !partial || b[k] !== undefined;
  if (want('name')) f.name = str(b.name, { field: 'Name', min: 3, max: 255 });
  if (want('code')) f.code = str(b.code, { field: 'Code', max: 20, required: false });
  if (want('faculty')) f.faculty = str(b.faculty, { field: 'Faculty', max: 255 });
  if (want('description')) f.description = str(b.description, { field: 'Description', max: 2000, required: false });
  for (const [k, label, min, max] of [['years', 'Duration (years)', 1, 8], ['credits', 'Credits', 1, 1000], ['nqf', 'NQF level', 1, 10]]) {
    if (want(k)) {
      const n = Number(b[k]);
      if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${label} must be a whole number between ${min} and ${max}.`);
      f[k] = n;
    }
  }
  if (want('fee')) {
    const fee = Number(b.fee);
    if (!Number.isFinite(fee) || fee < 0) throw new HttpError(400, 'Fee must be a positive amount.');
    f.fee = fee;
  }
  if (want('intakeDate')) f.intake_date = isoDate(b.intakeDate, 'Intake date', { required: false });
  if (want('applicationDeadline')) f.application_deadline = isoDate(b.applicationDeadline, 'Application deadline', { required: false });
  if (want('isOpen')) f.is_open = b.isOpen !== false;
  return f;
}

router.post('/api/programmes', authenticateToken, requireRole('admin'), async (req, res) => {
  const f = programmeFields(req.body || {});
  const id = newId('p_').slice(0, 40);
  const cols = Object.keys(f);
  await query(`INSERT INTO programmes (id, ${cols.join(', ')}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')})`, [id, ...Object.values(f)]);
  await audit(req.user.id, 'programme.created', 'programme', id, { name: f.name });
  res.status(201).json(programmeToJson((await query('SELECT * FROM programmes WHERE id = $1', [id]))[0]));
});

router.patch('/api/programmes/:id', authenticateToken, requireRole('admin'), async (req, res) => {
  const f = programmeFields(req.body || {}, true);
  const cols = Object.keys(f);
  if (!cols.length) throw new HttpError(400, 'Nothing to update.');
  const rows = await query(`UPDATE programmes SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [req.params.id, ...Object.values(f)]);
  if (!rows.length) throw new HttpError(404, 'Programme not found.');
  await audit(req.user.id, 'programme.updated', 'programme', req.params.id, { fields: cols });
  res.json(programmeToJson(rows[0]));
});

// ── Terms ────────────────────────────────────────────────────────────────────
router.get('/api/terms', authenticateToken, async (req, res) => {
  const rows = await query('SELECT * FROM terms ORDER BY start_date DESC');
  res.json(rows.map(t => ({ id: t.id, name: t.name, startDate: t.start_date, endDate: t.end_date })));
});

router.post('/api/terms', authenticateToken, requireRole('admin'), async (req, res) => {
  const name = str(req.body?.name, { field: 'Term name', max: 100 });
  const startDate = isoDate(req.body?.startDate, 'Start date');
  const endDate = isoDate(req.body?.endDate, 'End date');
  if (endDate <= startDate) throw new HttpError(400, 'End date must be after the start date.');
  const id = newId('term_').slice(0, 40);
  await query('INSERT INTO terms (id, name, start_date, end_date) VALUES ($1,$2,$3,$4)', [id, name, startDate, endDate]);
  await audit(req.user.id, 'term.created', 'term', id, { name });
  res.status(201).json({ id, name, startDate, endDate });
});

// ── Modules ──────────────────────────────────────────────────────────────────
const moduleToJson = (m) => ({
  id: m.id, code: m.code, name: m.name, credits: m.credits, semester: m.semester, year: m.year,
  programme: m.programme_id, lecturer: m.lecturer_id, capacity: m.capacity, enrolled: m.enrolled, termId: m.term_id,
});

// Public catalogue (codes, names, credits) — needed by the programme pages before sign-in.
router.get('/api/modules', async (req, res) => {
  res.json((await query('SELECT * FROM modules ORDER BY id ASC')).map(moduleToJson));
});

async function validLecturer(id) {
  if (!id) return null;
  const r = await query(`SELECT 1 FROM users WHERE id = $1 AND role = 'lecturer'`, [id]);
  if (!r.length) throw new HttpError(400, 'The selected teacher is not a lecturer.');
  return id;
}

router.post('/api/modules', authenticateToken, requireRole('admin'), async (req, res) => {
  const b = req.body || {};
  const code = str(b.code, { field: 'Module code', max: 20 });
  const name = str(b.name, { field: 'Module name', max: 255 });
  const nums = {};
  for (const [k, label, min, max] of [['credits', 'Credits', 1, 120], ['semester', 'Semester', 1, 2], ['year', 'Year', 1, 6], ['capacity', 'Capacity', 1, 2000]]) {
    const n = Number(b[k]);
    if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${label} must be between ${min} and ${max}.`);
    nums[k] = n;
  }
  const programmeId = str(b.programmeId, { field: 'Programme' });
  if (!(await query('SELECT 1 FROM programmes WHERE id = $1', [programmeId])).length) throw new HttpError(400, 'Programme not found.');
  const lecturerId = await validLecturer(b.lecturerId || null);
  const id = newId('m_').slice(0, 40);
  await query(
    `INSERT INTO modules (id, code, name, credits, semester, year, programme_id, lecturer_id, capacity, enrolled, term_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$10)`,
    [id, code, name, nums.credits, nums.semester, nums.year, programmeId, lecturerId, nums.capacity, b.termId || null]);
  await audit(req.user.id, 'module.created', 'module', id, { code, lecturerId });
  res.status(201).json(moduleToJson((await query('SELECT * FROM modules WHERE id = $1', [id]))[0]));
});

router.patch('/api/modules/:id', authenticateToken, requireRole('admin'), async (req, res) => {
  const b = req.body || {};
  const cur = (await query('SELECT * FROM modules WHERE id = $1', [req.params.id]))[0];
  if (!cur) throw new HttpError(404, 'Module not found.');
  const lecturerId = b.lecturerId === undefined ? cur.lecturer_id : await validLecturer(b.lecturerId || null);
  const capacity = b.capacity === undefined ? cur.capacity : Number(b.capacity);
  if (!Number.isInteger(capacity) || capacity < 1) throw new HttpError(400, 'Capacity must be a positive whole number.');
  const termId = b.termId === undefined ? cur.term_id : (b.termId || null);
  const rows = await query(`UPDATE modules SET lecturer_id = $2, capacity = $3, term_id = $4 WHERE id = $1 RETURNING *`,
    [cur.id, lecturerId, capacity, termId]);
  await audit(req.user.id, 'module.updated', 'module', cur.id, { lecturerFrom: cur.lecturer_id, lecturerTo: lecturerId });
  if (lecturerId !== cur.lecturer_id && lecturerId) {
    await notify(lecturerId, { title: 'Module assigned', body: `You are now the lecturer for ${cur.code} ${cur.name}.` });
  }
  res.json(moduleToJson(rows[0]));
});

// ── Enrolments ───────────────────────────────────────────────────────────────
router.get('/api/enrolments', authenticateToken, async (req, res) => {
  const params = [];
  let where = 'WHERE 1=1';
  if (req.user.role === 'student') { params.push(req.user.id); where += ` AND student_id = $1`; }
  else where += scope(await visibleModuleIds(req.user), 'module_id', params);
  if (req.user.role === 'applicant') return res.json([]);
  // Only admins see withdrawn/completed history; everyone else sees current enrolments.
  if (req.user.role !== 'admin') where += ` AND status = 'active'`;
  const rows = await query(`SELECT * FROM enrolments ${where}`, params);
  res.json(rows.map(e => ({ id: e.id, studentId: e.student_id, moduleId: e.module_id, status: e.status })));
});

router.post('/api/enrolments', authenticateToken, requireRole('admin'), async (req, res) => {
  const studentId = str(req.body?.studentId, { field: 'Student' });
  const moduleId = str(req.body?.moduleId, { field: 'Module' });
  const s = await query(`SELECT 1 FROM users WHERE id = $1 AND role = 'student'`, [studentId]);
  const m = (await query('SELECT * FROM modules WHERE id = $1', [moduleId]))[0];
  if (!s.length || !m) throw new HttpError(400, 'Student or module not found.');
  if (m.enrolled >= m.capacity) throw new HttpError(409, `${m.code} is full (${m.capacity} places).`);
  const id = (await query(`INSERT INTO enrolments (id, student_id, module_id, status) VALUES ($1,$2,$3,'active')
               ON CONFLICT (student_id, module_id) DO UPDATE SET status = 'active' RETURNING id`,
    [enrolmentId(studentId, moduleId), studentId, moduleId]))[0].id;
  await query(`UPDATE modules SET enrolled = (SELECT COUNT(*) FROM enrolments WHERE module_id = $1 AND status = 'active') WHERE id = $1`, [moduleId]);
  await audit(req.user.id, 'enrolment.created', 'enrolment', id, { studentId, moduleId });
  res.status(201).json({ id, studentId, moduleId, status: 'active' });
});

router.patch('/api/enrolments/:id', authenticateToken, requireRole('admin'), async (req, res) => {
  const status = oneOf(req.body?.status, ['active', 'withdrawn', 'completed'], 'Status');
  const rows = await withTransaction(async (tx) => {
    const updated = await tx(`UPDATE enrolments SET status = $2 WHERE id = $1 RETURNING *`, [req.params.id, status]);
    if (updated.length) {
      await tx(`UPDATE modules SET enrolled = (SELECT COUNT(*) FROM enrolments WHERE module_id = $1 AND status = 'active') WHERE id = $1`, [updated[0].module_id]);
    }
    return updated;
  });
  if (!rows.length) throw new HttpError(404, 'Enrolment not found.');
  const e = rows[0];
  await audit(req.user.id, `enrolment.${status}`, 'enrolment', e.id, { studentId: e.student_id, moduleId: e.module_id });
  emitTo([e.student_id, 'role:admin'], 'enrolment_updated', { id: e.id, studentId: e.student_id, moduleId: e.module_id, status });
  res.json({ id: e.id, studentId: e.student_id, moduleId: e.module_id, status });
});

// ── Assessments / assignments ────────────────────────────────────────────────
const assessmentToJson = (a) => ({
  id: a.id, moduleId: a.module_id, title: a.title, type: a.type, dueDate: a.due_date,
  totalMarks: a.total_marks, weight: a.weight, status: a.status || 'published',
  description: a.description, allowSubmission: !!a.allow_submission,
});

router.get('/api/assessments', authenticateToken, async (req, res) => {
  if (req.user.role === 'applicant') return res.json([]);
  const params = [];
  let where = 'WHERE 1=1' + scope(await visibleModuleIds(req.user), 'module_id', params);
  if (req.user.role === 'student' || req.user.role === 'success_officer') where += ` AND COALESCE(status, 'published') = 'published'`;
  res.json((await query(`SELECT * FROM assessments ${where} ORDER BY due_date ASC`, params)).map(assessmentToJson));
});

function assessmentFields(b, partial) {
  const f = {};
  const want = (k) => !partial || b[k] !== undefined;
  if (want('title')) f.title = str(b.title, { field: 'Title', max: 255 });
  if (want('type')) f.type = oneOf(b.type, ['assignment', 'test', 'exam', 'project', 'quiz'], 'Type');
  if (want('dueDate')) f.due_date = isoDate(b.dueDate, 'Due date');
  if (want('totalMarks')) {
    const n = Number(b.totalMarks);
    if (!Number.isInteger(n) || n < 1 || n > 1000) throw new HttpError(400, 'Total marks must be between 1 and 1000.');
    f.total_marks = n;
  }
  if (want('weight')) {
    const n = Number(b.weight);
    if (!Number.isInteger(n) || n < 0 || n > 100) throw new HttpError(400, 'Weight must be between 0 and 100.');
    f.weight = n;
  }
  if (want('description')) f.description = str(b.description, { field: 'Description', max: 4000, required: false });
  if (want('status')) f.status = oneOf(b.status || 'draft', ['draft', 'published'], 'Status');
  if (want('allowSubmission')) f.allow_submission = b.allowSubmission === true;
  return f;
}

router.post('/api/assessments', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const moduleId = str(req.body?.moduleId, { field: 'Module' });
  if (!(await canManageModule(req.user, moduleId))) throw new HttpError(403, 'You can only create assignments for your own modules.');
  const f = assessmentFields(req.body || {}, false);
  const id = newId('a_').slice(0, 40);
  await query(
    `INSERT INTO assessments (id, module_id, title, type, due_date, total_marks, weight, description, status, allow_submission, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, moduleId, f.title, f.type, f.due_date, f.total_marks, f.weight, f.description, f.status, f.allow_submission, req.user.id]);
  await audit(req.user.id, 'assessment.created', 'assessment', id, { moduleId, status: f.status });
  const a = (await query('SELECT * FROM assessments WHERE id = $1', [id]))[0];
  if (f.status === 'published') emitTo([...(await studentsOfModule(moduleId)), 'role:admin'], 'assessment_updated', assessmentToJson(a));
  res.status(201).json(assessmentToJson(a));
});

router.patch('/api/assessments/:id', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const cur = (await query('SELECT * FROM assessments WHERE id = $1', [req.params.id]))[0];
  if (!cur || !(await canManageModule(req.user, cur.module_id))) throw new HttpError(404, 'Assignment not found.');
  const f = assessmentFields(req.body || {}, true);
  const cols = Object.keys(f);
  if (!cols.length) throw new HttpError(400, 'Nothing to update.');
  const rows = await query(`UPDATE assessments SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [cur.id, ...Object.values(f)]);
  await audit(req.user.id, 'assessment.updated', 'assessment', cur.id, { fields: cols });
  const a = assessmentToJson(rows[0]);
  if (a.status === 'published') {
    const students = await studentsOfModule(cur.module_id);
    emitTo([...students, 'role:admin'], 'assessment_updated', a);
    if (cur.status === 'draft') for (const s of students) await notify(s, { title: 'New assignment published', body: `${a.title} — due ${a.dueDate}` });
  }
  res.json(a);
});

// ── Grades ───────────────────────────────────────────────────────────────────
const gradeToJson = (g) => ({ id: g.id, assessmentId: g.assessment_id, studentId: g.student_id, mark: Number(g.mark), feedback: g.feedback });

router.get('/api/grades', authenticateToken, async (req, res) => {
  if (req.user.role === 'applicant') return res.json([]);
  if (req.user.role === 'student') {
    return res.json((await query('SELECT * FROM grades WHERE student_id = $1', [req.user.id])).map(gradeToJson));
  }
  const params = [];
  const ids = await visibleModuleIds(req.user);
  const rows = await query(`SELECT g.* FROM grades g JOIN assessments a ON a.id = g.assessment_id WHERE 1=1 ${scope(ids, 'a.module_id', params)}`, params);
  res.json(rows.map(gradeToJson));
});

router.post('/api/grades', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const { assessmentId, studentId } = req.body || {};
  const a = (await query('SELECT * FROM assessments WHERE id = $1', [assessmentId]))[0];
  if (!a || !(await canManageModule(req.user, a.module_id))) throw new HttpError(403, 'You can only grade assessments in your own modules.');
  if (!(await isEnrolled(studentId, a.module_id))) throw new HttpError(400, 'That student is not enrolled in this module.');
  const mark = Number(req.body?.mark);
  if (!Number.isFinite(mark) || mark < 0 || mark > a.total_marks) throw new HttpError(400, `Mark must be between 0 and ${a.total_marks}.`);
  const feedback = str(req.body?.feedback, { field: 'Feedback', max: 4000, required: false });

  const existing = await query('SELECT id, mark FROM grades WHERE assessment_id = $1 AND student_id = $2', [assessmentId, studentId]);
  // Atomic upsert on the natural key: a retried or concurrent save updates the same row.
  const id = (await query(
    `INSERT INTO grades (id, assessment_id, student_id, mark, feedback) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (assessment_id, student_id) DO UPDATE SET mark = EXCLUDED.mark, feedback = EXCLUDED.feedback
     RETURNING id`,
    [newId('g_').slice(0, 40), assessmentId, studentId, mark, feedback]))[0].id;
  await audit(req.user.id, existing.length ? 'grade.updated' : 'grade.recorded', 'grade', id,
    { assessmentId, studentId, from: existing[0] ? Number(existing[0].mark) : undefined, to: mark });

  const grade = { id, assessmentId, studentId, mark, feedback };
  emitTo([studentId, a.module_id && await lecturerOf(a.module_id), 'role:admin'], 'grade_updated', grade);
  await notify(studentId, { title: 'Result published', body: `${a.title}: ${mark}/${a.total_marks}` });
  evaluateStudentRisk(studentId).catch(e => console.error('Early Warning engine error:', e.message));
  res.json(grade);
});

// ── Attendance ───────────────────────────────────────────────────────────────
const attToJson = (a) => ({ id: a.id, studentId: a.student_id, moduleId: a.module_id, attended: a.attended, total: a.total, percentage: Number(a.percentage) });

router.get('/api/attendance', authenticateToken, async (req, res) => {
  if (req.user.role === 'applicant') return res.json([]);
  if (req.user.role === 'student') return res.json((await query('SELECT * FROM attendance WHERE student_id = $1', [req.user.id])).map(attToJson));
  const params = [];
  const rows = await query(`SELECT * FROM attendance WHERE 1=1 ${scope(await visibleModuleIds(req.user), 'module_id', params)}`, params);
  res.json(rows.map(attToJson));
});

router.post('/api/attendance', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const { studentId, moduleId } = req.body || {};
  if (!(await canManageModule(req.user, moduleId))) throw new HttpError(403, 'You can only record attendance for your own modules.');
  if (!(await isEnrolled(studentId, moduleId))) throw new HttpError(400, 'That student is not enrolled in this module.');
  const attended = Number(req.body?.attended);
  const total = Number(req.body?.total);
  if (!Number.isInteger(total) || total < 0 || !Number.isInteger(attended) || attended < 0 || attended > total) {
    throw new HttpError(400, 'Attended sessions must be a whole number between 0 and the total.');
  }
  const percentage = total > 0 ? Number(((attended / total) * 100).toFixed(1)) : 0;
  const id = (await query(
    `INSERT INTO attendance (id, student_id, module_id, attended, total, percentage) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (student_id, module_id) DO UPDATE SET attended = EXCLUDED.attended, total = EXCLUDED.total, percentage = EXCLUDED.percentage
     RETURNING id`,
    [newId('at_').slice(0, 40), studentId, moduleId, attended, total, percentage]))[0].id;
  await audit(req.user.id, 'attendance.recorded', 'attendance', id, { studentId, moduleId, attended, total });
  const at = { id, studentId, moduleId, attended, total, percentage };
  emitTo([studentId, await lecturerOf(moduleId), 'role:admin'], 'attendance_updated', at);
  evaluateStudentRisk(studentId).catch(e => console.error('Early Warning engine error:', e.message));
  res.json(at);
});

// Class register for one session. Saving the same date again updates that session (idempotent).
router.get('/api/attendance/register', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const moduleId = String(req.query.moduleId || '');
  const date = isoDate(String(req.query.date || ''), 'Date');
  if (!(await canManageModule(req.user, moduleId))) throw new HttpError(403, 'You can only view registers for your own modules.');
  const rows = await query('SELECT student_id, present FROM attendance_sessions WHERE module_id = $1 AND session_date = $2', [moduleId, date]);
  res.json({ date, saved: rows.length > 0, present: Object.fromEntries(rows.map(r => [r.student_id, r.present])) });
});

router.post('/api/attendance/register', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const moduleId = str(req.body?.moduleId, { field: 'Module' });
  const date = isoDate(req.body?.date, 'Date');
  if (date > new Date().toISOString().slice(0, 10)) throw new HttpError(400, 'You cannot record attendance for a future date.');
  if (!(await canManageModule(req.user, moduleId))) throw new HttpError(403, 'You can only record attendance for your own modules.');
  const present = req.body?.present && typeof req.body.present === 'object' ? req.body.present : {};
  const students = await studentsOfModule(moduleId);
  if (!students.length) throw new HttpError(400, 'No students are enrolled in this module.');

  // The whole register is saved atomically: either every student's entry is stored or none is.
  const updated = await withTransaction(async (tx) => {
    const out = [];
    for (const studentId of students) {
      await tx(
        `INSERT INTO attendance_sessions (module_id, session_date, student_id, present, recorded_by) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (module_id, session_date, student_id) DO UPDATE SET present = EXCLUDED.present, recorded_by = EXCLUDED.recorded_by, recorded_at = now()`,
        [moduleId, date, studentId, present[studentId] === true, req.user.id]);

      // Aggregate = baseline (figures that existed before registers) + recorded sessions.
      const cur = (await tx('SELECT * FROM attendance WHERE student_id = $1 AND module_id = $2', [studentId, moduleId]))[0];
      const s2 = (await tx(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE present)::int AS attended FROM attendance_sessions WHERE module_id = $1 AND student_id = $2`,
        [moduleId, studentId]))[0];
      const baseA = cur ? (cur.baseline_attended ?? cur.attended) : 0;
      const baseT = cur ? (cur.baseline_total ?? cur.total) : 0;
      const attended = baseA + s2.attended;
      const total = baseT + s2.total;
      const percentage = total > 0 ? Number(((attended / total) * 100).toFixed(1)) : 0;
      const id = (await tx(
        `INSERT INTO attendance (id, student_id, module_id, attended, total, percentage, baseline_attended, baseline_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (student_id, module_id) DO UPDATE SET attended = EXCLUDED.attended, total = EXCLUDED.total, percentage = EXCLUDED.percentage,
           baseline_attended = EXCLUDED.baseline_attended, baseline_total = EXCLUDED.baseline_total
         RETURNING id`,
        [newId('at_').slice(0, 40), studentId, moduleId, attended, total, percentage, baseA, baseT]))[0].id;
      out.push({ id, studentId, moduleId, attended, total, percentage });
    }
    return out;
  });
  for (const at of updated) emitTo([at.studentId, 'role:admin'], 'attendance_updated', at);
  await audit(req.user.id, 'attendance.register_saved', 'module', moduleId, { date, present: Object.values(present).filter(Boolean).length, total: students.length });
  for (const s of students) evaluateStudentRisk(s).catch(e => console.error('Early Warning engine error:', e.message));
  res.json({ date, attendance: updated });
});

// ── Announcements ────────────────────────────────────────────────────────────
const annToJson = (an) => ({ id: an.id, moduleId: an.module_id, title: an.title, body: an.body, postedBy: an.posted_by, date: an.date });

router.get('/api/announcements', authenticateToken, async (req, res) => {
  if (req.user.role === 'applicant') return res.json([]);
  const params = [];
  const rows = await query(`SELECT * FROM announcements WHERE 1=1 ${scope(await visibleModuleIds(req.user), 'module_id', params)} ORDER BY date DESC`, params);
  res.json(rows.map(annToJson));
});

router.post('/api/announcements', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const moduleId = str(req.body?.moduleId, { field: 'Module' });
  if (!(await canManageModule(req.user, moduleId))) throw new HttpError(403, 'You can only post announcements to your own modules.');
  const title = str(req.body?.title, { field: 'Title', max: 255 });
  const body = str(req.body?.body, { field: 'Message', max: 5000 });
  const id = newId('an_').slice(0, 40);
  const date = new Date().toISOString().split('T')[0];
  await query(`INSERT INTO announcements (id, module_id, title, body, posted_by, date) VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, moduleId, title, body, req.user.id, date]);
  await audit(req.user.id, 'announcement.posted', 'announcement', id, { moduleId });
  const ann = { id, moduleId, title, body, postedBy: req.user.id, date };
  emitTo([...(await studentsOfModule(moduleId)), await lecturerOf(moduleId), 'role:admin'], 'new_announcement', ann);
  res.json(ann);
});

// ── Timetable ────────────────────────────────────────────────────────────────
router.get('/api/timetable', authenticateToken, async (req, res) => {
  const rows = await query('SELECT * FROM timetable');
  res.json(rows.map(t => ({ id: t.id, moduleId: t.module_id, day: t.day, time: t.time, room: t.room, type: t.type })));
});

// ── Course materials ─────────────────────────────────────────────────────────
async function materialToJson(m) {
  const f = m.file_id ? await getFileMeta(m.file_id) : null;
  return { id: m.id, moduleId: m.module_id, title: m.title, description: m.description, linkUrl: m.link_url,
    status: m.status, createdAt: m.created_at, publishedAt: m.published_at, file: fileToJson(f) };
}

router.get('/api/materials', authenticateToken, async (req, res) => {
  if (req.user.role === 'applicant') return res.json([]);
  const params = [];
  let where = 'WHERE 1=1' + scope(await visibleModuleIds(req.user), 'module_id', params);
  if (req.user.role === 'student' || req.user.role === 'success_officer') where += ` AND status = 'published'`;
  if (req.query.moduleId) { params.push(String(req.query.moduleId)); where += ` AND module_id = $${params.length}`; }
  const rows = await query(`SELECT * FROM course_materials ${where} ORDER BY created_at DESC`, params);
  res.json(await Promise.all(rows.map(materialToJson)));
});

router.post('/api/modules/:id/materials', authenticateToken, requireRole('lecturer', 'admin'), uploadOne('file'), async (req, res) => {
  const moduleId = req.params.id;
  if (!(await canManageModule(req.user, moduleId))) throw new HttpError(403, 'You can only add materials to your own modules.');
  const title = str(req.body?.title, { field: 'Title', max: 255 });
  const description = str(req.body?.description, { field: 'Description', max: 4000, required: false });
  const status = oneOf(req.body?.status || 'draft', ['draft', 'published'], 'Status');
  const linkUrl = str(req.body?.linkUrl, { field: 'Link', max: 1000, required: false });
  if (linkUrl && !/^https?:\/\//i.test(linkUrl)) throw new HttpError(400, 'Links must start with http:// or https://');
  if (!req.file && !linkUrl) throw new HttpError(400, 'Attach a file or provide a link.');
  const file = req.file ? await storeFile({ file: req.file, allowed: ALLOWED.material, ownerUserId: req.user.id, kind: 'course_material', moduleId }) : null;
  if (file) await query(`UPDATE files SET status = 'active' WHERE id = $1`, [file.id]);
  const id = newId('mat_').slice(0, 40);
  await query(
    `INSERT INTO course_materials (id, module_id, title, description, file_id, link_url, status, created_by, published_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7::varchar,$8, CASE WHEN $7::varchar = 'published' THEN now() ELSE NULL END)`,
    [id, moduleId, title, description, file?.id || null, linkUrl, status, req.user.id]);
  await audit(req.user.id, 'material.created', 'material', id, { moduleId, status });
  const m = await materialToJson((await query('SELECT * FROM course_materials WHERE id = $1', [id]))[0]);
  if (status === 'published') emitTo(await studentsOfModule(moduleId), 'material_published', m);
  res.status(201).json(m);
});

router.patch('/api/materials/:id', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const cur = (await query('SELECT * FROM course_materials WHERE id = $1', [req.params.id]))[0];
  if (!cur || !(await canManageModule(req.user, cur.module_id))) throw new HttpError(404, 'Material not found.');
  const title = req.body?.title === undefined ? cur.title : str(req.body.title, { field: 'Title', max: 255 });
  const description = req.body?.description === undefined ? cur.description : str(req.body.description, { field: 'Description', max: 4000, required: false });
  const status = req.body?.status === undefined ? cur.status : oneOf(req.body.status, ['draft', 'published'], 'Status');
  const rows = await query(
    `UPDATE course_materials SET title = $2, description = $3, status = $4::varchar,
       published_at = CASE WHEN $4::varchar = 'published' THEN COALESCE(published_at, now()) ELSE NULL END
     WHERE id = $1 RETURNING *`, [cur.id, title, description, status]);
  await audit(req.user.id, 'material.updated', 'material', cur.id, { status });
  const m = await materialToJson(rows[0]);
  if (status === 'published' && cur.status !== 'published') {
    for (const s of await studentsOfModule(cur.module_id)) await notify(s, { title: 'New course material', body: title });
    emitTo(await studentsOfModule(cur.module_id), 'material_published', m);
  }
  res.json(m);
});

router.delete('/api/materials/:id', authenticateToken, requireRole('lecturer', 'admin'), async (req, res) => {
  const cur = (await query('SELECT * FROM course_materials WHERE id = $1', [req.params.id]))[0];
  if (!cur || !(await canManageModule(req.user, cur.module_id))) throw new HttpError(404, 'Material not found.');
  if (cur.file_id) { const f = await getFileMeta(cur.file_id); if (f) await deleteFile(f); }
  await query('DELETE FROM course_materials WHERE id = $1', [cur.id]);
  await audit(req.user.id, 'material.deleted', 'material', cur.id, { moduleId: cur.module_id, title: cur.title });
  res.json({ success: true });
});

// ── Assignment submissions ───────────────────────────────────────────────────
async function submissionToJson(s) {
  return { id: s.id, assessmentId: s.assessment_id, studentId: s.student_id, submittedAt: s.submitted_at, isLate: !!s.is_late,
    file: fileToJson(await getFileMeta(s.file_id)), studentName: s.student_name };
}

router.post('/api/assessments/:id/submission', authenticateToken, requireRole('student'), uploadOne('file'), async (req, res) => {
  const a = (await query('SELECT * FROM assessments WHERE id = $1', [req.params.id]))[0];
  if (!a || !(await isEnrolled(req.user.id, a.module_id)) || (a.status || 'published') !== 'published') throw new HttpError(404, 'Assignment not found.');
  if (!a.allow_submission) throw new HttpError(409, 'This assessment does not accept online submissions.');
  const file = await storeFile({ file: req.file, allowed: ALLOWED.submission, ownerUserId: req.user.id, kind: 'submission',
    moduleId: a.module_id, assessmentId: a.id });
  const isLate = Date.now() > Date.parse(`${a.due_date}T23:59:59`);
  const prev = (await query('SELECT * FROM submissions WHERE assessment_id = $1 AND student_id = $2', [a.id, req.user.id]))[0];
  await query(
    `INSERT INTO submissions (id, assessment_id, student_id, file_id, submitted_at, is_late) VALUES ($1,$2,$3,$4, now(), $5)
     ON CONFLICT (assessment_id, student_id) DO UPDATE SET file_id = EXCLUDED.file_id, submitted_at = now(), is_late = EXCLUDED.is_late`,
    [newId('sub_').slice(0, 40), a.id, req.user.id, file.id, isLate]);
  if (prev) { const old = await getFileMeta(prev.file_id); if (old) await deleteFile(old); }
  await audit(req.user.id, prev ? 'submission.replaced' : 'submission.created', 'assessment', a.id, { isLate, fileId: file.id });
  const s = (await query('SELECT * FROM submissions WHERE assessment_id = $1 AND student_id = $2', [a.id, req.user.id]))[0];
  emitTo(await lecturerOf(a.module_id), 'submission_received', { assessmentId: a.id, studentId: req.user.id });
  res.status(201).json(await submissionToJson(s));
});

router.get('/api/submissions', authenticateToken, async (req, res) => {
  if (req.user.role === 'student') {
    const rows = await query('SELECT * FROM submissions WHERE student_id = $1', [req.user.id]);
    return res.json(await Promise.all(rows.map(submissionToJson)));
  }
  const assessmentId = String(req.query.assessmentId || '');
  const a = (await query('SELECT * FROM assessments WHERE id = $1', [assessmentId]))[0];
  if (!a || !(await canManageModule(req.user, a.module_id))) throw new HttpError(404, 'Assignment not found.');
  const rows = await query(`SELECT s.*, u.name AS student_name FROM submissions s JOIN users u ON u.id = s.student_id
                            WHERE s.assessment_id = $1 ORDER BY s.submitted_at ASC`, [a.id]);
  res.json(await Promise.all(rows.map(submissionToJson)));
});

export { lecturerModuleIds };
export default router;
