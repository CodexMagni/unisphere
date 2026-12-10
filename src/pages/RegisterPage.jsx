import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, GraduationCap, Search, Clock, CalendarDays, Wallet, Award, ShieldCheck } from 'lucide-react';
import { useAuth, ROLE_HOME } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { api, formatDate } from '../lib/api';

const STEPS = ['Programme', 'Your details', 'Create account'];
const STUDY_MODES = ['Full-time', 'Part-time', 'Distance'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function Field({ id, label, error, hint, children }) {
  return (
    <div className="input-group">
      <label className="input-label" htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <span className="form-hint" id={`${id}-hint`}>{hint}</span>}
      {error && <span className="form-hint" id={`${id}-error`} role="alert" style={{ color: 'var(--danger)' }}>{error}</span>}
    </div>
  );
}

export default function RegisterPage() {
  const { user, startSession } = useAuth();
  const { programmes, loading, loadError } = useData();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [step, setStep] = useState(0);
  const [search, setSearch] = useState('');
  const [faculty, setFaculty] = useState('All');
  const [form, setForm] = useState({
    programmeId: params.get('programme') || '',
    name: '', email: '', phone: '', idNumber: '', dateOfBirth: '', address: '',
    studyMode: 'Full-time', year: '1', password: '', confirmPassword: '',
    privacyConsent: false, marketingOptIn: false,
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [contact, setContact] = useState(null);

  useEffect(() => { api('/api/public/config').then(setContact).catch(() => {}); }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); }, [step]);

  const faculties = useMemo(() => ['All', ...new Set(programmes.map(p => p.faculty))], [programmes]);
  const visible = programmes.filter(p =>
    (faculty === 'All' || p.faculty === faculty) &&
    (!search || `${p.name} ${p.code || ''} ${p.faculty}`.toLowerCase().includes(search.toLowerCase())));
  const selected = programmes.find(p => p.id === form.programmeId);

  // Signed-in applicants continue in their portal; other roles go home.
  if (user) return <Navigate to={ROLE_HOME[user.role] || '/'} replace />;

  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm(f => ({ ...f, [k]: v }));
    setErrors(er => ({ ...er, [k]: undefined }));
  };
  const invalid = (k) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': `${k}-error` } : {});

  const validateDetails = () => {
    const e = {};
    if (form.name.trim().length < 2) e.name = 'Enter your full legal name.';
    if (!EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid email address — we will send updates here.';
    if (!/^\+?[\d\s-]{7,20}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number (digits, spaces, + or -).';
    if (!/^[A-Za-z0-9]{4,30}$/.test(form.idNumber.trim())) e.idNumber = 'Enter your ID or passport number (letters and digits only).';
    if (!form.dateOfBirth) e.dateOfBirth = 'Enter your date of birth.';
    else {
      const age = (Date.now() - Date.parse(form.dateOfBirth)) / (365.25 * 86400000);
      if (age < 15 || age > 100) e.dateOfBirth = 'Please check your date of birth.';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const validateAccount = () => {
    const e = {};
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      e.password = 'Use at least 8 characters including a letter and a number.';
    }
    if (form.password !== form.confirmPassword) e.confirmPassword = 'Passwords do not match.';
    if (!form.privacyConsent) e.privacyConsent = 'You need to accept the privacy notice to apply.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => {
    if (step === 0 && !selected) { setErrors({ programmeId: 'Choose a programme to continue.' }); return; }
    if (step === 1 && !validateDetails()) return;
    setStep(s => s + 1);
  };

  const createAccount = async (e) => {
    e.preventDefault();
    if (busy || !validateAccount()) return;
    setBusy(true);
    setSubmitError('');
    try {
      const data = await api('/api/applicants', {
        method: 'POST',
        body: {
          programmeId: form.programmeId, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(),
          idNumber: form.idNumber.trim(), dateOfBirth: form.dateOfBirth, address: form.address.trim(),
          studyMode: form.studyMode, year: Number(form.year), password: form.password,
          privacyConsent: form.privacyConsent, marketingOptIn: form.marketingOptIn,
        },
      });
      startSession(data);
      navigate('/applicant?welcome=1', { replace: true });
    } catch (err) {
      setSubmitError(err.message);
      if (err.status === 409) setErrors({ email: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface)' }}>
      <header style={{ background: 'var(--navy)', color: 'white', padding: '18px 24px' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <Link to="/" style={{ color: 'white', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, textDecoration: 'none' }}>
            <GraduationCap size={22} color="var(--gold)" /> UniSphere Admissions
          </Link>
          <span style={{ fontSize: 13 }}>Already applied? <Link to="/login" style={{ color: 'var(--gold)', fontWeight: 600 }}>Sign in to track it</Link></span>
        </div>
      </header>

      <main style={{ maxWidth: 1000, margin: '0 auto', padding: '28px 20px 60px' }}>
        <h1 style={{ fontSize: 28, color: 'var(--navy)', marginBottom: 6 }}>Apply to UniSphere</h1>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>
          Three short steps to create your applicant account. You will upload your documents and submit from your applicant portal, where you can also track every step of your application.
        </p>

        <ol aria-label="Application steps" style={{ display: 'flex', gap: 8, listStyle: 'none', padding: 0, marginBottom: 24, flexWrap: 'wrap' }}>
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? 'step' : undefined}
              style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 600,
                background: i === step ? 'var(--navy)' : i < step ? 'var(--success-bg)' : 'var(--white)',
                color: i === step ? 'white' : i < step ? '#1e5c3a' : 'var(--text-muted)', border: '1px solid var(--surface-dark)' }}>
              {i < step ? <CheckCircle2 size={14} style={{ verticalAlign: -2, marginRight: 6 }} /> : `${i + 1}. `}{label}
            </li>
          ))}
          <li style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 'var(--radius-md)', fontSize: 13, color: 'var(--text-muted)', border: '1px dashed var(--surface-dark)' }}>
            Then: upload documents &amp; submit
          </li>
        </ol>

        {step === 0 && (
          <section className="card" aria-labelledby="prog-heading">
            <h2 id="prog-heading" style={{ fontSize: 20, marginBottom: 14 }}>Choose a programme</h2>
            <div className="flex gap-3" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
              <div className="input-group" style={{ flex: 2, minWidth: 220 }}>
                <label className="input-label" htmlFor="prog-search">Search programmes</label>
                <div style={{ position: 'relative' }}>
                  <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--text-muted)' }} aria-hidden />
                  <input id="prog-search" className="input-field" style={{ paddingLeft: 34 }} value={search} onChange={e => setSearch(e.target.value)} placeholder="e.g. Computer Science" />
                </div>
              </div>
              <div className="input-group" style={{ flex: 1, minWidth: 180 }}>
                <label className="input-label" htmlFor="prog-faculty">Faculty</label>
                <select id="prog-faculty" className="input-field" value={faculty} onChange={e => setFaculty(e.target.value)}>
                  {faculties.map(f => <option key={f}>{f}</option>)}
                </select>
              </div>
            </div>

            {loading && !programmes.length && <p className="form-hint">Loading programmes…</p>}
            {loadError && !programmes.length && <div className="form-error" role="alert">{loadError.message}</div>}
            {!loading && programmes.length > 0 && visible.length === 0 && <p className="form-hint">No programmes match your search.</p>}

            <div role="radiogroup" aria-label="Programmes" style={{ display: 'grid', gap: 12 }}>
              {visible.map(p => {
                const active = form.programmeId === p.id;
                const closed = p.isOpen === false;
                return (
                  <button key={p.id} type="button" role="radio" aria-checked={active} disabled={closed}
                    onClick={() => { setForm(f => ({ ...f, programmeId: p.id })); setErrors({}); }}
                    style={{ textAlign: 'left', padding: 16, borderRadius: 'var(--radius-lg)', cursor: closed ? 'not-allowed' : 'pointer', opacity: closed ? 0.6 : 1,
                      border: `2px solid ${active ? 'var(--navy)' : 'var(--surface-dark)'}`, background: active ? 'var(--gold-pale)' : 'var(--white)', font: 'inherit' }}>
                    <div className="flex items-center justify-between gap-2" style={{ flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--navy)', fontSize: 16 }}>{p.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.code ? `${p.code} · ` : ''}{p.faculty}</div>
                      </div>
                      {closed ? <span className="badge badge-neutral">Applications closed</span> : active && <span className="badge badge-success">Selected</span>}
                    </div>
                    <div className="flex gap-4" style={{ flexWrap: 'wrap', marginTop: 10, fontSize: 13, color: 'var(--text-secondary)' }}>
                      <span><Clock size={13} aria-hidden /> {p.years} years · NQF {p.nqf} · {p.credits} credits</span>
                      <span><Wallet size={13} aria-hidden /> R{Number(p.fee).toLocaleString('en-ZA')} per year</span>
                      {p.intakeDate && <span><CalendarDays size={13} aria-hidden /> Intake {formatDate(p.intakeDate)}</span>}
                      {p.applicationDeadline && <span><CalendarDays size={13} aria-hidden /> Apply by {formatDate(p.applicationDeadline)}</span>}
                    </div>
                    {active && p.requirements && Object.keys(p.requirements).length > 0 && (
                      <div style={{ marginTop: 10, fontSize: 13 }}>
                        <strong><Award size={13} aria-hidden /> Entry requirements:</strong>{' '}
                        {Object.entries(p.requirements).map(([k, v]) => `${k.toUpperCase()}: ${v}`).join(' · ')}
                      </div>
                    )}
                    {active && p.description && <p style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>{p.description}</p>}
                  </button>
                );
              })}
            </div>
            {errors.programmeId && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{errors.programmeId}</div>}
          </section>
        )}

        {step === 1 && (
          <section className="card" aria-labelledby="details-heading">
            <h2 id="details-heading" style={{ fontSize: 20, marginBottom: 4 }}>Your details</h2>
            <p className="form-hint" style={{ marginBottom: 16 }}>Applying for <strong>{selected?.name}</strong>. Use the details on your ID document.</p>
            <div className="page-grid-2" style={{ gap: 16 }}>
              <Field id="name" label="Full legal name" error={errors.name}>
                <input id="name" className="input-field" autoComplete="name" value={form.name} onChange={set('name')} {...invalid('name')} />
              </Field>
              <Field id="email" label="Personal email" error={errors.email} hint="We send your application updates here.">
                <input id="email" type="email" className="input-field" autoComplete="email" value={form.email} onChange={set('email')} {...invalid('email')} />
              </Field>
              <Field id="phone" label="Mobile number" error={errors.phone}>
                <input id="phone" type="tel" className="input-field" autoComplete="tel" value={form.phone} onChange={set('phone')} placeholder="+27 82 123 4567" {...invalid('phone')} />
              </Field>
              <Field id="idNumber" label="ID or passport number" error={errors.idNumber}>
                <input id="idNumber" className="input-field" value={form.idNumber} onChange={set('idNumber')} {...invalid('idNumber')} />
              </Field>
              <Field id="dateOfBirth" label="Date of birth" error={errors.dateOfBirth}>
                <input id="dateOfBirth" type="date" className="input-field" autoComplete="bday" value={form.dateOfBirth} onChange={set('dateOfBirth')} {...invalid('dateOfBirth')} />
              </Field>
              <Field id="studyMode" label="Study mode">
                <select id="studyMode" className="input-field" value={form.studyMode} onChange={set('studyMode')}>
                  {STUDY_MODES.map(m => <option key={m}>{m}</option>)}
                </select>
              </Field>
              <Field id="year" label="Year of study you are applying for">
                <select id="year" className="input-field" value={form.year} onChange={set('year')}>
                  {Array.from({ length: selected?.years || 4 }, (_, i) => <option key={i + 1} value={i + 1}>Year {i + 1}</option>)}
                </select>
              </Field>
              <Field id="address" label="Residential address (optional)">
                <textarea id="address" className="input-field" rows={2} autoComplete="street-address" value={form.address} onChange={set('address')} style={{ minHeight: 60 }} />
              </Field>
            </div>
          </section>
        )}

        {step === 2 && (
          <form className="card" onSubmit={createAccount} aria-labelledby="account-heading" noValidate>
            <h2 id="account-heading" style={{ fontSize: 20, marginBottom: 4 }}>Create your applicant account</h2>
            <p className="form-hint" style={{ marginBottom: 16 }}>You will sign in with <strong>{form.email}</strong> to upload documents and track your application. Keep this password — after registration it becomes your student login.</p>
            <div className="page-grid-2" style={{ gap: 16 }}>
              <Field id="password" label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
                <input id="password" type="password" className="input-field" autoComplete="new-password" value={form.password} onChange={set('password')} {...invalid('password')} />
              </Field>
              <Field id="confirmPassword" label="Confirm password" error={errors.confirmPassword}>
                <input id="confirmPassword" type="password" className="input-field" autoComplete="new-password" value={form.confirmPassword} onChange={set('confirmPassword')} {...invalid('confirmPassword')} />
              </Field>
            </div>

            <div className="portal-info-banner portal-info-banner-blue" style={{ marginTop: 20, padding: 14, borderRadius: 'var(--radius-md)', fontSize: 13, lineHeight: 1.6 }}>
              <ShieldCheck size={15} aria-hidden style={{ verticalAlign: -3, marginRight: 6 }} />
              <strong>Privacy notice.</strong> We use your details and documents only to assess your application and, if you are admitted, to keep your student record.
              Documents are stored privately and are visible only to you and authorised admissions staff. Rejected application documents are deleted after the retention period set by the university.
            </div>
            <label style={{ display: 'flex', gap: 10, marginTop: 14, fontSize: 14, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={form.privacyConsent} onChange={set('privacyConsent')} {...invalid('privacyConsent')} style={{ marginTop: 3 }} />
              <span>I have read the privacy notice and agree that UniSphere may process my information for my application.</span>
            </label>
            {errors.privacyConsent && <div className="form-hint" id="privacyConsent-error" role="alert" style={{ color: 'var(--danger)' }}>{errors.privacyConsent}</div>}
            <label style={{ display: 'flex', gap: 10, marginTop: 10, fontSize: 14, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={form.marketingOptIn} onChange={set('marketingOptIn')} style={{ marginTop: 3 }} />
              <span>Optional: send me the UniSphere newsletter (open days, events). You can unsubscribe at any time. This does not affect your application.</span>
            </label>

            {submitError && <div className="form-error" role="alert" style={{ marginTop: 16 }}>{submitError}</div>}
            <div className="flex gap-2" style={{ justifyContent: 'space-between', marginTop: 24, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setStep(1)} disabled={busy}><ArrowLeft size={15} /> Back</button>
              <button type="submit" className="btn btn-primary btn-lg" disabled={busy} aria-busy={busy}>
                {busy ? 'Creating your account…' : <>Create account &amp; continue <ArrowRight size={15} /></>}
              </button>
            </div>
          </form>
        )}

        {step < 2 && (
          <div className="flex gap-2" style={{ justifyContent: 'space-between', marginTop: 20, flexWrap: 'wrap' }}>
            {step > 0 ? <button className="btn btn-ghost" onClick={() => setStep(s => s - 1)}><ArrowLeft size={15} /> Back</button> : <Link className="btn btn-ghost" to="/"><ArrowLeft size={15} /> Home</Link>}
            <button className="btn btn-primary btn-lg" onClick={next}>Continue <ArrowRight size={15} /></button>
          </div>
        )}

        {contact && (contact.admissionsEmail || contact.admissionsPhone) && (
          <p className="form-hint" style={{ marginTop: 28, textAlign: 'center' }}>
            Questions? Contact Admissions{contact.admissionsEmail && <> at <a href={`mailto:${contact.admissionsEmail}`}>{contact.admissionsEmail}</a></>}
            {contact.admissionsPhone && <> · {contact.admissionsPhone}</>}{contact.admissionsHours && <> · {contact.admissionsHours}</>}
          </p>
        )}
      </main>
    </div>
  );
}
