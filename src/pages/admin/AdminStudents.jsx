import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../../components/PageHeader';
import { useData } from '../../contexts/DataContext';
import { Modal } from '../../components/Modal';
import { Search, UserPlus, Download } from 'lucide-react';

function EnrolmentManager({ student, onClose }) {
  const { modules, enrolments, updateEnrolment } = useData();
  const [moduleId, setModuleId] = useState('');
  const [busy, setBusy] = useState(null);
  const mine = enrolments.filter(e => e.studentId === student.id);
  const available = modules.filter(m => !mine.some(e => e.moduleId === m.id && e.status === 'active'));
  // Every change is saved to the database first; the list only changes once it succeeds.
  const run = async (key, payload) => {
    setBusy(key);
    const ok = await updateEnrolment(payload);
    setBusy(null);
    if (ok && key === 'add') setModuleId('');
  };
  return (
    <Modal title={`Modules — ${student.name}`} onClose={onClose} width={620}>
      {mine.length === 0 && <p className="form-hint">Not enrolled in any modules.</p>}
      {mine.map(e => {
        const m = modules.find(x => x.id === e.moduleId);
        return (
          <div key={e.id} className="doc-row">
            <div className="doc-row-main">
              <div className="doc-row-title">{m ? `${m.code} — ${m.name}` : e.moduleId}</div>
              <span className={`badge badge-${e.status === 'active' ? 'success' : 'neutral'}`}>{e.status}</span>
            </div>
            {e.status === 'active'
              ? <button className="btn btn-ghost btn-sm" disabled={busy === e.id} onClick={() => run(e.id, { id: e.id, status: 'withdrawn' })}>{busy === e.id ? 'Saving…' : 'Withdraw'}</button>
              : <button className="btn btn-ghost btn-sm" disabled={busy === e.id} onClick={() => run(e.id, { id: e.id, status: 'active' })}>{busy === e.id ? 'Saving…' : 'Re-activate'}</button>}
          </div>
        );
      })}
      <div className="flex gap-2" style={{ marginTop: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="input-group" style={{ flex: 1, minWidth: 220 }}>
          <label className="input-label" htmlFor="enrol-add">Enrol in module</label>
          <select id="enrol-add" className="input-field" value={moduleId} onChange={e => setModuleId(e.target.value)}>
            <option value="">Choose a module…</option>
            {available.map(m => <option key={m.id} value={m.id}>{m.code} — {m.name} ({m.enrolled}/{m.capacity})</option>)}
          </select>
        </div>
        <button className="btn btn-primary" disabled={!moduleId || busy === 'add'} onClick={() => run('add', { studentId: student.id, moduleId })}>
          {busy === 'add' ? 'Saving…' : 'Enrol'}
        </button>
      </div>
    </Modal>
  );
}

export default function AdminStudents() {
  const { users, enrolments, riskCases, exportToCsv } = useData();
  const [managing, setManaging] = useState(null);
  const [search, setSearch] = useState('');

  const students = users.filter(u => u.role === 'student');
  const filtered = students.filter(s =>
    !search ||
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.studentId?.toLowerCase().includes(search.toLowerCase()) ||
    s.programme?.toLowerCase().includes(search.toLowerCase())
  );

  const handleExportCsv = () => {
    const headers = ['Student Name', 'Student ID', 'Email', 'Programme', 'Year', 'Status'];
    const rows = students.map(s => {
      const atRisk = riskCases.find(rc => rc.studentId === s.id);
      return [s.name, s.studentId || '', s.email, s.programme || '', `Year ${s.year || 1}`, atRisk ? `At Risk (${atRisk.priority})` : 'Active'];
    });
    exportToCsv('unisphere_registered_students', headers, rows);
  };

  return (
    <div>
      <PageHeader
        title="Students"
        subtitle={`All registered university learners (${students.length} total)`}
        actions={
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm" onClick={handleExportCsv}>
              <Download size={14} /> Export CSV
            </button>
            <Link className="btn btn-primary btn-sm" to="/admin/applications" title="Students are registered by approving an application">
              <UserPlus size={14} /> Review applications
            </Link>
          </div>
        }
      />

      <div className="page-body">
        <div className="card">
          <div style={{ marginBottom: 16 }}>
            <div className="search-wrap" style={{ maxWidth: 340 }}>
              <Search size={14} />
              <input
                className="input-field"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by name, ID, or degree…"
                style={{ paddingLeft: 34 }}
              />
            </div>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Student ID</th>
                  <th>Programme</th>
                  <th>Year</th>
                  <th>Enrolments</th>
                  <th>Academic Status</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(s => {
                  const enrolCount = enrolments.filter(e => e.studentId === s.id && e.status === 'active').length;
                  const atRisk = riskCases.find(rc => rc.studentId === s.id);
                  return (
                    <tr key={s.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="avatar" style={{ width: 32, height: 32, background: '#d9e8c1', color: '#34503a', fontSize: 12 }}>
                            {s.avatar}
                          </div>
                          <div>
                            <span style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'block' }}>{s.name}</span>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.email}</span>
                          </div>
                        </div>
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600 }}>{s.studentId}</td>
                      <td style={{ fontSize: 13 }}>{s.programme}</td>
                      <td>Year {s.year || 1}</td>
                      <td>
                        <span className="badge badge-neutral">{enrolCount || s.modules?.length || 0} modules</span>
                      </td>
                      <td>
                        {atRisk ? (
                          <span className={`badge badge-${atRisk.priority === 'high' ? 'danger' : 'warning'}`}>
                            ⚠ At Risk ({atRisk.priority})
                          </span>
                        ) : (
                          <span className="badge badge-success">Active</span>
                        )}
                      </td>
                      <td><button className="btn btn-ghost btn-sm" onClick={() => setManaging(s)} aria-label={`Manage modules for ${s.name}`}>Modules</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {managing && <EnrolmentManager student={managing} onClose={() => setManaging(null)} />}
    </div>
  );
}
