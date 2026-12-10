import { useCallback, useEffect, useState } from 'react';
import { Shield, RefreshCw } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { api, formatDateTime } from '../../lib/api';

const CATEGORY = {
  application: { label: 'Admissions', badge: 'info' },
  file: { label: 'Documents', badge: 'navy' },
  user: { label: 'Accounts', badge: 'neutral' },
  grade: { label: 'Academic', badge: 'success' },
  assessment: { label: 'Academic', badge: 'success' },
  attendance: { label: 'Academic', badge: 'success' },
  material: { label: 'Academic', badge: 'success' },
  announcement: { label: 'Academic', badge: 'success' },
  module: { label: 'Curriculum', badge: 'neutral' },
  programme: { label: 'Curriculum', badge: 'neutral' },
  term: { label: 'Curriculum', badge: 'neutral' },
  enrolment: { label: 'Enrolment', badge: 'info' },
  risk_case: { label: 'Support', badge: 'warning' },
  email: { label: 'Email', badge: 'danger' },
  system: { label: 'System', badge: 'neutral' },
};

const TYPES = ['', 'application', 'file', 'user', 'grade', 'module', 'risk_case', 'email'];

export default function AdminAudit() {
  const [state, setState] = useState({ loading: true, error: '', rows: [] });
  const [type, setType] = useState('');

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true }));
    try {
      const rows = await api(`/api/audit${type ? `?entityType=${type}` : ''}`);
      setState({ loading: false, error: '', rows });
    } catch (e) {
      setState({ loading: false, error: e.message, rows: [] });
    }
  }, [type]);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <PageHeader title="Audit Log" subtitle="Append-only record of administrative and academic actions"
        actions={<button className="btn btn-ghost btn-sm" onClick={load}><RefreshCw size={14} /> Refresh</button>} />
      <div className="page-body">
        <div style={{ background: 'var(--success-bg)', border: '1px solid var(--success-border)', borderRadius: 'var(--radius-lg)', padding: '12px 18px', marginBottom: 20, display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, color: '#1e5c3a' }}>
          <Shield size={16} aria-hidden />
          Entries are written by the server and cannot be edited or deleted from the application. Showing the latest 500.
        </div>
        <div className="input-group" style={{ maxWidth: 260, marginBottom: 16 }}>
          <label className="input-label" htmlFor="audit-type">Filter</label>
          <select id="audit-type" className="input-field" value={type} onChange={e => setType(e.target.value)}>
            {TYPES.map(t => <option key={t} value={t}>{t ? (CATEGORY[t]?.label || t) + ` (${t})` : 'All activity'}</option>)}
          </select>
        </div>
        <div className="card" style={{ padding: 0 }}>
          {state.error && <div className="form-error" role="alert" style={{ margin: 16 }}>{state.error}</div>}
          {state.loading && <p className="form-hint" style={{ padding: 16 }} aria-busy="true">Loading…</p>}
          {!state.loading && !state.error && state.rows.length === 0 && <div className="empty-state"><h3>No activity yet</h3></div>}
          {state.rows.length > 0 && (
            <div className="table-wrapper">
              <table>
                <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Record</th><th>Category</th></tr></thead>
                <tbody>
                  {state.rows.map(log => {
                    const cat = CATEGORY[log.entityType] || { label: log.entityType, badge: 'neutral' };
                    const d = log.details || {};
                    return (
                      <tr key={log.id}>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{formatDateTime(log.timestamp)}</td>
                        <td style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap' }}>{log.actor}</td>
                        <td style={{ fontSize: 13 }}>
                          {log.action.replace(/[._]/g, ' ')}
                          {d.from && d.to && <span className="form-hint"> ({d.from} → {d.to})</span>}
                          {d.reason && <div className="form-hint">Reason: {d.reason}</div>}
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{d.applicationId || log.entityId || '—'}</td>
                        <td><span className={`badge badge-${cat.badge}`}>{cat.label}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
