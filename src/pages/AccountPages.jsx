import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GraduationCap, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

function Shell({ title, children }) {
  return (
    <div className="auth-shell">
      <main className="auth-card">
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--navy)', fontWeight: 700, marginBottom: 20, textDecoration: 'none' }}>
          <GraduationCap size={22} aria-hidden /> UniSphere
        </Link>
        <h1 style={{ fontSize: 22, color: 'var(--navy)', marginBottom: 12 }}>{title}</h1>
        {children}
      </main>
    </div>
  );
}

/** Read a one-time token from the URL, then remove it from the address bar/history. */
function useOneTimeToken() {
  const [params] = useSearchParams();
  const ref = useRef({ token: params.get('token'), activate: params.get('activate') === '1' });
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  }, []);
  return ref.current;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState({ busy: false, done: false, error: '' });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, done: false, error: '' });
    try {
      await api('/api/auth/forgot-password', { method: 'POST', body: { email } });
      setState({ busy: false, done: true, error: '' });
    } catch (err) {
      setState({ busy: false, done: false, error: err.message });
    }
  };
  return (
    <Shell title="Reset your password">
      {state.done ? (
        <div className="form-success" role="status">If an account exists for <strong>{email}</strong>, we have sent a reset link. It expires in 1 hour. Check your spam folder if it doesn't arrive.</div>
      ) : (
        <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
          <p className="form-hint">Enter the email you use to sign in. We'll email you a link to choose a new password.</p>
          <div className="input-group">
            <label className="input-label" htmlFor="fp-email">Email</label>
            <input id="fp-email" type="email" required autoComplete="email" className="input-field" value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          {state.error && <div className="form-error" role="alert">{state.error}</div>}
          <button className="btn btn-primary" disabled={state.busy}>{state.busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
      <p className="form-hint" style={{ marginTop: 16 }}><Link to="/login">Back to sign in</Link></p>
    </Shell>
  );
}

export function ResetPasswordPage() {
  const { token, activate } = useOneTimeToken();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [state, setState] = useState({ busy: false, done: false, error: '' });
  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return setState({ error: 'Use at least 8 characters including a letter and a number.' });
    if (pw !== pw2) return setState({ error: 'Passwords do not match.' });
    setState({ busy: true, done: false, error: '' });
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: { token, password: pw } });
      setState({ busy: false, done: true, error: '' });
    } catch (err) {
      setState({ busy: false, done: false, error: err.message });
    }
  };
  if (!token) {
    return <Shell title="Link not valid"><div className="form-error" role="alert">This link is incomplete. Please use the link from your email, or <Link to="/forgot-password">request a new one</Link>.</div></Shell>;
  }
  return (
    <Shell title={activate ? 'Activate your account' : 'Choose a new password'}>
      {state.done ? (
        <div className="form-success" role="status"><CheckCircle2 size={14} aria-hidden /> Your password has been set. <Link to="/login">Sign in now</Link>.</div>
      ) : (
        <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
          <div className="input-group">
            <label className="input-label" htmlFor="rp-pw">New password</label>
            <input id="rp-pw" type="password" autoComplete="new-password" className="input-field" value={pw} onChange={e => setPw(e.target.value)} aria-describedby="rp-hint" />
            <span className="form-hint" id="rp-hint">At least 8 characters, with a letter and a number.</span>
          </div>
          <div className="input-group">
            <label className="input-label" htmlFor="rp-pw2">Confirm password</label>
            <input id="rp-pw2" type="password" autoComplete="new-password" className="input-field" value={pw2} onChange={e => setPw2(e.target.value)} />
          </div>
          {state.error && <div className="form-error" role="alert">{state.error}</div>}
          <button className="btn btn-primary" disabled={state.busy}>{state.busy ? 'Saving…' : activate ? 'Activate account' : 'Save password'}</button>
        </form>
      )}
    </Shell>
  );
}

export function VerifyEmailPage() {
  const { token } = useOneTimeToken();
  const { refreshUser } = useAuth();
  const [state, setState] = useState(token ? 'working' : 'error');
  const [error, setError] = useState(token ? '' : 'This verification link is incomplete.');
  const ran = useRef(false);
  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    api('/api/auth/verify-email', { method: 'POST', body: { token } })
      .then(() => { setState('done'); refreshUser(); })
      .catch(e => { setState('error'); setError(e.message); });
  }, [token, refreshUser]);
  return (
    <Shell title="Email verification">
      {state === 'working' && <p role="status">Confirming your email…</p>}
      {state === 'done' && <div className="form-success" role="status"><CheckCircle2 size={14} aria-hidden /> Your email address is confirmed. <Link to="/">Continue</Link></div>}
      {state === 'error' && <div className="form-error" role="alert">{error}</div>}
    </Shell>
  );
}
