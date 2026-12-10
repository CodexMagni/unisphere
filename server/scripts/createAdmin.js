// Create a real (non-demo) administrator account.
// Usage: npm run create-admin -- "Full Name" admin@yourschool.ac.za
// Prints a one-time activation link (valid 72h) to this terminal; the admin sets their own password.
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { query } from '../db.js';
import { runMigrations } from '../migrations.js';
import { createToken } from '../tokens.js';
import { appUrl } from '../mailer.js';
import { audit, newId } from '../services.js';

const [name, emailArg] = process.argv.slice(2);
const email = String(emailArg || '').trim().toLowerCase();
if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
  console.error('Usage: npm run create-admin -- "Full Name" admin@yourschool.ac.za');
  process.exit(1);
}

await runMigrations();
const existing = await query('SELECT id, role FROM users WHERE LOWER(email) = $1', [email]);
let id = existing[0]?.id;
if (existing.length && existing[0].role !== 'admin') {
  console.error(`A ${existing[0].role} account already uses ${email}. Choose another email.`);
  process.exit(1);
}
if (!id) {
  id = newId('u_');
  const placeholder = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
  const initials = name.split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();
  await query(
    `INSERT INTO users (id, name, email, password, role, status, avatar, faculty, email_verified, is_demo)
     VALUES ($1,$2,$3,$4,'admin','invited',$5,'Administration',FALSE,FALSE)`, [id, name, email, placeholder, initials]);
  await audit(null, 'user.invited', 'user', id, { role: 'admin', via: 'create-admin script' });
}
const raw = await createToken(id, 'activate');
console.log(`\n✅ Admin account ready for ${email}.`);
console.log(`Open this link within 72 hours to set the password (single use):\n\n  ${appUrl(`/reset-password?token=${raw}&activate=1`)}\n`);
process.exit(0);
