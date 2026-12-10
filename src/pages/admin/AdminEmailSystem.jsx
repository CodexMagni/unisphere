import { useEffect, useState } from 'react';
import PageHeader from '../../components/PageHeader';
import { useData } from '../../contexts/DataContext';
import { api, formatDateTime } from '../../lib/api';
import { Mail, RefreshCw, CheckCircle, Clock, XCircle, Lock, Settings } from 'lucide-react';

const STATUS_CONFIG = {
  sent: { label: 'Accepted by provider', icon: CheckCircle, color: 'var(--success)', badge: 'success' },
  delivered: { label: 'Delivered (legacy)', icon: CheckCircle, color: 'var(--success)', badge: 'success' },
  queued: { label: 'Queued', icon: Clock, color: 'var(--info)', badge: 'info' },
  sending: { label: 'Sending', icon: RefreshCw, color: 'var(--warning)', badge: 'warning' },
  failed: { label: 'Failed', icon: XCircle, color: 'var(--danger)', badge: 'danger' },
};

const TEMPLATES = [
  ['verify_email', 'Email verification', 'Sent when an applicant creates an account. Contains a one-time link (never stored).'],
  ['application_received', 'Application received', 'Sent once when an application is first submitted.'],
  ['info_requested', 'More information required', 'Sent when staff request information or documents.'],
  ['document_replacement', 'Document needs replacement', 'Sent when staff mark a document as needing replacement.'],
  ['application_message', 'New message from Admissions', 'Sent when staff post a message visible to the applicant.'],
  ['application_approved', 'Application approved', 'Asks the applicant for registration/payment proof.'],
  ['application_rejected', 'Application outcome', 'Includes the reason entered by staff.'],
  ['registration_confirmed', 'Registration confirmed', 'Student number and next steps. Never includes a password.'],
  ['password_reset', 'Password reset', 'One-time link, expires in 1 hour (never stored).'],
  ['account_activation', 'Staff account activation', 'One-time link to set a password (never stored).'],
  ['at_risk_alert', 'Academic support advisory', 'Sent by the early warning system when a risk case is created or changes.'],
];

export default function AdminEmailSystem() {
  const { emailQueue, retryEmail, reload } = useData();
  const [tab, setTab] = useState('queue');
  const [filter, setFilter] = useState('all');
  const [config, setConfig] = useState(null);
  const [retrying, setRetrying] = useState(null);

  useEffect(() => { api('/api/email-config').then(setConfig).catch(() => setConfig(null)); }, []);

  const count = (s) => emailQueue.filter(e => (s === 'sent' ? ['sent', 'delivered'].includes(e.status) : e.status === s)).length;
  const rows = emailQueue.filter(e => filter === 'all' || (filter === 'sent' ? ['sent', 'delivered'].includes(e.status) : e.status === filter));

  const retry = async (id) => {
    setRetrying(id);
    await retryEmail(id);
    setRetrying(null);
  };

  return (
    <div>
      <PageHeader title="Email System" subtitle="Transactional email delivery, failures and sender settings"
        actions={<button className="btn btn-ghost btn-sm" onClick={reload}><RefreshCw size={14} /> Refresh</button>} />
      <div className="page-body">
        <div className="stats-grid" style={{ marginBottom: 24, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          {[
            { key: 'sent', label: 'Accepted by provider', color: 'success', bg: 'var(--success-bg)', iconColor: 'var(--success)' },
            { key: 'sending', label: 'In progress', color: 'info', bg: 'var(--info-bg)', iconColor: 'var(--info)' },
            { key: 'failed', label: 'Failed', color: 'danger', bg: 'var(--danger-bg)', iconColor: 'var(--danger)' },
          ].map(s => (
            <button key={s.key} className={`stat-card ${s.color}`} onClick={() => { setTab('queue'); setFilter(s.key); }} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }} aria-label={`Show ${s.label} emails`}>
              <div className="stat-icon" style={{ background: s.bg }}><Mail size={18} color={s.iconColor} aria-hidden /></div>
              <div className="stat-value">{count(s.key)}</div>
              <div className="stat-label">{s.label}</div>
            </button>
          ))}
        </div>

        <div className="card">
          <div className="tabs" role="tablist">
            {[['queue', 'Delivery log'], ['templates', 'Templates'], ['settings', 'Settings']].map(([t, label]) => (
              <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{label}</button>
            ))}
          </div>

          {tab === 'queue' && (
            <>
              <div className="flex gap-2" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
                {['all', 'failed', 'sent', 'sending'].map(f => (
                  <button key={f} className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter(f)} aria-pressed={filter === f}>
                    {f === 'all' ? 'All' : STATUS_CONFIG[f].label}
                  </button>
                ))}
              </div>
              {rows.length === 0 ? <div className="empty-state"><h3>No emails here</h3><p className="form-hint">Nothing matches this filter.</p></div> : (
                <div className="table-wrapper">
                  <table>
                    <thead><tr><th>Recipient</th><th>Subject</th><th>Template</th><th>Status</th><th>Last attempt</th><th>Attempts</th><th>Actions</th></tr></thead>
                    <tbody>
                      {rows.map(e => {
                        const sc = STATUS_CONFIG[e.status] || { label: e.status, badge: 'neutral' };
                        const Icon = sc.icon;
                        return (
                          <tr key={e.id}>
                            <td style={{ fontSize: 13 }}>{e.to}</td>
                            <td style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>{e.subject}</td>
                            <td><span className="badge badge-neutral" style={{ fontSize: 11 }}>{e.template || '—'}</span>{e.sensitive && <Lock size={11} aria-label="Contains a security link" style={{ marginLeft: 4 }} />}</td>
                            <td><div className="flex items-center gap-1">{Icon && <Icon size={12} color={sc.color} aria-hidden />}<span className={`badge badge-${sc.badge}`}>{sc.label}</span></div></td>
                            <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatDateTime(e.lastAttemptAt || e.sentAt)}{e.provider ? <div>via {e.provider}</div> : null}</td>
                            <td style={{ fontSize: 13 }}>{e.retries ?? 0}</td>
                            <td style={{ maxWidth: 280 }}>
                              {e.canRetry && (
                                <button className="btn btn-sm btn-ghost" onClick={() => retry(e.id)} disabled={retrying === e.id}>
                                  <RefreshCw size={12} /> {retrying === e.id ? 'Retrying…' : 'Retry'}
                                </button>
                              )}
                              {e.status === 'failed' && !e.canRetry && (
                                <div className="form-hint">{e.sensitive ? 'Security email — ask the user to request a new link.' : 'Cannot be re-sent (no stored body).'}</div>
                              )}
                              {e.error && <div style={{ fontSize: 11, color: 'var(--danger)', marginTop: 2 }}>{e.error}</div>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === 'templates' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
              {TEMPLATES.map(([id, name, desc]) => (
                <div key={id} style={{ border: '1px solid var(--surface-dark)', borderRadius: 'var(--radius-md)', padding: 16 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}><code>{id}</code></div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{desc}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'settings' && (
            <div style={{ maxWidth: 680, display: 'grid', gap: 16 }}>
              {!config && <p className="form-hint">Loading settings…</p>}
              {config && (
                <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', fontSize: 14 }}>
                  <dt className="form-hint">Provider</dt><dd>{config.driver}</dd>
                  <dt className="form-hint">Sender name</dt><dd>{config.fromName}</dd>
                  <dt className="form-hint">Sender address</dt><dd>{config.fromEmail || <span style={{ color: 'var(--danger)' }}>Not set</span>}</dd>
                  <dt className="form-hint">Reply-to</dt><dd>{config.replyTo || '—'}</dd>
                  <dt className="form-hint">Newsletter list</dt><dd>{config.newsletterListConfigured ? 'Configured (opt-in only)' : 'Not configured'}</dd>
                </dl>
              )}
              <div className="portal-info-banner portal-info-banner-blue" style={{ padding: 14, borderRadius: 'var(--radius-md)', fontSize: 13, lineHeight: 1.6 }}>
                <Settings size={14} aria-hidden style={{ verticalAlign: -2, marginRight: 6 }} />
                These values come from server environment variables (<code>MAIL_FROM_NAME</code>, <code>MAIL_FROM_EMAIL</code>, <code>MAIL_REPLY_TO</code>, <code>BREVO_API_KEY</code>) and are never sent to browsers.
                For a trustworthy school identity, send from an address on a domain the school owns, verify it as a sender in Brevo, and add Brevo's SPF and DKIM DNS records.
                A personal Gmail address should only be used as a reply-to, never presented as an official school address.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
