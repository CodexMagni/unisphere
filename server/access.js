import crypto from 'crypto';
import { query } from './db.js';

export const STAFF_ROLES = ['admin', 'lecturer', 'success_officer'];

export async function lecturerModuleIds(userId) {
  const rows = await query('SELECT id FROM modules WHERE lecturer_id = $1', [userId]);
  return rows.map(r => r.id);
}

export async function studentModuleIds(userId) {
  const rows = await query(`SELECT module_id FROM enrolments WHERE student_id = $1 AND status = 'active'`, [userId]);
  return rows.map(r => r.module_id);
}

/** Module ids the viewer may see teaching data for. `null` means "all modules". */
export async function visibleModuleIds(user) {
  if (user.role === 'admin' || user.role === 'success_officer') return null;
  if (user.role === 'lecturer') return lecturerModuleIds(user.id);
  if (user.role === 'student') return studentModuleIds(user.id);
  return [];
}

export async function canManageModule(user, moduleId) {
  if (!moduleId) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'lecturer') return false;
  const rows = await query('SELECT 1 FROM modules WHERE id = $1 AND lecturer_id = $2', [moduleId, user.id]);
  return rows.length > 0;
}

export async function isEnrolled(studentId, moduleId) {
  const rows = await query(
    `SELECT 1 FROM enrolments WHERE student_id = $1 AND module_id = $2 AND status = 'active'`, [studentId, moduleId]);
  return rows.length > 0;
}

/** Student ids a lecturer teaches (enrolled in any of their modules). */
export async function lecturerStudentIds(userId) {
  const rows = await query(
    `SELECT DISTINCT e.student_id FROM enrolments e JOIN modules m ON m.id = e.module_id
     WHERE m.lecturer_id = $1 AND e.status = 'active'`, [userId]);
  return rows.map(r => r.student_id);
}

const parseJson = (v, fallback) => (typeof v === 'string' ? JSON.parse(v) : (v ?? fallback));

/**
 * Serialise a user for a given viewer. Contact/identity details are only shown to the user
 * themself and admins; support staff get contact details for students; everyone else gets
 * directory-level fields only. Password hashes and ID numbers are never included in lists.
 */
export function userToJson(u, viewer) {
  const base = {
    id: u.id,
    name: u.name,
    role: u.role,
    avatar: u.avatar,
    faculty: u.faculty,
    studentId: u.student_id,
    programme: u.programme,
    year: u.year,
    email: u.role === 'student' ? (u.student_email || u.email) : u.email,
    studentEmail: u.student_email || u.email,
    photoFileId: u.photo_file_id || null,
    modules: parseJson(u.modules, []),
  };
  const self = viewer && viewer.id === u.id;
  const admin = viewer?.role === 'admin';
  const support = viewer?.role === 'success_officer' && u.role === 'student';
  if (self || admin || support) {
    Object.assign(base, { personalEmail: u.personal_email, phone: u.phone, status: u.status });
  }
  if (self || admin) {
    Object.assign(base, {
      address: u.address,
      dateOfBirth: u.date_of_birth,
      studyMode: u.study_mode,
      emailVerified: u.email_verified !== false,
      marketingOptIn: !!u.marketing_opt_in,
    });
  }
  return base;
}

/** Who may message whom. Students can't message other students; lecturers message their own students. */
export async function canMessage(sender, recipientId) {
  if (sender.id === recipientId) return false;
  const rows = await query('SELECT id, role FROM users WHERE id = $1', [recipientId]);
  if (!rows.length) return false;
  const target = rows[0];
  if (sender.role === 'admin' || sender.role === 'success_officer') return target.role !== 'applicant';
  if (sender.role === 'lecturer') {
    if (target.role !== 'student') return target.role !== 'applicant';
    return (await lecturerStudentIds(sender.id)).includes(target.id);
  }
  if (sender.role === 'student') {
    if (target.role === 'admin' || target.role === 'success_officer') return true;
    if (target.role === 'lecturer') {
      const rows2 = await query(
        `SELECT 1 FROM modules m JOIN enrolments e ON e.module_id = m.id
         WHERE m.lecturer_id = $1 AND e.student_id = $2 AND e.status = 'active' LIMIT 1`, [target.id, sender.id]);
      return rows2.length > 0;
    }
    return false;
  }
  return false; // applicants use application messages instead
}

/** Deterministic, fixed-length enrolment id: enrolling the same student twice is a no-op. */
export function enrolmentId(studentId, moduleId) {
  return `e_${crypto.createHash('sha256').update(`${studentId}|${moduleId}`).digest('hex').slice(0, 40)}`;
}
