import { useEffect, useState } from 'react';
import { Plus, Pencil, CalendarRange, BookOpen, Layers } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { Modal } from '../../components/Modal';
import { useData } from '../../contexts/DataContext';
import { api, formatDate } from '../../lib/api';

function Input({ id, label, ...props }) {
  return (
    <div className="input-group">
      <label className="input-label" htmlFor={id}>{label}</label>
      <input id={id} className="input-field" {...props} />
    </div>
  );
}

function ProgrammeForm({ initial, onSaved, onClose }) {
  const { addToast } = useData();
  const [f, setF] = useState(() => ({
    name: initial?.name || '', code: initial?.code || '', faculty: initial?.faculty || '', description: initial?.description || '',
    years: initial?.years || 3, credits: initial?.credits || 360, nqf: initial?.nqf || 7, fee: initial?.fee || 0,
    intakeDate: initial?.intakeDate || '', applicationDeadline: initial?.applicationDeadline || '', isOpen: initial?.isOpen !== false,
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = { ...f, years: Number(f.years), credits: Number(f.credits), nqf: Number(f.nqf), fee: Number(f.fee),
        intakeDate: f.intakeDate || null, applicationDeadline: f.applicationDeadline || null };
      const saved = await api(initial ? `/api/programmes/${initial.id}` : '/api/programmes', { method: initial ? 'PATCH' : 'POST', body });
      addToast({ type: 'success', title: initial ? 'Programme updated' : 'Programme created', body: saved.name });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={initial ? `Edit ${initial.name}` : 'New programme'} onClose={onClose} width={640}>
      <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
        <div className="page-grid-2" style={{ gap: 12 }}>
          <Input id="pg-name" label="Name" value={f.name} onChange={set('name')} required />
          <Input id="pg-code" label="Code" value={f.code} onChange={set('code')} />
          <Input id="pg-fac" label="Faculty" value={f.faculty} onChange={set('faculty')} required />
          <Input id="pg-fee" label="Annual fee (R)" type="number" min="0" step="0.01" value={f.fee} onChange={set('fee')} />
          <Input id="pg-years" label="Duration (years)" type="number" min="1" max="8" value={f.years} onChange={set('years')} />
          <Input id="pg-credits" label="Credits" type="number" min="1" value={f.credits} onChange={set('credits')} />
          <Input id="pg-nqf" label="NQF level" type="number" min="1" max="10" value={f.nqf} onChange={set('nqf')} />
          <Input id="pg-intake" label="Next intake date" type="date" value={f.intakeDate} onChange={set('intakeDate')} />
          <Input id="pg-deadline" label="Application deadline" type="date" value={f.applicationDeadline} onChange={set('applicationDeadline')} />
        </div>
        <div className="input-group">
          <label className="input-label" htmlFor="pg-desc">Short description</label>
          <textarea id="pg-desc" className="input-field" rows={3} value={f.description} onChange={set('description')} />
        </div>
        <label style={{ display: 'flex', gap: 8, fontSize: 14 }}><input type="checkbox" checked={f.isOpen} onChange={set('isOpen')} /> Accepting applications</label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save programme'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ModuleForm({ programmes, lecturers, terms, onSaved, onClose }) {
  const { addToast } = useData();
  const [f, setF] = useState({ code: '', name: '', credits: 15, semester: 1, year: 1, capacity: 100, programmeId: programmes[0]?.id || '', lecturerId: '', termId: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const m = await api('/api/modules', { method: 'POST', body: { ...f, credits: Number(f.credits), semester: Number(f.semester), year: Number(f.year), capacity: Number(f.capacity), lecturerId: f.lecturerId || null, termId: f.termId || null } });
      addToast({ type: 'success', title: 'Module created', body: `${m.code} ${m.name}` });
      onSaved(m);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="New module" onClose={onClose} width={640}>
      <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
        <div className="page-grid-2" style={{ gap: 12 }}>
          <Input id="md-code" label="Code" value={f.code} onChange={set('code')} required />
          <Input id="md-name" label="Name" value={f.name} onChange={set('name')} required />
          <div className="input-group"><label className="input-label" htmlFor="md-prog">Programme</label>
            <select id="md-prog" className="input-field" value={f.programmeId} onChange={set('programmeId')}>{programmes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="input-group"><label className="input-label" htmlFor="md-lec">Lecturer</label>
            <select id="md-lec" className="input-field" value={f.lecturerId} onChange={set('lecturerId')}><option value="">Unassigned</option>{lecturers.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
          <div className="input-group"><label className="input-label" htmlFor="md-term">Term</label>
            <select id="md-term" className="input-field" value={f.termId} onChange={set('termId')}><option value="">None</option>{terms.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <Input id="md-credits" label="Credits" type="number" min="1" value={f.credits} onChange={set('credits')} />
          <Input id="md-year" label="Year of study" type="number" min="1" max="6" value={f.year} onChange={set('year')} />
          <Input id="md-sem" label="Semester" type="number" min="1" max="2" value={f.semester} onChange={set('semester')} />
          <Input id="md-cap" label="Capacity" type="number" min="1" value={f.capacity} onChange={set('capacity')} />
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create module'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminCurriculum() {
  const { programmes, modules, users, setModules, setProgrammes, addToast } = useData();
  const [terms, setTerms] = useState([]);
  const [tab, setTab] = useState('modules');
  const [modal, setModal] = useState(null);
  const [termForm, setTermForm] = useState({ name: '', startDate: '', endDate: '' });
  const [termError, setTermError] = useState('');
  const [progFilter, setProgFilter] = useState('');
  const lecturers = users.filter(u => u.role === 'lecturer');

  useEffect(() => { api('/api/terms').then(setTerms).catch(() => setTerms([])); }, []);

  const assign = async (mod, patch) => {
    try {
      const updated = await api(`/api/modules/${mod.id}`, { method: 'PATCH', body: patch });
      setModules(ms => ms.map(m => (m.id === updated.id ? updated : m)));
      addToast({ type: 'success', title: 'Module updated', body: `${updated.code} saved.` });
    } catch (e) {
      addToast({ type: 'danger', title: 'Not saved', body: e.message });
    }
  };

  const addTerm = async (e) => {
    e.preventDefault();
    setTermError('');
    try {
      const t = await api('/api/terms', { method: 'POST', body: termForm });
      setTerms(ts => [t, ...ts]);
      setTermForm({ name: '', startDate: '', endDate: '' });
      addToast({ type: 'success', title: 'Term created', body: t.name });
    } catch (err) {
      setTermError(err.message);
    }
  };

  const shownModules = modules.filter(m => !progFilter || m.programme === progFilter);

  return (
    <div>
      <PageHeader title="Curriculum" subtitle="Programmes, terms, modules and teacher assignments" />
      <div className="page-body">
        <div className="tabs" role="tablist">
          {[['modules', 'Modules & teachers', BookOpen], ['programmes', 'Programmes', Layers], ['terms', 'Terms', CalendarRange]].map(([t, label, Icon]) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}><Icon size={13} aria-hidden /> {label}</button>
          ))}
        </div>

        {tab === 'modules' && (
          <div className="card">
            <div className="flex items-center justify-between gap-2" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
              <div className="input-group" style={{ minWidth: 220 }}>
                <label className="input-label" htmlFor="cur-prog">Programme</label>
                <select id="cur-prog" className="input-field" value={progFilter} onChange={e => setProgFilter(e.target.value)}>
                  <option value="">All programmes</option>{programmes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => setModal('module')}><Plus size={13} /> New module</button>
            </div>
            <div className="table-wrapper">
              <table>
                <thead><tr><th>Module</th><th>Programme</th><th>Year / Sem</th><th>Enrolled</th><th>Lecturer</th><th>Term</th></tr></thead>
                <tbody>
                  {shownModules.map(m => (
                    <tr key={m.id}>
                      <td><strong>{m.code}</strong><div className="form-hint">{m.name}</div></td>
                      <td style={{ fontSize: 13 }}>{programmes.find(p => p.id === m.programme)?.name || '—'}</td>
                      <td style={{ fontSize: 13 }}>Y{m.year} · S{m.semester}</td>
                      <td style={{ fontSize: 13 }}>{m.enrolled}/{m.capacity}</td>
                      <td>
                        <label className="sr-only" htmlFor={`lec-${m.id}`}>Lecturer for {m.code}</label>
                        <select id={`lec-${m.id}`} className="input-field" style={{ minWidth: 170, padding: '6px 10px' }} value={m.lecturer || ''} onChange={e => assign(m, { lecturerId: e.target.value || null })}>
                          <option value="">Unassigned</option>{lecturers.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <label className="sr-only" htmlFor={`term-${m.id}`}>Term for {m.code}</label>
                        <select id={`term-${m.id}`} className="input-field" style={{ minWidth: 130, padding: '6px 10px' }} value={m.termId || ''} onChange={e => assign(m, { termId: e.target.value || null })}>
                          <option value="">None</option>{terms.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'programmes' && (
          <div className="card">
            <div className="flex justify-between items-center" style={{ marginBottom: 14 }}>
              <p className="form-hint">Fees, intake dates and deadlines appear on the public application pages.</p>
              <button className="btn btn-primary btn-sm" onClick={() => setModal({ programme: null })}><Plus size={13} /> New programme</button>
            </div>
            <div className="table-wrapper">
              <table>
                <thead><tr><th>Programme</th><th>Fee / year</th><th>Intake</th><th>Deadline</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {programmes.map(p => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong><div className="form-hint">{p.code} · {p.faculty}</div></td>
                      <td style={{ fontSize: 13 }}>R{Number(p.fee).toLocaleString('en-ZA')}</td>
                      <td style={{ fontSize: 13 }}>{formatDate(p.intakeDate)}</td>
                      <td style={{ fontSize: 13 }}>{formatDate(p.applicationDeadline)}</td>
                      <td>{p.isOpen ? <span className="badge badge-success">Open</span> : <span className="badge badge-neutral">Closed</span>}</td>
                      <td><button className="btn btn-ghost btn-sm" onClick={() => setModal({ programme: p })} aria-label={`Edit ${p.name}`}><Pencil size={13} /> Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'terms' && (
          <div className="page-grid-2" style={{ gap: 20, alignItems: 'start' }}>
            <form className="card" onSubmit={addTerm} style={{ display: 'grid', gap: 12 }}>
              <h3>New term</h3>
              <Input id="t-name" label="Name" placeholder="e.g. 2027 Semester 1" value={termForm.name} onChange={e => setTermForm(t => ({ ...t, name: e.target.value }))} required />
              <Input id="t-start" label="Start date" type="date" value={termForm.startDate} onChange={e => setTermForm(t => ({ ...t, startDate: e.target.value }))} required />
              <Input id="t-end" label="End date" type="date" value={termForm.endDate} onChange={e => setTermForm(t => ({ ...t, endDate: e.target.value }))} required />
              {termError && <div className="form-error" role="alert">{termError}</div>}
              <button className="btn btn-primary" style={{ justifySelf: 'start' }}>Create term</button>
            </form>
            <div className="card">
              <h3 style={{ marginBottom: 10 }}>Terms</h3>
              {terms.length === 0 && <p className="form-hint">No terms yet.</p>}
              <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
                {terms.map(t => <li key={t.id}><strong>{t.name}</strong> <span className="form-hint">{formatDate(t.startDate)} – {formatDate(t.endDate)}</span></li>)}
              </ul>
            </div>
          </div>
        )}
      </div>
      {modal === 'module' && <ModuleForm programmes={programmes} lecturers={lecturers} terms={terms} onClose={() => setModal(null)} onSaved={m => setModules(ms => [...ms, m])} />}
      {modal?.programme !== undefined && modal !== 'module' && (
        <ProgrammeForm initial={modal.programme} onClose={() => setModal(null)}
          onSaved={p => setProgrammes(ps => (ps.some(x => x.id === p.id) ? ps.map(x => (x.id === p.id ? p : x)) : [...ps, p]))} />
      )}
    </div>
  );
}
