import { useState } from 'react';
import PageHeader from '../../components/PageHeader';
import { useData } from '../../contexts/DataContext';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';
import { Search, GraduationCap, BookOpen, Mail, Phone, MapPin, Download, CheckCircle2, UserPlus } from 'lucide-react';

function InviteStaffModal({ onClose, onInvited }) {
  const [f, setF] = useState({ name: '', email: '', role: 'lecturer', faculty: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/api/admin/users', { method: 'POST', body: f });
      onInvited(r);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Invite a staff member" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
        <p className="form-hint">They receive an email with a one-time link to set their own password. No password is ever sent.</p>
        <div className="input-group"><label className="input-label" htmlFor="inv-name">Full name</label>
          <input id="inv-name" className="input-field" required value={f.name} onChange={set('name')} /></div>
        <div className="input-group"><label className="input-label" htmlFor="inv-email">Work email</label>
          <input id="inv-email" type="email" className="input-field" required value={f.email} onChange={set('email')} /></div>
        <div className="input-group"><label className="input-label" htmlFor="inv-role">Role</label>
          <select id="inv-role" className="input-field" value={f.role} onChange={set('role')}>
            <option value="lecturer">Lecturer</option>
            <option value="success_officer">Student support officer</option>
            <option value="admin">Administrator</option>
          </select></div>
        <div className="input-group"><label className="input-label" htmlFor="inv-fac">Faculty / department (optional)</label>
          <input id="inv-fac" className="input-field" value={f.faculty} onChange={set('faculty')} /></div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending invitation…' : 'Send invitation'}</button>
        </div>
      </form>
    </Modal>
  );
}


export default function AdminLecturers() {
  const { users, modules, programmes, exportToCsv, addToast, setUsers } = useData();
  const [showInvite, setShowInvite] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedFaculty, setSelectedFaculty] = useState('All');

  const lecturers = users.filter(u => u.role === 'lecturer');
  const faculties = ['All', 'Computing & ICT', 'Engineering & Built Environment', 'Commerce & Management Sciences', 'Health Sciences', 'Law & Humanities'];

  const filtered = lecturers.filter(l => {
    const matchesSearch = !search ||
      l.name.toLowerCase().includes(search.toLowerCase()) ||
      l.email.toLowerCase().includes(search.toLowerCase()) ||
      l.title?.toLowerCase().includes(search.toLowerCase()) ||
      l.faculty?.toLowerCase().includes(search.toLowerCase());

    const matchesFaculty = selectedFaculty === 'All' ||
      l.faculty?.toLowerCase().includes(selectedFaculty.toLowerCase().split(' ')[0]);

    return matchesSearch && matchesFaculty;
  });

  const handleExportCsv = () => {
    const headers = ['Staff Name', 'Official Email', 'Faculty', 'Title', 'Assigned Modules Count', 'Contact Office'];
    const rows = lecturers.map(l => {
      const myMods = modules.filter(m => m.lecturer === l.id);
      return [
        l.name,
        l.email,
        l.faculty || '',
        l.title || 'Lecturer',
        myMods.length,
        l.office || 'Campus Main'
      ];
    });
    exportToCsv('unisphere_academic_faculty_staff', headers, rows);
  };

  return (
    <div>
      <PageHeader
        title="Academic Staff & Lecturers"
        subtitle={`Directory of professors and lecturers managing academic degree programmes (${lecturers.length} faculty members)`}
        actions={
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm" onClick={handleExportCsv}>
              <Download size={14} /> Export Faculty CSV
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => setShowInvite(true)}>
              <UserPlus size={14} /> Invite staff member
            </button>
          </div>
        }
      />

      <div className="page-body">
        {/* Controls */}
        <div className="card" style={{ padding: 18, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div className="search-wrap" style={{ maxWidth: 320, width: '100%' }}>
              <Search size={14} />
              <input
                className="input-field"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search lecturers, titles, faculties…"
                style={{ paddingLeft: 34 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {faculties.map(f => (
                <button
                  key={f}
                  onClick={() => setSelectedFaculty(f)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 100,
                    fontSize: 12,
                    fontWeight: 600,
                    background: selectedFaculty === f ? 'var(--navy)' : 'var(--surface-mid)',
                    color: selectedFaculty === f ? 'var(--gold)' : 'var(--text-secondary)',
                    border: selectedFaculty === f ? '1px solid var(--navy)' : '1px solid var(--surface-dark)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Staff Directory Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
          {filtered.map(lecturer => {
            const myMods = modules.filter(m => m.lecturer === lecturer.id);
            const totalEnrolled = myMods.reduce((acc, m) => acc + (m.enrolled || 0), 0);

            return (
              <div
                key={lecturer.id}
                className="card"
                style={{
                  borderTop: '3px solid var(--navy)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  padding: 20
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                    <div
                      className="avatar"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        background: 'var(--navy)',
                        color: 'var(--gold)',
                        fontWeight: 800,
                        fontSize: 15,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      {lecturer.avatar || 'PF'}
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: 16, color: 'var(--navy)', fontWeight: 700 }}>
                        {lecturer.name}
                      </h4>
                      <div style={{ fontSize: 12, color: 'var(--gold)', fontWeight: 600 }}>
                        {lecturer.title || 'Lecturer / Course Lead'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {lecturer.faculty}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)', marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Mail size={13} color="var(--text-muted)" />
                      <span style={{ fontFamily: 'monospace' }}>{lecturer.email}</span>
                    </div>
                    {lecturer.office && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <MapPin size={13} color="var(--text-muted)" />
                        <span>{lecturer.office}</span>
                      </div>
                    )}
                    {lecturer.phone && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Phone size={13} color="var(--text-muted)" />
                        <span>{lecturer.phone}</span>
                      </div>
                    )}
                  </div>

                  {/* Modules Taught */}
                  <div style={{ borderTop: '1px solid var(--surface-dark)', paddingTop: 12, marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--navy)', textTransform: 'uppercase' }}>
                        Assigned Modules ({myMods.length})
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {totalEnrolled} total students
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {myMods.map(m => (
                        <span
                          key={m.id}
                          style={{
                            background: 'var(--surface-mid)',
                            border: '1px solid var(--surface-dark)',
                            borderRadius: 4,
                            padding: '3px 8px',
                            fontSize: 11
                          }}
                          title={m.name}
                        >
                          <strong>{m.code}</strong> — {m.name.length > 24 ? m.name.slice(0, 24) + '…' : m.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--surface-dark)' }}>
                  <span className="badge badge-success" style={{ fontSize: 10 }}>
                    Active Teaching Staff
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {showInvite && (
        <InviteStaffModal onClose={() => setShowInvite(false)} onInvited={(r) => {
          setUsers(list => [...list, r.user]);
          addToast(r.activationEmail === 'sent'
            ? { type: 'success', title: 'Invitation sent', body: `${r.user.name} will receive an activation email.` }
            : { type: 'danger', title: 'Account created, email failed', body: 'Ask them to use "Forgot password" on the sign-in page to get a new activation link.' });
        }} />
      )}
    </div>
  );
}

