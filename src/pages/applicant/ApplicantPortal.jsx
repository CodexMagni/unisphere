import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Upload, Eye, Download, Trash2, Send, MailWarning, PartyPopper, FileText, AlertTriangle, CheckCircle2 } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { ConfirmDialog, StatusBadge } from '../../components/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { api, uploadFile, openFile, formatDate, formatDateTime, formatBytes, appStatus, FILE_STATUS, ACCEPT_DOCUMENTS } from '../../lib/api';

const TRACK = [
  { key: 'draft', label: 'Draft' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under review' },
  { key: 'decision', label: 'Approved' },
  { key: 'registered', label: 'Registered' },
];
const RANK = { draft: 0, submitted: 1, under_review: 2, info_required: 2, approved: 3, registering: 3, rejected: 3, registered: 4 };
const ALLOWED_MIME = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

const NEXT_STEP = {
  draft: 'Upload your ID document and academic record below, then submit your application.',
  submitted: 'Your application is in the queue. The Admissions Office will review your documents.',
  under_review: 'An admissions officer is reviewing your application. We will notify you of any changes.',
  info_required: 'The Admissions Office needs something from you. Read their message, update your documents, then re-submit.',
  approved: 'Congratulations! Upload your registration/payment proof so we can complete your registration.',
  registering: 'Your registration is being completed.',
  registered: 'You are registered. Welcome to UniSphere!',
  rejected: 'Your application was not successful this time. See the reason below.',
};

function Tracker({ status }) {
  const rank = RANK[status] ?? 0;
  return (
    <ol className="status-tracker" aria-label="Application progress">
      {TRACK.map((s, i) => {
        let cls = i < rank ? 'done' : i === rank ? 'current' : '';
        let label = s.label;
        if (i === rank && status === 'info_required') { cls = 'current warn'; label = 'Info required'; }
        if (i === 3 && status === 'rejected') { cls = 'current stop'; label = 'Rejected'; }
        return <li key={s.key} className={cls} aria-current={i === rank ? 'step' : undefined}>{label}</li>;
      })}
    </ol>
  );
}

export default function ApplicantPortal() {
  const { user, refreshUser } = useAuth();
  const { applicationsVersion, notifications, addToast } = useData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [config, setConfig] = useState({ maxUploadMb: 5 });
  const [uploads, setUploads] = useState({}); // docType -> { progress, error, name }
  const [confirm, setConfirm] = useState(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  const fileInputs = useRef({});

  const load = useCallback(async () => {
    try {
      const data = await api('/api/applications/mine');
      setState({ loading: false, error: null, data });
    } catch (e) {
      setState(s => ({ ...s, loading: false, error: e.message }));
    }
  }, []);

  useEffect(() => { load(); }, [load, applicationsVersion, notifications.length]);
  useEffect(() => { api('/api/public/config').then(setConfig).catch(() => {}); }, []);

  const app = state.data?.application;
  const docTypes = state.data?.docTypes || {};
  const required = state.data?.requiredToSubmit || [];
  const editable = app && ['draft', 'submitted', 'under_review', 'info_required', 'approved'].includes(app.status);
  const files = app?.files || [];

  const handleFile = async (docType, file) => {
    if (!file) return;
    const maxBytes = (config.maxUploadMb || 5) * 1024 * 1024;
    if (file.size > maxBytes) { setUploads(u => ({ ...u, [docType]: { error: `This file is ${formatBytes(file.size)}. The maximum is ${config.maxUploadMb} MB.` } })); return; }
    if (file.type && !ALLOWED_MIME.includes(file.type)) { setUploads(u => ({ ...u, [docType]: { error: 'Please upload a PDF, JPG, PNG or WEBP file.' } })); return; }
    setUploads(u => ({ ...u, [docType]: { progress: 0, name: file.name } }));
    try {
      await uploadFile(`/api/applications/${app.id}/files`, {
        file, fields: { docType },
        onProgress: (p) => setUploads(u => ({ ...u, [docType]: { ...u[docType], progress: p } })),
      });
      setUploads(u => ({ ...u, [docType]: { done: `${file.name} uploaded and saved.` } }));
      await load();
    } catch (e) {
      setUploads(u => ({ ...u, [docType]: { error: e.message } }));
    } finally {
      if (fileInputs.current[docType]) fileInputs.current[docType].value = '';
    }
  };

  const submitApplication = async () => {
    const r = await api(`/api/applications/${app.id}/submit`, { method: 'POST' });
    addToast({ type: 'success', title: 'Application submitted', body: r.receiptEmail === 'failed' ? 'Submitted — but the confirmation email could not be sent. Your application is safe.' : 'We have emailed you a confirmation.' });
    await load();
  };

  const sendReply = async (e) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    try {
      await api(`/api/applications/${app.id}/notes`, { method: 'POST', body: { body: reply.trim() } });
      setReply('');
      await load();
    } catch (err) {
      addToast({ type: 'danger', title: 'Message not sent', body: err.message });
    } finally {
      setSending(false);
    }
  };

  const resend = async () => {
    try { await api('/api/auth/resend-verification', { method: 'POST' }); setResent(true); }
    catch (e) { addToast({ type: 'danger', title: 'Could not send', body: e.message }); }
  };

  const goToStudentPortal = async () => {
    const fresh = await refreshUser();
    navigate(fresh?.role === 'student' ? '/student' : '/');
  };

  if (state.loading) return <div><PageHeader title="My application" subtitle="Loading…" /><div className="page-body"><div className="card" aria-busy="true">Loading your application…</div></div></div>;
  if (state.error) return <div><PageHeader title="My application" /><div className="page-body"><div className="form-error" role="alert">{state.error} <button className="btn btn-ghost btn-sm" onClick={load}>Try again</button></div></div></div>;
  if (!app) {
    return (
      <div><PageHeader title="My application" /><div className="page-body"><div className="card empty-state">
        <FileText size={32} aria-hidden /><h3 style={{ marginTop: 12 }}>No application yet</h3>
        <p className="form-hint">Your account has no application on file. Please contact the Admissions Office.</p>
      </div></div></div>
    );
  }

  const missing = required.filter(t => !files.some(f => f.docType === t && f.status !== 'needs_replacement'));
  const canSubmit = ['draft', 'info_required'].includes(app.status);
  const slots = Object.keys(docTypes).filter(t => t !== 'payment_proof' || ['approved', 'registered'].includes(app.status) || files.some(f => f.docType === 'payment_proof'));
  const st = appStatus(app.status);

  return (
    <div>
      <PageHeader title="My application" subtitle={`${app.programme} · Reference ${app.id}`} />
      <div className="page-body" style={{ display: 'grid', gap: 20 }}>
        {params.get('welcome') && (
          <div className="form-success" role="status">
            <strong>Your account is ready.</strong> Next, upload your documents below and press <em>Submit application</em>.
            <button className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={() => setParams({})}>Dismiss</button>
          </div>
        )}
        {user && user.emailVerified === false && (
          <div className="portal-info-banner portal-info-banner-blue" role="status" style={{ padding: 14, borderRadius: 'var(--radius-md)', fontSize: 14 }}>
            <MailWarning size={16} aria-hidden style={{ verticalAlign: -3, marginRight: 6 }} />
            Please confirm your email address using the link we sent to <strong>{user.personalEmail || user.email}</strong>.{' '}
            {resent ? <span>A new link is on its way.</span> : <button className="btn btn-ghost btn-sm" onClick={resend}>Resend link</button>}
          </div>
        )}

        {app.status === 'registered' && (
          <div className="card" style={{ background: 'var(--success-bg)', border: '1px solid var(--success-border)' }}>
            <h2 style={{ fontSize: 20, color: '#1e5c3a' }}><PartyPopper size={20} aria-hidden /> You are registered!</h2>
            <p style={{ marginTop: 6 }}>Student number <strong>{app.studentId}</strong> · student login <strong>{app.studentEmail}</strong>. Sign in with the same password you created.</p>
            <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={goToStudentPortal}>Open the student portal</button>
          </div>
        )}

        <section className="card" aria-labelledby="status-h">
          <div className="flex items-center justify-between gap-2" style={{ flexWrap: 'wrap', marginBottom: 20 }}>
            <h2 id="status-h" style={{ fontSize: 18 }}>Application status</h2>
            <StatusBadge config={st} />
          </div>
          <Tracker status={app.status} />
          <p style={{ marginTop: 20, fontSize: 14, color: 'var(--text-secondary)' }}><strong>What happens next:</strong> {NEXT_STEP[app.status]}</p>
          {app.status === 'rejected' && app.decisionReason && (
            <div className="form-error" style={{ marginTop: 12 }}><strong>Reason:</strong> {app.decisionReason}</div>
          )}
          {canSubmit && (
            <div style={{ marginTop: 16 }}>
              {missing.length > 0 && <p className="form-hint" style={{ marginBottom: 8 }}>Still needed before you can submit: {missing.map(t => docTypes[t]).join(', ')}.</p>}
              <button className="btn btn-primary btn-lg" disabled={missing.length > 0}
                onClick={() => setConfirm({ title: app.status === 'draft' ? 'Submit your application?' : 'Re-submit your application?',
                  message: 'The Admissions Office will review your documents. You can still upload a document later if they ask for one.',
                  confirmLabel: 'Submit application', onConfirm: submitApplication })}>
                <Send size={15} /> {app.status === 'draft' ? 'Submit application' : 'Re-submit application'}
              </button>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="docs-h">
          <h2 id="docs-h" style={{ fontSize: 18, marginBottom: 4 }}>Documents</h2>
          <p className="form-hint" style={{ marginBottom: 8 }}>
            Accepted: {(config.acceptedDocumentTypes || ['PDF', 'JPG', 'PNG', 'WEBP']).join(', ')} · max {config.maxUploadMb || 5} MB per file. Files are private to you and authorised admissions staff.
          </p>
          {slots.map(type => {
            const typeFiles = files.filter(f => f.docType === type);
            const up = uploads[type] || {};
            const isRequired = required.includes(type) || (type === 'payment_proof' && state.data?.paymentProofRequired);
            const needsUpload = typeFiles.length === 0 || typeFiles.every(f => f.status === 'needs_replacement');
            return (
              <div key={type} className="doc-row">
                <div className="doc-row-main">
                  <div className="doc-row-title">
                    {docTypes[type]} {isRequired ? <span className="badge badge-navy" style={{ marginLeft: 6 }}>Required</span> : <span className="form-hint">(optional)</span>}
                  </div>
                  {typeFiles.length === 0 && <div className="doc-row-meta">Not uploaded yet.</div>}
                  {typeFiles.map(f => {
                    const fs = FILE_STATUS[f.status] || FILE_STATUS.pending;
                    return (
                      <div key={f.id} className="flex items-center gap-2" style={{ marginTop: 6, flexWrap: 'wrap', fontSize: 13 }}>
                        <span>{f.name}</span>
                        <span className="doc-row-meta">{formatBytes(f.size)} · {formatDate(f.uploadedAt)}</span>
                        <StatusBadge config={fs} />
                        <button className="btn btn-ghost btn-sm" onClick={() => openFile(f.id).catch(e => addToast({ type: 'danger', title: 'Cannot open', body: e.message }))} aria-label={`Preview ${f.name}`}><Eye size={13} /></button>
                        <button className="btn btn-ghost btn-sm" onClick={() => openFile(f.id, { download: true, name: f.name }).catch(e => addToast({ type: 'danger', title: 'Cannot download', body: e.message }))} aria-label={`Download ${f.name}`}><Download size={13} /></button>
                        {editable && f.status !== 'verified' && (
                          <button className="btn btn-ghost btn-sm" aria-label={`Delete ${f.name}`}
                            onClick={() => setConfirm({ title: 'Delete this document?', message: `${f.name} will be permanently removed.`, confirmLabel: 'Delete', danger: true,
                              onConfirm: async () => { await api(`/api/files/${f.id}`, { method: 'DELETE' }); await load(); } })}>
                            <Trash2 size={13} />
                          </button>
                        )}
                        {f.status === 'needs_replacement' && f.reviewNote && (
                          <div className="form-error" style={{ width: '100%', padding: '6px 10px' }}><AlertTriangle size={13} aria-hidden /> Admissions: {f.reviewNote}</div>
                        )}
                      </div>
                    );
                  })}
                  {up.progress !== undefined && !up.done && !up.error && (
                    <div role="status" aria-live="polite" style={{ marginTop: 8, fontSize: 12 }}>
                      Uploading {up.name}… {up.progress}%
                      <div className="upload-progress" role="progressbar" aria-valuenow={up.progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${up.progress}%` }} /></div>
                    </div>
                  )}
                  {up.error && <div className="form-error" role="alert" style={{ marginTop: 8, padding: '6px 10px' }}>{up.error}</div>}
                  {up.done && <div className="form-success" role="status" style={{ marginTop: 8, padding: '6px 10px' }}><CheckCircle2 size={13} aria-hidden /> {up.done}</div>}
                </div>
                {editable && (
                  <div>
                    <input id={`file-${type}`} type="file" accept={ACCEPT_DOCUMENTS} className="sr-only"
                      ref={el => { fileInputs.current[type] = el; }} onChange={e => handleFile(type, e.target.files?.[0])} />
                    <label htmlFor={`file-${type}`} className={`btn btn-sm ${needsUpload ? 'btn-primary' : 'btn-ghost'}`} style={{ cursor: 'pointer' }}
                      tabIndex={0} role="button" onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), fileInputs.current[type]?.click())}>
                      <Upload size={13} /> {typeFiles.length ? (needsUpload ? 'Upload replacement' : 'Add another') : 'Upload'}
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <div className="page-grid-2" style={{ gap: 20, alignItems: 'start' }}>
          <section className="card" aria-labelledby="msg-h">
            <h2 id="msg-h" style={{ fontSize: 18, marginBottom: 12 }}>Messages with Admissions</h2>
            {state.data.messages.length === 0 && <p className="form-hint">No messages yet. If you have a question about your application, send it here.</p>}
            <div style={{ display: 'grid', gap: 10, marginBottom: 12 }}>
              {state.data.messages.map(m => (
                <div key={m.id} className={`note-bubble ${m.fromApplicant ? 'mine' : ''}`}>
                  <div className="form-hint" style={{ marginBottom: 4 }}>{m.authorName} · {formatDateTime(m.at)}</div>
                  {m.body}
                </div>
              ))}
            </div>
            {!['registered', 'rejected'].includes(app.status) && (
              <form onSubmit={sendReply}>
                <label className="input-label" htmlFor="reply">Your message</label>
                <textarea id="reply" className="input-field" rows={3} maxLength={4000} value={reply} onChange={e => setReply(e.target.value)} />
                <button className="btn btn-primary btn-sm" style={{ marginTop: 8 }} disabled={sending || !reply.trim()}>{sending ? 'Sending…' : 'Send message'}</button>
              </form>
            )}
          </section>

          <section className="card" aria-labelledby="hist-h">
            <h2 id="hist-h" style={{ fontSize: 18, marginBottom: 12 }}>History</h2>
            <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 10 }}>
              {state.data.timeline.map((t, i) => (
                <li key={i} style={{ fontSize: 13 }}>
                  <strong>{t.action === 'application.created' ? 'Application started' : appStatus(t.status).label}</strong>
                  <div className="form-hint">{formatDateTime(t.at)}</div>
                </li>
              ))}
            </ul>
            <p className="form-hint" style={{ marginTop: 12 }}>Applying for {app.programme} ({app.studyMode}, year {app.year}). <Link to="/me">Update your contact details</Link></p>
          </section>
        </div>
      </div>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
