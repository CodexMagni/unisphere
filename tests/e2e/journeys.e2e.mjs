// Browser end-to-end tests: drives an installed Chrome/Edge against the production build.
// Run with: npm run test:e2e   (builds the frontend first)
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const PORT = 5099;
const BASE = `http://localhost:${PORT}`;
const BROWSERS = [
  process.env.E2E_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = BROWSERS.find(p => existsSync(p));
if (!executablePath) { console.error('No Chrome/Edge found. Set E2E_BROWSER to a Chromium-based browser.'); process.exit(2); }

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const results = [];
let failures = 0;
async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push(`✔ ${name} (${Date.now() - t0}ms)`);
  } catch (err) {
    failures++;
    results.push(`✖ ${name}\n    ${String(err.message).split('\n').slice(0, 4).join('\n    ')}`);
  }
  console.log(results.at(-1));
}

// ── Start the production server on an in-memory database ──
const srv = spawn(process.execPath, ['tests/e2e/server.mjs'], { env: { ...process.env, E2E_PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
srv.stdout.on('data', d => { serverLog += d; });
srv.stderr.on('data', d => { serverLog += d; });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`Server did not start:\n${serverLog}`)), 120000);
  const check = setInterval(() => { if (serverLog.includes('E2E_SERVER_READY')) { clearTimeout(t); clearInterval(check); resolve(); } }, 200);
  srv.on('exit', code => { clearTimeout(t); clearInterval(check); reject(new Error(`Server exited (${code}):\n${serverLog}`)); });
});

const browser = await chromium.launch({ executablePath, headless: true });

/** New isolated browser session that records console errors and uncaught page errors. */
async function session(viewport = { width: 1366, height: 860 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    // External images (e.g. stock photos) may fail offline; only our own app's errors count.
    if (url && !url.startsWith(BASE)) return;
    if (/Failed to load resource/.test(m.text()) && !url.startsWith(BASE)) return;
    page.errors.push(`console: ${m.text()}`);
  });
  return { context, page };
}
const noErrors = (page, where) => {
  if (page.errors.length) throw new Error(`${where}: ${page.errors.join(' | ')}`);
};
async function signIn(page, email, password, expectPath) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(u => u.pathname.startsWith(expectPath), { timeout: 15000 });
}
const confirmDialog = (page, name) => page.getByRole('dialog').getByRole('button', { name }).click();

const applicantEmail = `e2e.applicant.${Date.now()}@example.com`;

try {
  await step('Landing page shows programmes and an obvious Apply path', async () => {
    const { page, context } = await session();
    await page.goto(BASE);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.locator('.landing-course-card').first().waitFor({ timeout: 15000 });
    if ((await page.locator('.landing-course-card').count()) < 1) throw new Error('no programmes listed');
    await page.getByRole('link', { name: /Apply now/ }).first().waitFor();
    noErrors(page, 'landing');
    await context.close();
  });

  const applicant = await session();
  await step('Applicant creates an account through the 3-step application form', async () => {
    const { page } = applicant;
    await page.goto(`${BASE}/register`);
    await page.getByRole('radio').first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
    // Validation: continuing with empty details shows errors and stays on the step
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Enter your full legal name.').waitFor();
    await page.getByLabel('Full legal name').fill('Eddie Endtoend');
    await page.getByLabel('Personal email').fill(applicantEmail);
    await page.getByLabel('Mobile number').fill('+27 82 555 0199');
    await page.getByLabel('ID or passport number').fill('9902025009081');
    await page.getByLabel('Date of birth').fill('1999-02-02');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Password', { exact: true }).fill('Secret123');
    await page.getByLabel('Confirm password').fill('Secret123');
    await page.getByText('I have read the privacy notice').click();
    await page.getByRole('button', { name: /Create account/ }).click();
    await page.waitForURL(u => u.pathname === '/applicant', { timeout: 15000 });
    await page.getByText('Your account is ready.').waitFor();
    noErrors(page, 'apply');
  });

  await step('Applicant uploads documents (real upload, confirmed by server) and submits', async () => {
    const { page } = applicant;
    await page.setInputFiles('#file-id_document', { name: 'id.pdf', mimeType: 'application/pdf', buffer: PDF });
    await page.getByText('id.pdf uploaded and saved.').waitFor({ timeout: 15000 });
    await page.setInputFiles('#file-academic_record', { name: 'matric.pdf', mimeType: 'application/pdf', buffer: PDF });
    await page.getByText('matric.pdf uploaded and saved.').waitFor({ timeout: 15000 });
    // A fake PDF is rejected with a clear error, not a fake success
    await page.setInputFiles('#file-proof_of_address', { name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not really a pdf') });
    await page.getByText(/file type is not accepted/i).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Submit application' }).first().click();
    await confirmDialog(page, 'Submit application');
    await page.locator('.badge', { hasText: 'Submitted' }).first().waitFor({ timeout: 15000 });
    noErrors(page, 'applicant upload/submit');
  });

  await step('After a reload the application and files are still there (read from the database)', async () => {
    const { page } = applicant;
    await page.reload();
    await page.locator('.badge', { hasText: 'Submitted' }).first().waitFor({ timeout: 15000 });
    await page.getByText('id.pdf', { exact: true }).waitFor();
    await page.getByText('matric.pdf', { exact: true }).waitFor();
    noErrors(page, 'applicant reload');
  });

  await step('Applicant cannot open staff pages (redirected)', async () => {
    const { page } = applicant;
    await page.goto(`${BASE}/admin/applications`);
    await page.waitForURL(u => u.pathname === '/applicant', { timeout: 10000 });
  });

  const admin = await session();
  await step('Admin reviews: verifies documents and approves', async () => {
    const { page } = admin;
    await signIn(page, 'admin@unisphere.ac.za', 'Admin@123', '/admin');
    await page.goto(`${BASE}/admin/applications`);
    await page.getByRole('listitem').filter({ hasText: 'Eddie Endtoend' }).click();
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Verify', exact: true }).first().click();
      await confirmDialog(page, 'Mark verified');
      await page.waitForTimeout(400);
    }
    await page.getByRole('button', { name: 'Approve' }).click();
    await confirmDialog(page, 'Approve');
    await page.getByText(/Registration unlocks once/).waitFor({ timeout: 15000 });
    noErrors(page, 'admin review');
  });

  await step('Approved applicant uploads payment proof; admin verifies and completes registration once', async () => {
    await applicant.page.reload();
    await applicant.page.setInputFiles('#file-payment_proof', { name: 'proof.pdf', mimeType: 'application/pdf', buffer: PDF });
    await applicant.page.getByText('proof.pdf uploaded and saved.').waitFor({ timeout: 15000 });

    const { page } = admin;
    await page.reload();
    await page.getByRole('tab', { name: /Approved/ }).click();
    await page.getByRole('listitem').filter({ hasText: 'Eddie Endtoend' }).click();
    await page.getByRole('button', { name: 'Verify', exact: true }).first().click();
    await confirmDialog(page, 'Mark verified');
    await page.getByRole('button', { name: 'Complete registration' }).click({ timeout: 15000 });
    await confirmDialog(page, 'Complete registration');
    await page.locator('.badge', { hasText: 'Registered' }).first().waitFor({ timeout: 15000 });
    noErrors(page, 'admin registration');
  });

  await step('Registered applicant sees confirmation and opens the student portal', async () => {
    const { page } = applicant;
    await page.reload();
    await page.getByText('You are registered!').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Open the student portal' }).click();
    await page.waitForURL(u => u.pathname.startsWith('/student'), { timeout: 15000 });
    noErrors(page, 'student portal');
  });

  // Every page for every role renders without errors.
  const ROLE_PAGES = {
    admin: ['admin@unisphere.ac.za', 'Admin@123', '/admin', ['/admin', '/admin/applications', '/admin/students', '/admin/lecturers', '/admin/programmes', '/admin/curriculum', '/admin/reports', '/admin/email-system', '/admin/audit', '/admin/messages', '/admin/notifications', '/me']],
    lecturer: ['lecturer@unisphere.ac.za', 'Lecture@123', '/lecturer', ['/lecturer', '/lecturer/modules', '/lecturer/content', '/lecturer/grades', '/lecturer/attendance', '/lecturer/at-risk', '/lecturer/messages', '/me']],
    student: ['student@unisphere.ac.za', 'Student@123', '/student', ['/student', '/student/modules', '/student/coursework', '/student/timetable', '/student/grades', '/student/messages', '/student/notifications', '/me']],
    success_officer: ['success@unisphere.ac.za', 'Success@123', '/success', ['/success', '/success/risk-cases', '/success/interventions', '/success/students', '/success/messages', '/success/notifications', '/me']],
  };
  for (const [role, [email, pw, home, paths]] of Object.entries(ROLE_PAGES)) {
    await step(`Every ${role.replace('_', ' ')} page renders without errors (${paths.length} pages)`, async () => {
      const { page, context } = await session();
      await signIn(page, email, pw, home);
      for (const p of paths) {
        await page.goto(`${BASE}${p}`);
        await page.locator('.page-header').first().waitFor({ timeout: 15000 });
        await page.waitForLoadState('networkidle').catch(() => {});
        if (!new URL(page.url()).pathname.startsWith(p)) throw new Error(`${p} redirected to ${page.url()}`);
        noErrors(page, p);
      }
      await context.close();
    });
  }

  await step('Lecturer saves an attendance register and it persists after reload', async () => {
    const { page, context } = await session();
    await signIn(page, 'lecturer@unisphere.ac.za', 'Lecture@123', '/lecturer');
    await page.goto(`${BASE}/lecturer/attendance`);
    await page.getByRole('button', { name: 'Mark All Present' }).click();
    await page.getByRole('button', { name: /Save Register|Update Register/ }).click();
    await page.getByText('Register saved').waitFor({ timeout: 15000 });
    await page.reload();
    await page.getByRole('button', { name: 'Update Register' }).waitFor({ timeout: 15000 });
    noErrors(page, 'attendance');
    await context.close();
  });

  await step('Mobile layout (375px): no horizontal overflow; navigation menu opens', async () => {
    const { page, context } = await session({ width: 375, height: 812 });
    for (const p of ['/', '/register', '/login']) {
      await page.goto(`${BASE}${p}`);
      await page.waitForLoadState('networkidle').catch(() => {});
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 2) throw new Error(`${p} overflows horizontally by ${overflow}px`);
    }
    await signIn(page, 'student@unisphere.ac.za', 'Student@123', '/student');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 2) throw new Error(`/student overflows horizontally by ${overflow}px`);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('link', { name: 'Coursework' }).click();
    await page.waitForURL(u => u.pathname === '/student/coursework');
    noErrors(page, 'mobile');
    await context.close();
  });
} finally {
  await browser.close();
  srv.kill();
}

console.log(`\n${results.length - failures} passed, ${failures} failed (browser: ${executablePath.split(/[\\/]/).pop()})`);
process.exit(failures ? 1 : 0);
