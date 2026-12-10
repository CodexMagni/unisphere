// Starts the real production server (built frontend + API) on an in-memory PostgreSQL loaded with
// the demo data, for browser end-to-end tests. Never touches the real database or sends email.
const port = Number(process.env.E2E_PORT || 5099);
Object.assign(process.env, {
  NODE_ENV: 'production',
  DB_DRIVER: 'pglite',
  MAIL_DRIVER: 'memory',
  UNISPHERE_NO_LISTEN: '1',
  JWT_SECRET: 'e2e-only-secret',
  FILE_STORAGE: 'database',
  APP_URL: `http://localhost:${port}`,
  ENABLE_DEMO_ACCOUNTS: 'false',
  BREVO_API_KEY: '',
  SMTP_USER: '',
});

const { server, ready } = await import('../../server/index.js');
const { seedDatabase } = await import('../../server/seed.js');
const { query } = await import('../../server/db.js');

await ready;
await seedDatabase();
// In this throwaway test database only, let the seeded accounts sign in with their seed passwords.
await query('UPDATE users SET is_demo = FALSE');
server.listen(port, () => console.log(`E2E_SERVER_READY http://localhost:${port}`));
