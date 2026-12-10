import PageHeader from '../../components/PageHeader';
import { useData } from '../../contexts/DataContext';
import { appStatus } from '../../lib/api';
import { Users, BookOpen, FileText, AlertTriangle, TrendingUp, CheckCircle, Clock, XCircle, GraduationCap } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';

const enrolmentData = [
  { month: 'Jan', students: 120 }, { month: 'Feb', students: 145 }, { month: 'Mar', students: 210 },
  { month: 'Apr', students: 320 }, { month: 'May', students: 280 }, { month: 'Jun', students: 195 },
];
const moduleData = [
  { name: 'CSC201', pass: 72, fail: 28 }, { name: 'CSC202', pass: 81, fail: 19 },
  { name: 'CSC203', pass: 68, fail: 32 }, { name: 'MAT201', pass: 60, fail: 40 },
];

export default function AdminDashboard() {
  const { users, programmes, riskCases, applications } = useData();
  const students = users.filter(u => u.role === 'student');
  const lecturers = users.filter(u => u.role === 'lecturer');
  const highRisk = riskCases.filter(r => r.priority === 'high').length;
  const pending = applications.filter(a => ['submitted', 'under_review', 'info_required'].includes(a.status)).length;

  const stats = [
    { label: 'Registered Students', value: students.length, icon: Users, color: 'navy', bg: '#dff0e6', iconColor: 'var(--navy)' },
    { label: 'Academic Staff', value: lecturers.length, icon: GraduationCap, color: 'gold', bg: '#e8f2d8', iconColor: '#4a7157' },
    { label: 'Active Programmes', value: programmes.length, icon: BookOpen, color: 'info', bg: 'var(--info-bg)', iconColor: 'var(--info)' },
    { label: 'Pending Applications', value: pending, icon: FileText, color: 'warning', bg: 'var(--warning-bg)', iconColor: 'var(--warning)' },
  ];

  return (
    <div>
      <PageHeader title="Admin Dashboard" subtitle="University-wide overview" />
      <div className="page-body">
        <div className="stats-grid" style={{ marginBottom: 28 }}>
          {stats.map(s => (
            <div key={s.label} className={`stat-card ${s.color}`}>
              <div className="stat-icon" style={{ background: s.bg }}>
                <s.icon size={20} color={s.iconColor} />
              </div>
              <div className="stat-value">{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="page-grid-2">
          <div className="card">
            <h3 style={{ marginBottom: 20 }}>Enrolment Trend</h3>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={enrolmentData}>
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line type="monotone" dataKey="students" stroke="var(--navy)" strokeWidth={2} dot={{ fill: 'var(--navy)', r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="card">
            <h3 style={{ marginBottom: 20 }}>Module Pass Rates (%)</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={moduleData}>
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="pass" fill="var(--navy)" radius={[4,4,0,0]} name="Pass %" />
                <Bar dataKey="fail" fill="#e8d5d2" radius={[4,4,0,0]} name="Fail %" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="page-grid-2" style={{ marginTop: 24 }}>
          <div className="card">
            <div className="flex items-center justify-between" style={{ marginBottom: 16 }}>
              <h3>Recent Applications</h3>
              <span className="badge badge-info">{applications.length} total</span>
            </div>
            <div className="table-wrapper">
              <table>
                <thead><tr>
                  <th>Applicant</th><th>Programme</th><th>Status</th>
                </tr></thead>
                <tbody>
                  {applications.map(a => {
                    const prog = programmes.find(p => p.id === a.programmeId || p.id === a.programme || p.name === a.programme);
                    return (
                      <tr key={a.id}>
                        <td><div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{a.name}</div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{a.email}</div></td>
                        <td>{prog?.name || a.programme}</td>
                        <td><span className={`badge badge-${appStatus(a.status).badge}`}>{appStatus(a.status).label}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="flex items-center justify-between" style={{ marginBottom: 16 }}>
              <h3>Student Risk Summary</h3>
              <span className="badge badge-danger">{highRisk} high priority</span>
            </div>
            {riskCases.map(rc => {
              const student = users.find(u => u.id === rc.studentId);
              return (
                <div key={rc.id} style={{
                  display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 0',
                  borderBottom: '1px solid var(--surface-mid)'
                }}>
                  <div className="avatar" style={{ background: rc.priority === 'high' ? 'var(--danger-bg)' : 'var(--warning-bg)', color: rc.priority === 'high' ? 'var(--danger)' : 'var(--warning)', fontSize: 12 }}>
                    {student?.avatar}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{student?.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{student?.studentId} · {rc.triggers[0]}</div>
                  </div>
                  <span className={`badge badge-${rc.priority === 'high' ? 'danger' : 'warning'}`}>{rc.priority}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
