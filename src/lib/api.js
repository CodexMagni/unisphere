import { useEffect, useState } from 'react';

const getToken = () => {
  try { return localStorage.getItem('unisphere_token'); } catch { return null; }
};

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

const newKey = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * JSON API call with the session token. Throws ApiError with the server's message on failure.
 * Writes carry an Idempotency-Key and are retried once (with the same key) if the network drops,
 * so a lost response can never create the record twice.
 */
export async function api(path, { method = 'GET', body, headers = {}, idempotencyKey } = {}) {
  const token = getToken();
  const isWrite = method !== 'GET';
  const key = isWrite ? (idempotencyKey || newKey()) : null;
  const send = () => fetch(path, {
    method,
    headers: {
      ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : (body instanceof FormData ? body : JSON.stringify(body)),
  });
  let res;
  try {
    res = await send();
  } catch {
    try {
      await new Promise(r => setTimeout(r, 800));
      res = await send();
    } catch {
      throw new ApiError('Could not reach the server. Nothing was saved — please check your connection and try again.', 0);
    }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status}).`, res.status);
  return data;
}

/**
 * Upload a file with progress reporting. Resolves only when the server confirms it was stored;
 * rejects with the server's error otherwise (never a silent success).
 */
export function uploadFile(url, { file, fields = {}, onProgress }) {
  const key = newKey();
  const attempt = (isRetry) => new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => v !== undefined && v !== null && form.append(k, v));
    if (file) form.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Idempotency-Key', key);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* non-JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(data.error || `Upload failed (${xhr.status}).`, xhr.status));
    };
    xhr.onerror = () => {
      // Retry once with the same key: if the first attempt actually reached the server, it won't be stored twice.
      if (!isRetry) setTimeout(() => attempt(true).then(resolve, reject), 800);
      else reject(new ApiError('Network error — the file was not uploaded. Check your connection and try again.', 0));
    };
    xhr.send(form);
  });
  return attempt(false);
}

/** Fetch a private file with the session token and return an object URL. */
export async function fetchFileUrl(fileId) {
  const token = getToken();
  const res = await fetch(`/api/files/${fileId}/content`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || 'Could not open the file.', res.status);
  }
  return URL.createObjectURL(await res.blob());
}

/** Open (preview) or download a private file. */
export async function openFile(fileId, { download = false, name = 'file' } = {}) {
  const url = await fetchFileUrl(fileId);
  if (download) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else {
    window.open(url, '_blank', 'noopener');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** React hook: object URL for a private image (e.g. a profile photo). */
export function useFileUrl(fileId) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!fileId) { setUrl(null); return undefined; }
    let objectUrl = null;
    let alive = true;
    fetchFileUrl(fileId).then(u => { objectUrl = u; if (alive) setUrl(u); else URL.revokeObjectURL(u); }).catch(() => alive && setUrl(null));
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [fileId]);
  return url;
}

// ── Formatting (one consistent local format across the app) ──────────────────
const LOCALE = 'en-ZA';
export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
}
export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function formatBytes(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export function dueLabel(dateStr) {
  if (!dateStr) return '';
  const days = Math.ceil((new Date(`${dateStr}T23:59:59`) - new Date()) / 86400000);
  if (days < 0) return `Closed ${formatDate(dateStr)}`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days · ${formatDate(dateStr)}`;
}

// ── Application statuses (shared vocabulary) ─────────────────────────────────
export const APP_STATUS = {
  draft: { label: 'Draft', badge: 'neutral' },
  submitted: { label: 'Submitted', badge: 'info' },
  under_review: { label: 'Under review', badge: 'info' },
  info_required: { label: 'More information required', badge: 'warning' },
  approved: { label: 'Approved', badge: 'success' },
  registering: { label: 'Registering…', badge: 'info' },
  registered: { label: 'Registered', badge: 'success' },
  rejected: { label: 'Rejected', badge: 'danger' },
};
export const appStatus = (s) => APP_STATUS[s] || { label: s || 'Unknown', badge: 'neutral' };

export const FILE_STATUS = {
  pending: { label: 'Awaiting review', badge: 'info' },
  verified: { label: 'Verified', badge: 'success' },
  needs_replacement: { label: 'Needs replacement', badge: 'danger' },
  replaced: { label: 'Replaced', badge: 'neutral' },
  active: { label: 'Uploaded', badge: 'neutral' },
};

export const ACCEPT_DOCUMENTS = 'application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp';
