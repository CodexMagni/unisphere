import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server as SocketIOServer } from 'socket.io';
import { query, sql } from './db.js';
import { seedDatabase } from './seed.js';
import { authenticateToken, requireRole, userFromToken } from './authMiddleware.js';
import { runMigrations } from './migrations.js';
import { setIO } from './services.js';
import { errorHandler } from './http.js';
import accountRoutes from './routes/account.js';
import admissionsRoutes, { importLegacyUploads, runRetention } from './routes/admissions.js';
import learningRoutes from './routes/learning.js';
import communityRoutes from './routes/community.js';

dotenv.config({ quiet: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 5000;
// Same-origin by default (Vite proxies /api in development). Set CORS_ORIGIN for a separate frontend host.
const corsOrigin = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map(s => s.trim()) : false;

export const app = express();
export const server = http.createServer(app);

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
  });
  next();
});
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '200kb' }));

// ── Real-time: sockets must present a valid JWT; they join only their own rooms ──
const io = new SocketIOServer(server, { cors: { origin: corsOrigin } });
io.use(async (socket, next) => {
  const user = await userFromToken(socket.handshake.auth?.token).catch(() => null);
  if (!user) return next(new Error('unauthorised'));
  socket.data.user = user;
  next();
});
io.on('connection', (socket) => {
  const u = socket.data.user;
  socket.join([u.id, `role:${u.role}`]);
});
setIO(io);

// ── Health ───────────────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  if (!sql) return res.status(200).json({ status: 'no_db_url', message: 'DATABASE_URL is not set.' });
  try {
    const [result] = await query('SELECT NOW() as current_time');
    res.json({ status: 'connected', dbTime: result.current_time });
  } catch {
    res.status(500).json({ status: 'error' });
  }
});

// Demo data seeding — never available in production.
app.post('/api/seed', authenticateToken, requireRole('admin'), async (req, res) => {
  if (process.env.NODE_ENV === 'production') return res.status(404).json({ error: 'Not available.' });
  await seedDatabase();
  res.json({ success: true, message: 'Demo data seeded.' });
});

app.use(accountRoutes);
app.use(admissionsRoutes);
app.use(learningRoutes);
app.use(communityRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Serve static frontend in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '..', 'dist')));
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
  });
}

app.use(errorHandler);

// A dropped database connection must not take the whole server down; requests report their own errors.
process.on('unhandledRejection', (err) => {
  console.error('⚠️ Unhandled rejection (server kept running):', err?.message || err?.type || String(err));
});

// ── Startup ──────────────────────────────────────────────────────────────────
export const ready = (async () => {
  // Retry start-up migrations a few times: an unstable connection at boot shouldn't skip them.
  for (let attempt = 1; ; attempt++) {
    try {
      await runMigrations();
      break;
    } catch (err) {
      const reason = err?.message || err?.type || String(err);
      if (attempt >= 5 || process.env.NODE_ENV === 'test') throw new Error(`database unreachable during start-up (${reason})`);
      console.warn(`⚠️ Start-up migrations failed (attempt ${attempt}/5: ${reason || 'connection error'}). Retrying in ${attempt * 5}s…`);
      await new Promise(r => setTimeout(r, attempt * 5000));
    }
  }
  if (process.env.NODE_ENV !== 'test') {
    await importLegacyUploads().catch(e => console.error('Legacy upload import failed:', e.message));
    const retention = () => runRetention().catch(e => console.error('Retention job failed:', e.message));
    retention();
    setInterval(retention, 24 * 60 * 60 * 1000).unref();
  }
})();

if (!process.env.UNISPHERE_NO_LISTEN) {
  ready.catch(e => console.error('❌ Start-up tasks failed:', e?.message || e?.type || String(e)));
  server.listen(PORT, () => {
    console.log(`🚀 UniSphere Server with WebSockets & Neon running at http://localhost:${PORT}`);
  });
}
