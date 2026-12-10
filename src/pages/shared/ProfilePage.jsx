import { useRef, useState } from 'react';
import { Camera, Trash2, Save } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import { ConfirmDialog } from '../../components/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { api, uploadFile, useFileUrl } from '../../lib/api';

const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { addToast } = useData();
  const photoUrl = useFileUrl(user?.photoFileId);
  const inputRef = useRef(null);
  const [form, setForm] = useState({ phone: user?.phone || '', address: user?.address || '', marketingOptIn: !!user?.marketingOptIn });
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState({ progress: null, error: '' });
  const [confirm, setConfirm] = useState(null);

  if (!user) return null;

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await api('/api/me', { method: 'PATCH', body: form });
      await refreshUser();
      addToast({ type: 'success', title: 'Profile saved',
        body: r.newsletter && !r.newsletter.synced && form.marketingOptIn !== !!user.marketingOptIn
          ? 'Your preference is saved. The newsletter list will be updated when the mailing service is available.'
          : 'Your details have been updated.' });
    } catch (err) {
      addToast({ type: 'danger', title: 'Not saved', body: err.message });
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (file) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setPhoto({ progress: null, error: 'Please choose a JPG, PNG or WEBP image.' });
    if (file.size > 2 * 1024 * 1024) return setPhoto({ progress: null, error: 'Photos must be 2 MB or smaller.' });
    setPhoto({ progress: 0, error: '' });
    try {
      await uploadFile('/api/me/photo', { file, onProgress: p => setPhoto({ progress: p, error: '' }) });
      await refreshUser();
      setPhoto({ progress: null, error: '' });
      addToast({ type: 'success', title: 'Photo updated', body: 'Your profile photo has been saved.' });
    } catch (err) {
      setPhoto({ progress: null, error: err.message });
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <PageHeader title="My profile" subtitle="Your photo, contact details and email preferences" />
      <div className="page-body">
        <div className="page-grid-2" style={{ gap: 20, alignItems: 'start' }}>
          <section className="card" aria-labelledby="photo-h">
            <h2 id="photo-h" style={{ fontSize: 18, marginBottom: 16 }}>Profile photo</h2>
            <div className="flex items-center gap-4" style={{ flexWrap: 'wrap' }}>
              <div style={{ width: 96, height: 96, borderRadius: '50%', overflow: 'hidden', background: 'var(--navy)', color: 'var(--gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 700 }}>
                {photoUrl ? <img src={photoUrl} alt="Your profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : user.avatar}
              </div>
              <div style={{ display: 'grid', gap: 8 }}>
                <input id="photo-input" ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => uploadPhoto(e.target.files?.[0])} />
                <label htmlFor="photo-input" className="btn btn-primary btn-sm" role="button" tabIndex={0} style={{ cursor: 'pointer' }}
                  onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), inputRef.current?.click())}>
                  <Camera size={13} /> {user.photoFileId ? 'Change photo' : 'Upload photo'}
                </label>
                {user.photoFileId && (
                  <button className="btn btn-ghost btn-sm" onClick={() => setConfirm({ title: 'Remove your photo?', confirmLabel: 'Remove', danger: true,
                    onConfirm: async () => { await api('/api/me/photo', { method: 'DELETE' }); await refreshUser(); } })}>
                    <Trash2 size={13} /> Remove
                  </button>
                )}
                <span className="form-hint">JPG, PNG or WEBP, up to 2 MB. Visible to university staff only.</span>
              </div>
            </div>
            {photo.progress !== null && <div role="status" style={{ marginTop: 12, fontSize: 12 }}>Uploading… {photo.progress}%<div className="upload-progress"><span style={{ width: `${photo.progress}%` }} /></div></div>}
            {photo.error && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{photo.error}</div>}

            <dl style={{ marginTop: 20, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 14px', fontSize: 14 }}>
              <dt className="form-hint">Name</dt><dd>{user.name}</dd>
              <dt className="form-hint">Sign-in email</dt><dd>{user.email}</dd>
              {user.studentId && <><dt className="form-hint">Student number</dt><dd>{user.studentId}</dd></>}
              <dt className="form-hint">Email verified</dt><dd>{user.emailVerified === false ? 'Not yet' : 'Yes'}</dd>
            </dl>
          </section>

          <form className="card" onSubmit={save} aria-labelledby="contact-h" style={{ display: 'grid', gap: 14 }}>
            <h2 id="contact-h" style={{ fontSize: 18 }}>Contact details</h2>
            <div className="input-group">
              <label className="input-label" htmlFor="pf-phone">Mobile number</label>
              <input id="pf-phone" type="tel" className="input-field" autoComplete="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
            </div>
            <div className="input-group">
              <label className="input-label" htmlFor="pf-address">Address</label>
              <textarea id="pf-address" className="input-field" rows={3} value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
            </div>
            <fieldset style={{ border: '1px solid var(--surface-dark)', borderRadius: 'var(--radius-md)', padding: 14 }}>
              <legend className="input-label" style={{ padding: '0 6px' }}>Email preferences</legend>
              <label style={{ display: 'flex', gap: 10, fontSize: 14, alignItems: 'flex-start' }}>
                <input type="checkbox" checked={form.marketingOptIn} onChange={e => setForm(f => ({ ...f, marketingOptIn: e.target.checked }))} style={{ marginTop: 3 }} />
                <span>Send me the UniSphere newsletter (events and news).</span>
              </label>
              <p className="form-hint" style={{ marginTop: 8 }}>Messages about your application, account and studies are always sent and are separate from the newsletter.</p>
            </fieldset>
            <button className="btn btn-primary" disabled={saving} style={{ justifySelf: 'start' }}><Save size={14} /> {saving ? 'Saving…' : 'Save changes'}</button>
          </form>
        </div>
      </div>
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
