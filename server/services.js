import crypto from 'crypto';
import { query } from './db.js';

// ── Real-time (socket.io) ─────────────────────────────────────────────────────
// Sockets join a room named after their user id and `role:<role>` after the
// JWT handshake. Events are sent only to the rooms that may see them, never broadcast.
let io = null;
export function setIO(instance) { io = instance; }

export function emitTo(rooms, event, payload) {
  if (!io) return;
  const list = [...new Set((Array.isArray(rooms) ? rooms : [rooms]).filter(Boolean))];
  if (!list.length) return;
  io.to(list).emit(event, payload);
}

export const newId = (prefix = '') => `${prefix}${crypto.randomUUID()}`;

// ── Audit trail (append-only) ─────────────────────────────────────────────────
export async function audit(actorId, action, entityType, entityId, details = {}) {
  try {
    await query(
      `INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, details) VALUES ($1,$2,$3,$4,$5,$6)`,
      [newId(), actorId || null, action, entityType, entityId == null ? null : String(entityId), JSON.stringify(details)]
    );
  } catch (err) {
    // An audit failure must be visible to operators but must not leak record contents.
    console.error(`❌ Audit write failed for ${action} on ${entityType}:`, err.message);
  }
}

// ── In-app notifications ─────────────────────────────────────────────────────
export async function notify(userId, { type = 'info', title, body }) {
  const notif = { id: newId('n'), userId, type, title, body, read: false, timestamp: new Date().toISOString() };
  await query(
    `INSERT INTO notifications (id, user_id, type, title, body, read, timestamp) VALUES ($1,$2,$3,$4,$5,FALSE,$6)`,
    [notif.id, userId, type, title, body, notif.timestamp]
  );
  emitTo(userId, 'new_notification', notif);
  return notif;
}

/** Mask an email for logs: jane.doe@example.com -> ja***@example.com */
export function maskEmail(email = '') {
  const [local, domain] = String(email).split('@');
  if (!domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}
