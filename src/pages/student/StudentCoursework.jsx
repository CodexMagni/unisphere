import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eye, Upload, CheckCircle2, Link as LinkIcon, FileText } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { api, uploadFile, openFile, formatDate, formatDateTime, formatBytes, dueLabel } from '../../lib/api';

export default function StudentCoursework() {
  const { user } = useAuth();
  const { modules, enrolments, assessments, grades, addToast } = useData();
  const myModuleIds = enrolments.filter(e => e.studentId === user?.id && e.status !== 'withdrawn').map(e => e.moduleId);
  const myModules = modules.filter(m => myModuleIds.includes(m.id));
  const [moduleId, setModuleId] = useState('');
  const active = moduleId || myModules[0]?.id || '';
  const [materials, setMaterials] = useState({ loading: true, rows: [], error: '' });
  const [submissions, setSubmissions] = useState([]);
  const [uploads, setUploads] = useState({});
  const inputs = useRef({});

  const load = useCallback(async () => {
    try {
      const [mats, subs] = await Promise.all([api('/api/materials'), api('/api/submissions')]);
      setMaterials({ loading: false, rows: mats, error: '' });
      setSubmissions(subs);
    } catch (e) {
      setMaterials({ loading: false, rows: [], error: e.message });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async (a, file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setUploads(u => ({ ...u, [a.id]: { error: 'Files must be 5 MB or smaller.' } }));
    setUploads(u => ({ ...u, [a.id]: { progress: 0 } }));
    try {
      const s = await uploadFile(`/api/assessments/${a.id}/submission`, { file, onProgress: p => setUploads(u => ({ ...u, [a.id]: { progress: p } })) });
      setSubmissions(list => [...list.filter(x => x.assessmentId !== a.id), s]);
      setUploads(u => ({ ...u, [a.id]: { done: true } }));
      addToast({ type: 'success', title: 'Submission received', body: `${a.title} — ${file.name}` });
    } catch (e) {
      setUploads(u => ({ ...u, [a.id]: { error: e.message } }));
    } finally {
      if (inputs.current[a.id]) inputs.current[a.id].value = '';
    }
  };

  if (!myModules.length) {
    return <div><PageHeader title="Coursework" /><div className="page-body"><div className="card empty-state"><FileText size={28} aria-hidden /><h3>No modules yet</h3><p className="form-hint">Your modules appear here once your registration is complete.</p></div></div></div>;
  }

  const mats = materials.rows.filter(m => m.moduleId === active);
  const asg = assessments.filter(a => a.moduleId === active).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));

  return (
    <div>
      <PageHeader title="Coursework" subtitle="Materials, assignments and feedback for your modules" />
      <div className="page-body" style={{ display: 'grid', gap: 20 }}>
        <div className="tabs" role="tablist" aria-label="Modules" style={{ flexWrap: 'wrap' }}>
          {myModules.map(m => (
            <button key={m.id} role="tab" aria-selected={active === m.id} className={`tab ${active === m.id ? 'active' : ''}`} onClick={() => setModuleId(m.id)}>{m.code}</button>
          ))}
        </div>

        <section className="card" aria-labelledby="sc-mat">
          <h2 id="sc-mat" style={{ fontSize: 18, marginBottom: 8 }}>Materials</h2>
          {materials.loading && <p className="form-hint" aria-busy="true">Loading…</p>}
          {materials.error && <div className="form-error" role="alert">{materials.error}</div>}
          {!materials.loading && mats.length === 0 && <p className="form-hint">Your lecturer hasn't published any materials for this module yet.</p>}
          {mats.map(m => (
            <div key={m.id} className="doc-row">
              <div className="doc-row-main">
                <div className="doc-row-title">{m.title}</div>
                <div className="doc-row-meta">Published {formatDate(m.publishedAt)}{m.file ? ` · ${formatBytes(m.file.size)}` : ''}</div>
                {m.description && <div style={{ fontSize: 13, marginTop: 4 }}>{m.description}</div>}
              </div>
              <div className="flex gap-1">
                {m.file && <>
                  <button className="btn btn-ghost btn-sm" onClick={() => openFile(m.file.id).catch(e => addToast({ type: 'danger', title: 'Cannot open', body: e.message }))} aria-label={`Open ${m.title}`}><Eye size={13} /></button>
                  <button className="btn btn-primary btn-sm" onClick={() => openFile(m.file.id, { download: true, name: m.file.name }).catch(e => addToast({ type: 'danger', title: 'Cannot download', body: e.message }))}><Download size={13} /> Download</button>
                </>}
                {m.linkUrl && <a className="btn btn-ghost btn-sm" href={m.linkUrl} target="_blank" rel="noopener noreferrer"><LinkIcon size={13} /> Open link</a>}
              </div>
            </div>
          ))}
        </section>

        <section className="card" aria-labelledby="sc-asg">
          <h2 id="sc-asg" style={{ fontSize: 18, marginBottom: 8 }}>Assignments &amp; results</h2>
          {asg.length === 0 && <p className="form-hint">No assignments published yet.</p>}
          {asg.map(a => {
            const sub = submissions.find(s => s.assessmentId === a.id);
            const grade = grades.find(g => g.assessmentId === a.id && g.studentId === user?.id);
            const up = uploads[a.id] || {};
            return (
              <div key={a.id} className="doc-row" style={{ alignItems: 'flex-start' }}>
                <div className="doc-row-main">
                  <div className="doc-row-title">{a.title} <span className="badge badge-neutral">{a.type}</span></div>
                  <div className="doc-row-meta">{dueLabel(a.dueDate)} · {a.totalMarks} marks · {a.weight}% of module</div>
                  {a.description && <p style={{ fontSize: 13, marginTop: 6, whiteSpace: 'pre-wrap' }}>{a.description}</p>}
                  {sub && <div className="form-success" style={{ marginTop: 8, padding: '6px 10px' }}><CheckCircle2 size={13} aria-hidden /> Submitted {formatDateTime(sub.submittedAt)} · {sub.file?.name}{sub.isLate ? ' (late)' : ''}</div>}
                  {grade && (
                    <div className="note-bubble" style={{ marginTop: 8 }}>
                      <strong>Result: {grade.mark}/{a.totalMarks}</strong> ({Math.round((grade.mark / a.totalMarks) * 100)}%)
                      {grade.feedback && <div style={{ marginTop: 4 }}>Feedback: {grade.feedback}</div>}
                    </div>
                  )}
                  {up.progress !== undefined && !up.done && <div role="status" style={{ marginTop: 8, fontSize: 12 }}>Uploading… {up.progress}%<div className="upload-progress"><span style={{ width: `${up.progress}%` }} /></div></div>}
                  {up.error && <div className="form-error" role="alert" style={{ marginTop: 8, padding: '6px 10px' }}>{up.error}</div>}
                </div>
                {a.allowSubmission && !grade && (
                  <div>
                    <input id={`sub-${a.id}`} type="file" className="sr-only" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      ref={el => { inputs.current[a.id] = el; }} onChange={e => submit(a, e.target.files?.[0])} />
                    <label htmlFor={`sub-${a.id}`} className={`btn btn-sm ${sub ? 'btn-ghost' : 'btn-primary'}`} role="button" tabIndex={0} style={{ cursor: 'pointer' }}
                      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), inputs.current[a.id]?.click())}>
                      <Upload size={13} /> {sub ? 'Replace submission' : 'Submit work'}
                    </label>
                    <div className="form-hint" style={{ marginTop: 4 }}>PDF or DOCX, max 5 MB</div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
