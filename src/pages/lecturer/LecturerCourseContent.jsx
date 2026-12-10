import { useCallback, useEffect, useState } from 'react';
import { Plus, Upload, Eye, Download, Trash2, Send, EyeOff, Users, Link as LinkIcon } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { Modal, ConfirmDialog } from '../../components/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { api, uploadFile, openFile, formatDate, formatDateTime, formatBytes, dueLabel } from '../../lib/api';

const PublishBadge = ({ status }) => (status === 'published'
  ? <span className="badge badge-success">Published</span>
  : <span className="badge badge-neutral">Draft — hidden from students</span>);

function MaterialForm({ moduleId, onSaved, onClose }) {
  const [f, setF] = useState({ title: '', description: '', linkUrl: '', status: 'draft' });
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    if (!file && !f.linkUrl) return setError('Attach a file or add a link.');
    setError('');
    setProgress(0);
    try {
      const m = await uploadFile(`/api/modules/${moduleId}/materials`, { file, fields: f, onProgress: setProgress });
      onSaved(m);
      onClose();
    } catch (err) {
      setError(err.message);
      setProgress(null);
    }
  };
  return (
    <Modal title="Add course material" onClose={onClose}>
      <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
        <div className="input-group"><label className="input-label" htmlFor="mt-title">Title</label>
          <input id="mt-title" className="input-field" required maxLength={255} value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} /></div>
        <div className="input-group"><label className="input-label" htmlFor="mt-desc">Description (optional)</label>
          <textarea id="mt-desc" className="input-field" rows={3} value={f.description} onChange={e => setF(x => ({ ...x, description: e.target.value }))} /></div>
        <div className="input-group"><label className="input-label" htmlFor="mt-file">File (PDF, DOCX, image — max 5 MB)</label>
          <input id="mt-file" type="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp" onChange={e => setFile(e.target.files?.[0] || null)} /></div>
        <div className="input-group"><label className="input-label" htmlFor="mt-link">…or a link</label>
          <input id="mt-link" className="input-field" type="url" placeholder="https://" value={f.linkUrl} onChange={e => setF(x => ({ ...x, linkUrl: e.target.value }))} /></div>
        <fieldset style={{ border: 'none', padding: 0, display: 'flex', gap: 16, fontSize: 14 }}>
          <legend className="input-label">Visibility</legend>
          <label><input type="radio" checked={f.status === 'draft'} onChange={() => setF(x => ({ ...x, status: 'draft' }))} /> Save as draft</label>
          <label><input type="radio" checked={f.status === 'published'} onChange={() => setF(x => ({ ...x, status: 'published' }))} /> Publish to students now</label>
        </fieldset>
        {progress !== null && <div role="status">Uploading… {progress}%<div className="upload-progress"><span style={{ width: `${progress}%` }} /></div></div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={progress !== null}>Save material</button>
        </div>
      </form>
    </Modal>
  );
}

function AssignmentForm({ moduleId, onSaved, onClose }) {
  const [f, setF] = useState({ title: '', description: '', type: 'assignment', dueDate: '', totalMarks: 100, weight: 10, allowSubmission: true, status: 'draft' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const a = await api('/api/assessments', { method: 'POST', body: { ...f, moduleId, totalMarks: Number(f.totalMarks), weight: Number(f.weight) } });
      onSaved(a);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="New assignment" onClose={onClose}>
      <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
        <div className="input-group"><label className="input-label" htmlFor="as-title">Title</label>
          <input id="as-title" className="input-field" required value={f.title} onChange={set('title')} /></div>
        <div className="input-group"><label className="input-label" htmlFor="as-desc">Instructions</label>
          <textarea id="as-desc" className="input-field" rows={4} value={f.description} onChange={set('description')} /></div>
        <div className="page-grid-2" style={{ gap: 12 }}>
          <div className="input-group"><label className="input-label" htmlFor="as-type">Type</label>
            <select id="as-type" className="input-field" value={f.type} onChange={set('type')}>{['assignment', 'project', 'test', 'quiz', 'exam'].map(t => <option key={t}>{t}</option>)}</select></div>
          <div className="input-group"><label className="input-label" htmlFor="as-due">Due date</label>
            <input id="as-due" type="date" className="input-field" required value={f.dueDate} onChange={set('dueDate')} /></div>
          <div className="input-group"><label className="input-label" htmlFor="as-total">Total marks</label>
            <input id="as-total" type="number" min="1" className="input-field" value={f.totalMarks} onChange={set('totalMarks')} /></div>
          <div className="input-group"><label className="input-label" htmlFor="as-weight">Weight (%)</label>
            <input id="as-weight" type="number" min="0" max="100" className="input-field" value={f.weight} onChange={set('weight')} /></div>
        </div>
        <label style={{ display: 'flex', gap: 8, fontSize: 14 }}><input type="checkbox" checked={f.allowSubmission} onChange={set('allowSubmission')} /> Students submit online (PDF or DOCX)</label>
        <label style={{ display: 'flex', gap: 8, fontSize: 14 }}><input type="checkbox" checked={f.status === 'published'} onChange={e => setF(x => ({ ...x, status: e.target.checked ? 'published' : 'draft' }))} /> Publish now (otherwise saved as draft)</label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save assignment'}</button>
        </div>
      </form>
    </Modal>
  );
}

function Submissions({ assessment, onClose }) {
  const { addToast } = useData();
  const [state, setState] = useState({ loading: true, rows: [], error: '' });
  useEffect(() => {
    api(`/api/submissions?assessmentId=${assessment.id}`)
      .then(rows => setState({ loading: false, rows, error: '' }))
      .catch(e => setState({ loading: false, rows: [], error: e.message }));
  }, [assessment.id]);
  return (
    <Modal title={`Submissions — ${assessment.title}`} onClose={onClose} width={640}>
      {state.loading && <p className="form-hint">Loading…</p>}
      {state.error && <div className="form-error" role="alert">{state.error}</div>}
      {!state.loading && state.rows.length === 0 && <p className="form-hint">No submissions yet.</p>}
      {state.rows.map(s => (
        <div key={s.id} className="doc-row">
          <div className="doc-row-main">
            <div className="doc-row-title">{s.studentName} {s.isLate && <span className="badge badge-warning">Late</span>}</div>
            <div className="doc-row-meta">{s.file?.name} · {formatBytes(s.file?.size)} · {formatDateTime(s.submittedAt)}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => openFile(s.file.id, { download: true, name: s.file.name }).catch(e => addToast({ type: 'danger', title: 'Cannot download', body: e.message }))}><Download size={13} /> Download</button>
        </div>
      ))}
      <p className="form-hint" style={{ marginTop: 12 }}>Record marks and feedback on the Grades &amp; Marks page.</p>
    </Modal>
  );
}

export default function LecturerCourseContent() {
  const { user } = useAuth();
  const { modules, assessments, setAssessments, addToast } = useData();
  const myModules = modules.filter(m => m.lecturer === user?.id);
  const [moduleId, setModuleId] = useState('');
  const activeModule = moduleId || myModules[0]?.id || '';
  const [materials, setMaterials] = useState({ loading: true, rows: [], error: '' });
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const loadMaterials = useCallback(async () => {
    if (!activeModule) return setMaterials({ loading: false, rows: [], error: '' });
    try {
      setMaterials({ loading: false, rows: await api(`/api/materials?moduleId=${encodeURIComponent(activeModule)}`), error: '' });
    } catch (e) {
      setMaterials({ loading: false, rows: [], error: e.message });
    }
  }, [activeModule]);
  useEffect(() => { loadMaterials(); }, [loadMaterials]);

  const modAssessments = assessments.filter(a => a.moduleId === activeModule);

  const setMaterialStatus = async (m, status) => {
    try {
      const updated = await api(`/api/materials/${m.id}`, { method: 'PATCH', body: { status } });
      setMaterials(s => ({ ...s, rows: s.rows.map(r => (r.id === m.id ? updated : r)) }));
      addToast({ type: 'success', title: status === 'published' ? 'Published' : 'Moved to drafts', body: m.title });
    } catch (e) { addToast({ type: 'danger', title: 'Not saved', body: e.message }); }
  };
  const publishAssessment = async (a, status) => {
    try {
      const updated = await api(`/api/assessments/${a.id}`, { method: 'PATCH', body: { status } });
      setAssessments(list => list.map(x => (x.id === a.id ? updated : x)));
      addToast({ type: 'success', title: status === 'published' ? 'Assignment published' : 'Assignment unpublished', body: a.title });
    } catch (e) { addToast({ type: 'danger', title: 'Not saved', body: e.message }); }
  };

  if (!myModules.length) {
    return <div><PageHeader title="Course content" /><div className="page-body"><div className="card empty-state"><h3>No modules assigned</h3><p className="form-hint">An administrator assigns modules to you. Once assigned, you can publish materials and assignments here.</p></div></div></div>;
  }

  return (
    <div>
      <PageHeader title="Course content" subtitle="Materials and assignments for your modules" />
      <div className="page-body" style={{ display: 'grid', gap: 20 }}>
        <div className="input-group" style={{ maxWidth: 380 }}>
          <label className="input-label" htmlFor="cc-module">Module</label>
          <select id="cc-module" className="input-field" value={activeModule} onChange={e => setModuleId(e.target.value)}>
            {myModules.map(m => <option key={m.id} value={m.id}>{m.code} — {m.name}</option>)}
          </select>
        </div>

        <section className="card" aria-labelledby="cc-mat">
          <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
            <h2 id="cc-mat" style={{ fontSize: 18 }}>Materials</h2>
            <button className="btn btn-primary btn-sm" onClick={() => setModal('material')}><Upload size={13} /> Add material</button>
          </div>
          {materials.error && <div className="form-error" role="alert">{materials.error}</div>}
          {!materials.loading && materials.rows.length === 0 && <p className="form-hint">No materials yet. Upload notes, slides or links for your students.</p>}
          {materials.rows.map(m => (
            <div key={m.id} className="doc-row">
              <div className="doc-row-main">
                <div className="doc-row-title">{m.title} <PublishBadge status={m.status} /></div>
                <div className="doc-row-meta">{m.file ? `${m.file.name} · ${formatBytes(m.file.size)}` : m.linkUrl} · added {formatDate(m.createdAt)}</div>
                {m.description && <div style={{ fontSize: 13, marginTop: 4 }}>{m.description}</div>}
              </div>
              <div className="flex gap-1">
                {m.file && <button className="btn btn-ghost btn-sm" onClick={() => openFile(m.file.id)} aria-label={`Preview ${m.title}`}><Eye size={13} /></button>}
                {m.linkUrl && <a className="btn btn-ghost btn-sm" href={m.linkUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open link for ${m.title}`}><LinkIcon size={13} /></a>}
                {m.status === 'draft'
                  ? <button className="btn btn-sm btn-primary" onClick={() => setMaterialStatus(m, 'published')}><Send size={13} /> Publish</button>
                  : <button className="btn btn-sm btn-ghost" onClick={() => setMaterialStatus(m, 'draft')}><EyeOff size={13} /> Unpublish</button>}
                <button className="btn btn-ghost btn-sm" aria-label={`Delete ${m.title}`} onClick={() => setConfirm({ title: 'Delete this material?', message: `"${m.title}" will be removed for all students.`, confirmLabel: 'Delete', danger: true,
                  onConfirm: async () => { await api(`/api/materials/${m.id}`, { method: 'DELETE' }); await loadMaterials(); } })}><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </section>

        <section className="card" aria-labelledby="cc-asg">
          <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
            <h2 id="cc-asg" style={{ fontSize: 18 }}>Assignments &amp; assessments</h2>
            <button className="btn btn-primary btn-sm" onClick={() => setModal('assignment')}><Plus size={13} /> New assignment</button>
          </div>
          {modAssessments.length === 0 && <p className="form-hint">No assessments yet.</p>}
          {modAssessments.map(a => (
            <div key={a.id} className="doc-row">
              <div className="doc-row-main">
                <div className="doc-row-title">{a.title} <PublishBadge status={a.status} /></div>
                <div className="doc-row-meta">{a.type} · {a.totalMarks} marks · {a.weight}% · {dueLabel(a.dueDate)}{a.allowSubmission ? ' · online submission' : ''}</div>
              </div>
              <div className="flex gap-1">
                {a.allowSubmission && <button className="btn btn-ghost btn-sm" onClick={() => setModal({ submissions: a })}><Users size={13} /> Submissions</button>}
                {a.status === 'draft'
                  ? <button className="btn btn-sm btn-primary" onClick={() => setConfirm({ title: 'Publish this assignment?', message: 'Enrolled students will be notified and can see it immediately.', confirmLabel: 'Publish', onConfirm: () => publishAssessment(a, 'published') })}><Send size={13} /> Publish</button>
                  : <button className="btn btn-sm btn-ghost" onClick={() => publishAssessment(a, 'draft')}><EyeOff size={13} /> Unpublish</button>}
              </div>
            </div>
          ))}
        </section>
      </div>
      {modal === 'material' && <MaterialForm moduleId={activeModule} onClose={() => setModal(null)} onSaved={m => { setMaterials(s => ({ ...s, rows: [m, ...s.rows] })); addToast({ type: 'success', title: 'Material saved', body: m.title }); }} />}
      {modal === 'assignment' && <AssignmentForm moduleId={activeModule} onClose={() => setModal(null)} onSaved={a => { setAssessments(list => [...list, a]); addToast({ type: 'success', title: 'Assignment saved', body: a.title }); }} />}
      {modal?.submissions && <Submissions assessment={modal.submissions} onClose={() => setModal(null)} />}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
