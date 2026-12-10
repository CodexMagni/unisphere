import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, CheckCircle, XCircle, MessageSquare, FileQuestion, UserCheck, Search, PlayCircle, RefreshCw, Trash2 } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { ConfirmDialog, StatusBadge } from '../../components/Modal';
import { useData } from '../../contexts/DataContext';
import { api, openFile, formatDate, formatDateTime, formatBytes, appStatus, FILE_STATUS } from '../../lib/api';

const FILTERS = ['all', 'submitted', 'under_review', 'info_required', 'approved', 'registered', 'rejected', 'draft'];

function ApplicationDetail({ id, onChanged }) {
  const { addToast } = useData();
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [confirm, setConfirm] = useState(null);
  const [note, setNote] = useState('');
  const [noteVisibility, setNoteVisibility] = useState('internal');
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(s => ({ ...s, loading: true, error: '' }));
      setState({ loading: false, error: '', data: await api(`/api/applications/${id}`) });
    } catch (e) {
      setState({ loading: false, error: e.message, data: null });
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const after = async (msg, emailStatus) => {
    await load();
    onChanged();
    if (msg) addToast(emailStatus === 'failed'
      ? { type: 'danger', title: msg, body: 'Saved, but the email to the applicant failed. See Email System to retry.' }
      : { type: 'success', title: msg, body: emailStatus === 'sent' ? 'The applicant has been emailed.' : '' });
  };

  if (state.loading && !state.data) return <div className="card" aria-busy="true">Loading application…</div>;
  if (state.error) return <div className="form-error" role="alert">{state.error}</div>;
  const { application: a, files, notes, history, docTypes } = state.data;
  const st = appStatus(a.status);

  const decide = (action, opts) => setConfirm({
    ...opts,
    onConfirm: async (reason) => {
      const r = await api(`/api/applications/${a.id}/decision`, { method: 'POST', body: { action, reason } });
      await after(opts.done, r.emailStatus);
    },
  });

  const review = (f, decision) => setConfirm(decision === 'verified'
    ? { title: `Verify ${docTypes[f.docType] || 'document'}?`, message: `Confirm that "${f.name}" is valid and legible.`, confirmLabel: 'Mark verified',
        onConfirm: async () => { await api(`/api/files/${f.id}/review`, { method: 'PATCH', body: { decision } }); await after('Document verified'); } }
    : { title: 'Request a replacement', message: 'The applicant will be notified and asked to upload a new copy.', confirmLabel: 'Request replacement', danger: true,
        requireText: true, textLabel: 'What is wrong with this document?', textPlaceholder: 'e.g. The copy is not certified / the image is blurry',
        onConfirm: async (note) => { await api(`/api/files/${f.id}/review`, { method: 'PATCH', body: { decision, note } }); await after('Replacement requested — the applicant has been notified'); } });

  const postNote = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    setPosting(true);
    try {
      const r = await api(`/api/applications/${a.id}/notes`, { method: 'POST', body: { body: note.trim(), visibility: noteVisibility } });
      setNote('');
      await after(noteVisibility === 'applicant' ? 'Message sent to applicant' : 'Internal note added', r.emailStatus);
    } catch (err) {
      addToast({ type: 'danger', title: 'Not saved', body: err.message });
    } finally {
      setPosting(false);
    }
  };

  const activeFiles = files.filter(f => f.status !== 'replaced');
  const paymentVerified = files.some(f => f.docType === 'payment_proof' && f.status === 'verified');

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="card">
        <div className="flex items-center justify-between gap-2" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: 20 }}>{a.name}</h2>
            <div className="form-hint">{a.id} · {a.programme} · {a.studyMode}, year {a.year}</div>
          </div>
          <StatusBadge config={st} />
        </div>
        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginTop: 14, fontSize: 13 }}>
          <div><dt className="form-hint">Email</dt><dd>{a.personalEmail}</dd></div>
          <div><dt className="form-hint">Phone</dt><dd>{a.phone || '—'}</dd></div>
          <div><dt className="form-hint">ID / passport</dt><dd>{a.idNumber || '—'}</dd></div>
          <div><dt className="form-hint">Date of birth</dt><dd>{formatDate(a.dateOfBirth)}</dd></div>
          <div><dt className="form-hint">Submitted</dt><dd>{formatDateTime(a.submittedAt) !== '—' ? formatDateTime(a.submittedAt) : formatDate(a.submitted)}</dd></div>
          {a.studentId && <div><dt className="form-hint">Student number</dt><dd>{a.studentId}</dd></div>}
        </dl>
        {a.decisionReason && <div className="form-error" style={{ marginTop: 12 }}><strong>Decision reason:</strong> {a.decisionReason}</div>}

        <div className="flex gap-2" style={{ flexWrap: 'wrap', marginTop: 16 }}>
          {a.status === 'submitted' && (
            <button className="btn btn-ghost btn-sm" onClick={() => decide('start_review', { title: 'Start review?', message: 'The applicant will see that their application is under review.', confirmLabel: 'Start review', done: 'Review started' })}>
              <PlayCircle size={13} /> Start review
            </button>
          )}
          {['submitted', 'under_review', 'approved'].includes(a.status) && (
            <button className="btn btn-ghost btn-sm" onClick={() => decide('request_info', { title: 'Request more information', message: 'The applicant will be emailed this message and can re-submit.', confirmLabel: 'Send request', requireText: true, textLabel: 'Message to the applicant', textPlaceholder: 'e.g. Please upload a certified copy of your final matric results.', done: 'Information requested' })}>
              <FileQuestion size={13} /> Request info
            </button>
          )}
          {['submitted', 'under_review'].includes(a.status) && (
            <button className="btn btn-sm" style={{ background: 'var(--success-bg)', color: '#1e5c3a' }} onClick={() => decide('approve', { title: `Approve ${a.name}?`, message: 'The applicant will be told they are approved and asked for registration/payment proof. No student record is created yet.', confirmLabel: 'Approve', done: 'Application approved' })}>
              <CheckCircle size={13} /> Approve
            </button>
          )}
          {a.status === 'approved' && (
            <button className="btn btn-primary btn-sm" disabled={!paymentVerified} title={paymentVerified ? '' : 'Verify the payment proof first'}
              onClick={() => setConfirm({ title: `Register ${a.name} as a student?`, message: 'This creates the student record and module enrolments, and emails a confirmation (no password is sent). It happens only once.', confirmLabel: 'Complete registration',
                onConfirm: async () => { const r = await api(`/api/applications/${a.id}/register`, { method: 'POST' }); await after(r.alreadyRegistered ? 'Already registered' : `Registered as ${r.studentId}`, r.emailStatus); } })}>
              <UserCheck size={13} /> Complete registration
            </button>
          )}
          {['submitted', 'under_review', 'info_required', 'approved'].includes(a.status) && (
            <button className="btn btn-danger btn-sm" onClick={() => decide('reject', { title: `Reject ${a.name}'s application?`, message: 'The applicant will be emailed the reason below. This cannot be undone from the portal.', confirmLabel: 'Reject application', danger: true, requireText: true, textLabel: 'Reason (shown to the applicant)', done: 'Application rejected' })}>
              <XCircle size={13} /> Reject
            </button>
          )}
        </div>
        {a.status === 'approved' && !paymentVerified && <p className="form-hint" style={{ marginTop: 8 }}>Registration unlocks once the registration/payment proof is uploaded and verified.</p>}
      </section>

      <section className="card" aria-labelledby="adm-docs">
        <h3 id="adm-docs" style={{ marginBottom: 8 }}>Documents</h3>
        {activeFiles.length === 0 && <p className="form-hint">No documents uploaded yet.</p>}
        {activeFiles.map(f => {
          const fs = FILE_STATUS[f.status] || FILE_STATUS.pending;
          return (
            <div key={f.id} className="doc-row">
              <div className="doc-row-main">
                <div className="doc-row-title">{docTypes[f.docType] || f.docType} <StatusBadge config={fs} /></div>
                <div className="doc-row-meta">{f.name} · {formatBytes(f.size)} · uploaded {formatDateTime(f.uploadedAt)}</div>
                {f.reviewedAt && <div className="doc-row-meta">Reviewed by {f.reviewerName || 'staff'} on {formatDateTime(f.reviewedAt)}{f.reviewNote ? ` — "${f.reviewNote}"` : ''}</div>}
              </div>
              <div className="flex gap-1" style={{ flexWrap: 'wrap' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => openFile(f.id).catch(e => addToast({ type: 'danger', title: 'Cannot open', body: e.message }))} aria-label={`Preview ${f.name}`}><Eye size={13} /> Preview</button>
                <button className="btn btn-ghost btn-sm" onClick={() => openFile(f.id, { download: true, name: f.name }).catch(e => addToast({ type: 'danger', title: 'Cannot download', body: e.message }))} aria-label={`Download ${f.name}`}><Download size={13} /></button>
                {f.status !== 'verified' && <button className="btn btn-sm" style={{ background: 'var(--success-bg)', color: '#1e5c3a' }} onClick={() => review(f, 'verified')}><CheckCircle size={13} /> Verify</button>}
                {f.status !== 'needs_replacement' && <button className="btn btn-ghost btn-sm" onClick={() => review(f, 'needs_replacement')}><RefreshCw size={13} /> Needs replacement</button>}
                <button className="btn btn-ghost btn-sm" aria-label={`Delete ${f.name}`} onClick={() => setConfirm({ title: 'Permanently delete this document?', message: `${f.name} will be removed from storage. A record of the deletion is kept in the audit log.`, confirmLabel: 'Delete', danger: true,
                  onConfirm: async () => { await api(`/api/files/${f.id}`, { method: 'DELETE' }); await after('Document deleted'); } })}><Trash2 size={13} /></button>
              </div>
            </div>
          );
        })}
        {a.docs?.length > 0 && <p className="form-hint" style={{ marginTop: 8 }}>Legacy document names on file: {a.docs.map(d => d.name).join(', ')}</p>}
      </section>

      <section className="card" aria-labelledby="adm-notes">
        <h3 id="adm-notes" style={{ marginBottom: 10 }}><MessageSquare size={15} aria-hidden /> Notes &amp; messages</h3>
        <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
          {notes.length === 0 && <p className="form-hint">No notes yet.</p>}
          {notes.map(n => (
            <div key={n.id} className={`note-bubble ${n.visibility === 'internal' ? 'internal' : ''}`}>
              <div className="form-hint" style={{ marginBottom: 4 }}>
                {n.visibility === 'internal' ? 'Internal note (staff only)' : 'Visible to applicant'} · {n.authorName || 'Unknown'} · {formatDateTime(n.at)}
              </div>
              {n.body}
            </div>
          ))}
        </div>
        <form onSubmit={postNote} style={{ display: 'grid', gap: 8 }}>
          <fieldset className="flex gap-4" style={{ border: 'none', padding: 0, fontSize: 13 }}>
            <legend className="sr-only">Who can see this note</legend>
            <label><input type="radio" name="vis" checked={noteVisibility === 'internal'} onChange={() => setNoteVisibility('internal')} /> Internal note</label>
            <label><input type="radio" name="vis" checked={noteVisibility === 'applicant'} onChange={() => setNoteVisibility('applicant')} /> Message to applicant (emailed)</label>
          </fieldset>
          <label className="sr-only" htmlFor="adm-note">Note</label>
          <textarea id="adm-note" className="input-field" rows={3} maxLength={4000} value={note} onChange={e => setNote(e.target.value)} />
          <button className="btn btn-primary btn-sm" style={{ justifySelf: 'start' }} disabled={posting || !note.trim()}>{posting ? 'Saving…' : noteVisibility === 'internal' ? 'Add note' : 'Send message'}</button>
        </form>
      </section>

      <section className="card" aria-labelledby="adm-hist">
        <h3 id="adm-hist" style={{ marginBottom: 10 }}>Audit history</h3>
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 6, fontSize: 13 }}>
          {history.map((h, i) => (
            <li key={i}><span className="form-hint">{formatDateTime(h.at)}</span> · <strong>{h.actor}</strong> · {h.action.replace(/[._]/g, ' ')}
              {h.details?.to && ` → ${appStatus(h.details.to).label}`}{h.details?.docType && ` (${docTypes[h.details.docType] || h.details.docType})`}
            </li>
          ))}
        </ul>
      </section>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}

export default function AdminApplications() {
  const { exportToCsv, applicationsVersion } = useData();
  const [list, setList] = useState({ loading: true, error: '', items: [] });
  const [filter, setFilter] = useState('submitted');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    try {
      const items = await api('/api/applications');
      setList({ loading: false, error: '', items });
    } catch (e) {
      setList(l => ({ ...l, loading: false, error: e.message }));
    }
  }, []);
  useEffect(() => { load(); }, [load, applicationsVersion]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(f => [f, f === 'all' ? list.items.length : list.items.filter(a => a.status === f).length])), [list.items]);
  const visible = list.items.filter(a => (filter === 'all' || a.status === filter) &&
    (!search || `${a.name} ${a.email} ${a.id} ${a.programme}`.toLowerCase().includes(search.toLowerCase())));

  const exportCsv = () => exportToCsv('unisphere_applications',
    ['Reference', 'Applicant', 'Email', 'Programme', 'Submitted', 'Status'],
    list.items.map(a => [a.id, a.name, a.email, a.programme, a.submitted, appStatus(a.status).label]));

  return (
    <div>
      <PageHeader title="Applications" subtitle="Review documents, communicate with applicants, and decide"
        actions={<button className="btn btn-ghost btn-sm" onClick={exportCsv}><Download size={14} /> Export CSV</button>} />
      <div className="page-body">
        <div className="tabs" role="tablist" aria-label="Filter by status" style={{ flexWrap: 'wrap' }}>
          {FILTERS.map(f => (
            <button key={f} role="tab" aria-selected={filter === f} className={`tab ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : appStatus(f).label} <span className="badge badge-neutral" style={{ marginLeft: 4 }}>{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="split-panel">
          <div className="card" style={{ padding: 12 }}>
            <label className="sr-only" htmlFor="app-search">Search applications</label>
            <div style={{ position: 'relative', marginBottom: 8 }}>
              <Search size={14} aria-hidden style={{ position: 'absolute', left: 10, top: 12, color: 'var(--text-muted)' }} />
              <input id="app-search" className="input-field" style={{ paddingLeft: 30 }} placeholder="Search name, email, reference" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {list.loading && <p className="form-hint" aria-busy="true">Loading…</p>}
            {list.error && <div className="form-error" role="alert">{list.error}</div>}
            {!list.loading && visible.length === 0 && <p className="form-hint" style={{ padding: 12 }}>No applications in this view.</p>}
            <div role="list">
              {visible.map(a => (
                <button key={a.id} role="listitem" className="list-button" aria-current={selected === a.id} onClick={() => setSelected(a.id)}>
                  <div className="flex items-center justify-between gap-2">
                    <strong style={{ fontSize: 14 }}>{a.name}</strong>
                    <StatusBadge config={appStatus(a.status)} />
                  </div>
                  <div className="form-hint">{a.programme}</div>
                  <div className="form-hint">{a.id} · {formatDate(a.submittedAt || a.submitted)}
                    {a.fileCounts?.pending ? ` · ${a.fileCounts.pending} doc(s) to review` : ''}</div>
                </button>
              ))}
            </div>
          </div>
          <div>
            {selected ? <ApplicationDetail key={selected} id={selected} onChanged={load} /> : (
              <div className="card empty-state"><h3>Select an application</h3><p className="form-hint">Choose an application on the left to review its documents and history.</p></div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
