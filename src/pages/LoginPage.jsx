import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth, ROLE_HOME } from '../contexts/AuthContext';
import { Eye, EyeOff, Shield, GraduationCap, Users, BookOpen } from 'lucide-react';

// Demo sign-in is only offered when the server enables it (ENABLE_DEMO_ACCOUNTS, never in production).
// No demo passwords exist in the frontend.
const ROLE_STYLE = {
  admin: { label: 'Administrator', icon: Shield, color: '#224b3b' },
  lecturer: { label: 'Lecturer', icon: BookOpen, color: '#4a7157' },
  student: { label: 'Student', icon: GraduationCap, color: '#3d8b5e' },
  success_officer: { label: 'Success Officer', icon: Users, color: '#2e6b5e' },
};

export default function LoginPage() {
  const { login, demoLogin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState([]);

  useEffect(() => {
    fetch('/api/demo/accounts').then(r => (r.ok ? r.json() : [])).then(setDemoAccounts).catch(() => setDemoAccounts([]));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const result = await login(email, password);
    setLoading(false);
    if (result.success) navigate(ROLE_HOME[result.role] || '/');
    else setError(result.error);
  };

  const quickLogin = async (acc) => {
    setError('');
    const result = await demoLogin(acc.id);
    if (result.success) navigate(ROLE_HOME[result.role] || '/');
    else setError(result.error);
  };

  return (
    <div className="login-page">
      <div className="login-left">
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ fontFamily: 'Sora', fontSize: 36, fontWeight: 800, color: 'white', lineHeight: 1.1, marginBottom: 16 }}>
            UniSphere
          </div>
          <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.5)', letterSpacing: '0.1em', marginBottom: 48 }}>
            ONE PLATFORM · EVERY STEP
          </div>
          <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 18, lineHeight: 1.7, maxWidth: 420, marginBottom: 48 }}>
            The complete university management ecosystem — connecting students, lecturers and administrators in one intelligent platform.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              'Student journey from discovery to graduation',
              'Early warning system for at-risk students',
              'Real-time communication between all parties',
              'Comprehensive academic & financial management',
            ].map((feat, i) => (
              <div key={i} className="flex items-center gap-3">
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--gold)', flexShrink: 0 }} />
                <span style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14 }}>{feat}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="login-right">
        <div className="login-form-wrap">
          <h2 className="login-title">Welcome back</h2>
          <p className="login-subtitle">Sign in to your UniSphere account</p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="input-group">
              <label className="input-label" htmlFor="login-email">Email address</label>
              <input id="login-email" className="input-field" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com" required />
            </div>
            <div className="input-group">
              <div className="flex items-center justify-between">
                <label className="input-label" htmlFor="login-password">Password</label>
                <Link to="/forgot-password" style={{ fontSize: 12, color: 'var(--navy)' }}>Forgot password?</Link>
              </div>
              <div className="relative">
                <input id="login-password" className="input-field" type={showPw ? 'text' : 'password'} autoComplete="current-password"
                  value={password} onChange={e => setPassword(e.target.value)}
                  placeholder="Enter your password" required style={{ paddingRight: 42 }} />
                <button type="button" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}
                  style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', color: 'var(--text-muted)' }}>
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button type="submit" className="btn btn-primary btn-lg w-full" disabled={loading}
              style={{ justifyContent: 'center', marginTop: 4 }}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
            Want to study with us?{' '}
            <Link to="/register" style={{ color: 'var(--navy)', fontWeight: 600, textDecoration: 'underline' }}>
              Start an application
            </Link>
            <div style={{ marginTop: 6 }}>Applicants: sign in here to upload documents and track your application.</div>
          </div>

          {demoAccounts.length > 0 && (
            <div style={{ marginTop: 32 }}>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12, textAlign: 'center' }}>
                Demo mode is enabled on this server — sample accounts:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {demoAccounts.map(acc => {
                  const style = ROLE_STYLE[acc.role] || ROLE_STYLE.student;
                  const Icon = style.icon;
                  return (
                    <button key={acc.id} type="button" onClick={() => quickLogin(acc)}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 'var(--radius-md)',
                        border: '1.5px solid var(--surface-dark)', background: 'white', cursor: 'pointer', fontSize: 13, fontWeight: 500, textAlign: 'left' }}>
                      <div style={{ width: 28, height: 28, borderRadius: 6, background: style.color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Icon size={14} color={style.color} aria-hidden />
                      </div>
                      <span>{acc.name}<span className="form-hint" style={{ display: 'block' }}>{style.label}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
