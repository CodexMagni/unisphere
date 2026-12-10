import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { query, execScript } from './db.js';
import { USERS as SEED_USERS } from '../src/data/seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Additive, idempotent migrations. Never drop tables or delete records here.
const MIGRATIONS = [
  // users
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS student_email VARCHAR(255)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS personal_email VARCHAR(255)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(50)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS id_number VARCHAR(50)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth VARCHAR(50)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS study_mode VARCHAR(50) DEFAULT 'Full-time'`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS documents JSONB DEFAULT '[]'::jsonb`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'active'`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT TRUE`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN DEFAULT FALSE`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS marketing_opt_in_at TIMESTAMPTZ`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_file_id VARCHAR(64)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_demo BOOLEAN DEFAULT FALSE`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now()`,
  // Bumped on password reset / account disable so every existing session is signed out.
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (LOWER(email))`,

  // programmes & terms
  `ALTER TABLE programmes ADD COLUMN IF NOT EXISTS code VARCHAR(20)`,
  `ALTER TABLE programmes ADD COLUMN IF NOT EXISTS full_description TEXT`,
  `ALTER TABLE programmes ADD COLUMN IF NOT EXISTS career_opportunities JSONB DEFAULT '[]'::jsonb`,
  `ALTER TABLE programmes ADD COLUMN IF NOT EXISTS requirements JSONB DEFAULT '{}'::jsonb`,
  `ALTER TABLE programmes ADD COLUMN IF NOT EXISTS intake_date VARCHAR(20)`,
  `ALTER TABLE programmes ADD COLUMN IF NOT EXISTS application_deadline VARCHAR(20)`,
  `ALTER TABLE programmes ADD COLUMN IF NOT EXISTS is_open BOOLEAN DEFAULT TRUE`,
  `CREATE TABLE IF NOT EXISTS terms (
     id VARCHAR(50) PRIMARY KEY,
     name VARCHAR(100) NOT NULL,
     start_date VARCHAR(20) NOT NULL,
     end_date VARCHAR(20) NOT NULL,
     created_at TIMESTAMPTZ DEFAULT now()
   )`,
  `ALTER TABLE modules ADD COLUMN IF NOT EXISTS term_id VARCHAR(50)`,

  // applications
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS phone VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS id_number VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS date_of_birth VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS address TEXT`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS study_mode VARCHAR(50) DEFAULT 'Full-time'`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS year INTEGER DEFAULT 1`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS user_id VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS student_id VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS student_email VARCHAR(255)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS personal_email VARCHAR(255)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS applicant_user_id VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS programme_id VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now()`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS decided_by VARCHAR(50)`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ`,
  `ALTER TABLE applications ADD COLUMN IF NOT EXISTS decision_reason TEXT`,
  // Only one open application per applicant account (guards against duplicate submissions).
  `CREATE UNIQUE INDEX IF NOT EXISTS applications_one_open_per_applicant
     ON applications (applicant_user_id)
     WHERE status IN ('draft','submitted','under_review','info_required','approved','registering')`,
  // Map legacy status names to the new workflow.
  `UPDATE applications SET status = 'info_required' WHERE status = 'pending_docs'`,
  `UPDATE applications SET status = 'registered' WHERE status = 'accepted'`,
  // Plaintext passwords must never be stored.
  `DO $$ BEGIN
     IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='applications' AND column_name='raw_password') THEN
       UPDATE applications SET raw_password = NULL WHERE raw_password IS NOT NULL;
     END IF;
   END $$`,
  `CREATE SEQUENCE IF NOT EXISTS student_number_seq START 10000`,

  // private files: metadata + bytes in separate tables so listings never load file contents
  `CREATE TABLE IF NOT EXISTS files (
     id VARCHAR(64) PRIMARY KEY,
     owner_user_id VARCHAR(50) NOT NULL,
     application_id VARCHAR(50),
     module_id VARCHAR(50),
     assessment_id VARCHAR(50),
     kind VARCHAR(40) NOT NULL,
     doc_type VARCHAR(40),
     original_name VARCHAR(255) NOT NULL,
     mime_type VARCHAR(100) NOT NULL,
     size_bytes INTEGER NOT NULL,
     sha256 VARCHAR(64) NOT NULL,
     storage_driver VARCHAR(20) NOT NULL,
     storage_key VARCHAR(255) NOT NULL,
     status VARCHAR(30) NOT NULL DEFAULT 'pending',
     review_note TEXT,
     reviewed_by VARCHAR(50),
     reviewed_at TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     deleted_at TIMESTAMPTZ
   )`,
  `CREATE INDEX IF NOT EXISTS files_application_idx ON files (application_id)`,
  `CREATE TABLE IF NOT EXISTS file_blobs (
     storage_key VARCHAR(255) PRIMARY KEY,
     data BYTEA NOT NULL
   )`,

  `CREATE TABLE IF NOT EXISTS application_notes (
     id VARCHAR(64) PRIMARY KEY,
     application_id VARCHAR(50) NOT NULL,
     author_id VARCHAR(50) NOT NULL,
     visibility VARCHAR(20) NOT NULL,
     body TEXT NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,

  `CREATE TABLE IF NOT EXISTS audit_log (
     id VARCHAR(64) PRIMARY KEY,
     actor_id VARCHAR(50),
     action VARCHAR(80) NOT NULL,
     entity_type VARCHAR(40) NOT NULL,
     entity_id VARCHAR(80),
     details JSONB DEFAULT '{}'::jsonb,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS audit_entity_idx ON audit_log (entity_type, entity_id)`,

  `CREATE TABLE IF NOT EXISTS auth_tokens (
     id VARCHAR(64) PRIMARY KEY,
     user_id VARCHAR(50) NOT NULL,
     purpose VARCHAR(30) NOT NULL,
     token_hash VARCHAR(64) NOT NULL UNIQUE,
     expires_at TIMESTAMPTZ NOT NULL,
     used_at TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,

  // teaching & learning
  `ALTER TABLE assessments ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'published'`,
  `ALTER TABLE assessments ADD COLUMN IF NOT EXISTS description TEXT`,
  `ALTER TABLE assessments ADD COLUMN IF NOT EXISTS allow_submission BOOLEAN DEFAULT FALSE`,
  `ALTER TABLE assessments ADD COLUMN IF NOT EXISTS created_by VARCHAR(50)`,
  `CREATE TABLE IF NOT EXISTS course_materials (
     id VARCHAR(64) PRIMARY KEY,
     module_id VARCHAR(50) NOT NULL,
     title VARCHAR(255) NOT NULL,
     description TEXT,
     file_id VARCHAR(64),
     link_url TEXT,
     status VARCHAR(20) NOT NULL DEFAULT 'draft',
     created_by VARCHAR(50) NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     published_at TIMESTAMPTZ
   )`,
  `CREATE TABLE IF NOT EXISTS submissions (
     id VARCHAR(64) PRIMARY KEY,
     assessment_id VARCHAR(50) NOT NULL,
     student_id VARCHAR(50) NOT NULL,
     file_id VARCHAR(64) NOT NULL,
     submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     is_late BOOLEAN DEFAULT FALSE,
     UNIQUE (assessment_id, student_id)
   )`,

  // Per-session attendance registers. The aggregate `attendance` row keeps any figures that existed
  // before registers were introduced as a baseline, so history is preserved.
  `CREATE TABLE IF NOT EXISTS attendance_sessions (
     module_id VARCHAR(50) NOT NULL,
     session_date VARCHAR(10) NOT NULL,
     student_id VARCHAR(50) NOT NULL,
     present BOOLEAN NOT NULL,
     recorded_by VARCHAR(50),
     recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (module_id, session_date, student_id)
   )`,
  `ALTER TABLE attendance ADD COLUMN IF NOT EXISTS baseline_attended INTEGER`,
  `ALTER TABLE attendance ADD COLUMN IF NOT EXISTS baseline_total INTEGER`,

  // email outbox
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(200)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS email_queue_idem_idx ON email_queue (idempotency_key)`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS category VARCHAR(20) DEFAULT 'transactional'`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS provider VARCHAR(20)`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS provider_message_id VARCHAR(200)`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS body_text TEXT`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS sensitive BOOLEAN DEFAULT FALSE`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now()`,
  `ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS user_id VARCHAR(50)`,
];

// ── Integrity: one row per natural key, so retried requests can't create duplicates ──
MIGRATIONS.push(
  `CREATE UNIQUE INDEX IF NOT EXISTS enrolments_student_module_uq ON enrolments (student_id, module_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS grades_assessment_student_uq ON grades (assessment_id, student_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS attendance_student_module_uq ON attendance (student_id, module_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS risk_cases_student_uq ON risk_cases (student_id)`,
  // Stored results of create requests that carried an Idempotency-Key header.
  `CREATE TABLE IF NOT EXISTS idempotency_keys (
     user_id VARCHAR(50) NOT NULL,
     key VARCHAR(100) NOT NULL,
     method VARCHAR(10) NOT NULL,
     path VARCHAR(300) NOT NULL,
     status_code INTEGER,
     response JSONB,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (user_id, key)
   )`,
  `DELETE FROM idempotency_keys WHERE created_at < now() - interval '2 days'`,
);

// Checks and foreign keys are added NOT VALID: enforced for every new or changed row,
// without rejecting or rewriting historic data.
const CONSTRAINTS = [
  ['grades', 'grades_mark_nonneg', 'CHECK (mark >= 0)'],
  ['attendance', 'attendance_counts_valid', 'CHECK (attended >= 0 AND total >= 0 AND attended <= total)'],
  ['applications', 'applications_status_valid', `CHECK (status IN ('draft','submitted','under_review','info_required','approved','registering','registered','rejected'))`],
  ['files', 'files_status_valid', `CHECK (status IN ('pending','active','verified','needs_replacement','replaced','deleted'))`],
  ['enrolments', 'enrolments_status_valid', `CHECK (status IN ('active','withdrawn','completed'))`],
  ['course_materials', 'materials_status_valid', `CHECK (status IN ('draft','published'))`],
  ['enrolments', 'enrolments_student_fk', 'FOREIGN KEY (student_id) REFERENCES users(id)'],
  ['enrolments', 'enrolments_module_fk', 'FOREIGN KEY (module_id) REFERENCES modules(id)'],
  ['grades', 'grades_assessment_fk', 'FOREIGN KEY (assessment_id) REFERENCES assessments(id)'],
  ['grades', 'grades_student_fk', 'FOREIGN KEY (student_id) REFERENCES users(id)'],
  ['attendance', 'attendance_student_fk', 'FOREIGN KEY (student_id) REFERENCES users(id)'],
  ['attendance', 'attendance_module_fk', 'FOREIGN KEY (module_id) REFERENCES modules(id)'],
  ['attendance_sessions', 'att_sessions_student_fk', 'FOREIGN KEY (student_id) REFERENCES users(id)'],
  ['attendance_sessions', 'att_sessions_module_fk', 'FOREIGN KEY (module_id) REFERENCES modules(id)'],
  ['application_notes', 'app_notes_application_fk', 'FOREIGN KEY (application_id) REFERENCES applications(id)'],
  ['files', 'files_application_fk', 'FOREIGN KEY (application_id) REFERENCES applications(id)'],
  ['course_materials', 'materials_module_fk', 'FOREIGN KEY (module_id) REFERENCES modules(id)'],
  ['course_materials', 'materials_file_fk', 'FOREIGN KEY (file_id) REFERENCES files(id)'],
  ['submissions', 'submissions_assessment_fk', 'FOREIGN KEY (assessment_id) REFERENCES assessments(id)'],
  ['submissions', 'submissions_student_fk', 'FOREIGN KEY (student_id) REFERENCES users(id)'],
  ['submissions', 'submissions_file_fk', 'FOREIGN KEY (file_id) REFERENCES files(id)'],
  ['messages', 'messages_from_fk', 'FOREIGN KEY (from_id) REFERENCES users(id)'],
  ['messages', 'messages_to_fk', 'FOREIGN KEY (to_id) REFERENCES users(id)'],
  ['notifications', 'notifications_user_fk', 'FOREIGN KEY (user_id) REFERENCES users(id)'],
];
for (const [table, name, def] of CONSTRAINTS) {
  MIGRATIONS.push(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${name}') THEN
      ALTER TABLE ${table} ADD CONSTRAINT ${name} ${def} NOT VALID;
    END IF;
  END $$`);
}

export async function runMigrations({ includeBaseSchema = true } = {}) {
  if (includeBaseSchema) {
    await execScript(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8'));
  }
  let failures = 0;
  for (const mig of MIGRATIONS) {
    try {
      await query(mig);
    } catch (e) {
      failures++;
      console.error(`❌ Migration failed: ${mig.split('\n')[0].slice(0, 100)}\n   ${e.message}`);
    }
  }

  // Seeded demo accounts are flagged so they can be disabled outside demo mode.
  await query(`UPDATE users SET is_demo = TRUE WHERE id = ANY($1) AND is_demo IS DISTINCT FROM TRUE`,
    [SEED_USERS.map(u => u.id)]);

  // Hash any legacy plaintext passwords in place.
  const plain = await query(`SELECT id, password FROM users WHERE password NOT LIKE '$2%'`);
  for (const u of plain) {
    await query('UPDATE users SET password = $1 WHERE id = $2', [await bcrypt.hash(u.password, 10), u.id]);
  }
  if (plain.length) console.log(`🔐 Hashed ${plain.length} legacy plaintext password(s).`);

  console.log(failures ? `⚠️ Migrations finished with ${failures} failure(s).` : '✅ UniSphere database schema migrations checked & ready.');
}
