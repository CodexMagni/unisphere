import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { query, withTransaction } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Private file storage.
 *  - FILE_STORAGE=database (default): bytes in PostgreSQL `file_blobs` (BYTEA). Durable with Neon.
 *  - FILE_STORAGE=local: bytes in a private folder (PRIVATE_UPLOAD_DIR) that is never served statically.
 * Swap in S3/R2/GCS by adding a driver with the same put/get/remove shape.
 * Files are only ever streamed through authorised API routes.
 */
export const STORAGE_DRIVER = process.env.FILE_STORAGE || 'database';
const LOCAL_DIR = process.env.PRIVATE_UPLOAD_DIR || path.join(__dirname, '..', 'storage', 'private');

export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB || 5) * 1024 * 1024;

const drivers = {
  database: {
    async put(key, buffer) {
      await query('INSERT INTO file_blobs (storage_key, data) VALUES ($1, $2)', [key, buffer]);
    },
    async get(key) {
      const rows = await query('SELECT data FROM file_blobs WHERE storage_key = $1', [key]);
      if (!rows.length) return null;
      const d = rows[0].data;
      return Buffer.isBuffer(d) ? d : Buffer.from(d);
    },
    async remove(key) {
      await query('DELETE FROM file_blobs WHERE storage_key = $1', [key]);
    },
  },
  local: {
    async put(key, buffer) {
      await fs.mkdir(LOCAL_DIR, { recursive: true });
      await fs.writeFile(path.join(LOCAL_DIR, key), buffer, { flag: 'wx' });
    },
    async get(key) {
      try { return await fs.readFile(path.join(LOCAL_DIR, key)); } catch { return null; }
    },
    async remove(key) {
      await fs.rm(path.join(LOCAL_DIR, key), { force: true });
    },
  },
};

function driverFor(name) {
  const d = drivers[name];
  if (!d) throw new Error(`Unknown FILE_STORAGE driver: ${name}`);
  return d;
}

/** Detect the real file type from its first bytes. The client-supplied extension/MIME is not trusted. */
export function sniffMime(buffer) {
  const b = buffer;
  if (b.length >= 5 && b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  // DOCX is a ZIP container that holds a word/ directory entry.
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 &&
      b.includes(Buffer.from('word/'))) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return null;
}

export const ALLOWED = {
  document: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
  photo: ['image/png', 'image/jpeg', 'image/webp'],
  material: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  submission: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

export const EXT_FOR = {
  'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

export class UploadError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** Validate and store an uploaded file, then record its metadata. Throws UploadError on bad input. */
export async function storeFile({ file, allowed, maxBytes = MAX_UPLOAD_BYTES, ownerUserId, kind,
  docType = null, applicationId = null, moduleId = null, assessmentId = null }) {
  if (!file || !file.buffer) throw new UploadError('No file was received.');
  if (file.size === 0) throw new UploadError('The file is empty.');
  if (file.size > maxBytes) throw new UploadError(`File is too large. Maximum size is ${Math.round(maxBytes / 1024 / 1024)} MB.`, 413);

  const mime = sniffMime(file.buffer);
  if (!mime || !allowed.includes(mime)) {
    const names = [...new Set(allowed.map(m => EXT_FOR[m].toUpperCase()))].join(', ');
    throw new UploadError(`This file type is not accepted. Allowed types: ${names}.`, 415);
  }

  const id = crypto.randomUUID();
  const storageKey = `${id}.${EXT_FOR[mime]}`; // generated name; the original name is metadata only
  const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const originalName = String(file.originalname || 'upload').replace(/[\r\n"\\/]/g, '_').slice(0, 200);

  const metaSql = `INSERT INTO files (id, owner_user_id, application_id, module_id, assessment_id, kind, doc_type,
       original_name, mime_type, size_bytes, sha256, storage_driver, storage_key, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending')`;
  const metaParams = [id, ownerUserId, applicationId, moduleId, assessmentId, kind, docType,
    originalName, mime, file.size, sha256, STORAGE_DRIVER, storageKey];

  if (STORAGE_DRIVER === 'database') {
    // Bytes (BYTEA) and metadata are committed together: a file is never half-saved.
    await withTransaction(async (tx) => {
      await tx('INSERT INTO file_blobs (storage_key, data) VALUES ($1, $2)', [storageKey, file.buffer]);
      await tx(metaSql, metaParams);
    });
  } else {
    await driverFor(STORAGE_DRIVER).put(storageKey, file.buffer);
    try {
      await query(metaSql, metaParams);
    } catch (err) {
      // Don't leave orphaned bytes if the metadata write failed.
      await driverFor(STORAGE_DRIVER).remove(storageKey).catch(() => {});
      throw err;
    }
  }
  return getFileMeta(id);
}

export async function getFileMeta(id) {
  const rows = await query('SELECT * FROM files WHERE id = $1 AND deleted_at IS NULL', [id]);
  return rows[0] || null;
}

export async function readFileBytes(meta) {
  return driverFor(meta.storage_driver).get(meta.storage_key);
}

/** Soft-delete metadata (kept for the audit trail) and permanently remove the bytes. */
export async function deleteFile(meta) {
  if (meta.storage_driver === 'database') {
    await withTransaction(async (tx) => {
      await tx(`UPDATE files SET deleted_at = now(), status = 'deleted' WHERE id = $1`, [meta.id]);
      await tx('DELETE FROM file_blobs WHERE storage_key = $1', [meta.storage_key]);
    });
    return;
  }
  await query(`UPDATE files SET deleted_at = now(), status = 'deleted' WHERE id = $1`, [meta.id]);
  await driverFor(meta.storage_driver).remove(meta.storage_key);
}

export function fileToJson(f) {
  if (!f) return null;
  return {
    id: f.id,
    kind: f.kind,
    docType: f.doc_type,
    name: f.original_name,
    mimeType: f.mime_type,
    size: f.size_bytes,
    status: f.status,
    reviewNote: f.review_note,
    reviewedBy: f.reviewed_by,
    reviewedAt: f.reviewed_at,
    uploadedAt: f.created_at,
    applicationId: f.application_id,
  };
}
