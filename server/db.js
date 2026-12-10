import { neon, Pool, neonConfig } from '@neondatabase/serverless';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });

// DB_DRIVER=pglite runs an in-memory PostgreSQL (used by the test suite so tests never touch real data).
const driver = process.env.DB_DRIVER || 'neon';
const connectionString = process.env.DATABASE_URL;

let pglite = null;
let pool = null;
if (driver === 'pglite') {
  const { PGlite } = await import('@electric-sql/pglite');
  pglite = new PGlite();
} else if (!connectionString) {
  console.warn('⚠️ Warning: DATABASE_URL is not set in environment or .env file.');
} else {
  // Interactive transactions need a session, which Neon provides over WebSockets.
  if (!neonConfig.webSocketConstructor && globalThis.WebSocket) neonConfig.webSocketConstructor = globalThis.WebSocket;
  // Fail clearly after 15s on a bad connection instead of hanging; drop idle sessions after 30s.
  pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 15000, idleTimeoutMillis: 30000 });
  pool.on('error', (err) => console.error('Neon pool error:', err.message));
}

// A long-running server uses the pooled WebSocket connection (persistent sessions, reliable for
// many queries). NEON_TRANSPORT=http switches to Neon's stateless HTTP driver instead.
export const sql = driver === 'pglite'
  ? { query: async (text, params = []) => (await pglite.query(text, params)).rows }
  : !connectionString ? null
  : process.env.NEON_TRANSPORT === 'http' ? neon(connectionString)
  : { query: async (text, params = []) => (await pool.query(text, params)).rows };

export async function query(text, params = [], retries = 3) {
  if (!sql) {
    throw new Error('DATABASE_URL is not configured. Please add your Neon connection string to the .env file.');
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await sql.query(text, params || []);
    } catch (err) {
      const msg = String(err?.message || '');
      const isTransient = msg.includes('fetch failed') || msg.includes('timeout') ||
                          msg.includes('Connection terminated') || msg.includes('ECONNRESET') ||
                          err?.sourceError?.code === 'UND_ERR_CONNECT_TIMEOUT' || (!msg && !err?.code);
      if (attempt < retries && isTransient) {
        await new Promise(res => setTimeout(res, 800 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

/**
 * Run several statements atomically. `fn` receives `tx(text, params) => rows`.
 * Everything commits together or nothing is saved (the transaction is rolled back on any error).
 */
export async function withTransaction(fn) {
  if (pglite) {
    return pglite.transaction(async (t) => fn(async (text, params = []) => (await t.query(text, params)).rows));
  }
  if (!pool) throw new Error('DATABASE_URL is not configured.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(async (text, params = []) => (await client.query(text, params)).rows);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Run a statement that may contain multiple SQL commands (schema files). */
export async function execScript(script) {
  if (pglite) return pglite.exec(script);
  const statements = script.split(';').map(s => s.trim()).filter(Boolean);
  for (const s of statements) await query(s);
}
