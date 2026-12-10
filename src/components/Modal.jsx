import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

/** Accessible modal: labelled dialog, Escape closes, focus moves in and is restored on close. */
export function Modal({ title, onClose, children, width = 540, footer }) {
  const titleId = useId();
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const first = ref.current?.querySelector('input, select, textarea, button:not([data-close])');
    (first || ref.current)?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [onClose]);

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}
        style={{ maxWidth: width, maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <h3 className="modal-title" id={titleId}>{title}</h3>
          <button className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label="Close dialog" data-close><X size={16} /></button>
        </div>
        {children}
        {footer && <div className="flex gap-2" style={{ justifyContent: 'flex-end', marginTop: 20 }}>{footer}</div>}
      </div>
    </div>
  );
}

/**
 * Confirmation for consequential actions. If `requireText` is set, the user must enter a
 * reason/message (passed to onConfirm). Shows server errors inline and keeps the dialog open.
 */
export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, requireText, textLabel, textPlaceholder, onConfirm, onClose }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    if (requireText && !text.trim()) { setError(`${textLabel || 'A reason'} is required.`); return; }
    setBusy(true);
    setError('');
    try {
      await onConfirm(text.trim());
      onClose();
    } catch (e) {
      setError(e.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={run} disabled={busy} aria-busy={busy}>
          {busy ? 'Working…' : confirmLabel}
        </button>
      </>}>
      {message && <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: requireText ? 14 : 0 }}>{message}</p>}
      {requireText !== undefined && (
        <div className="input-group">
          <label className="input-label" htmlFor="confirm-text">{textLabel || 'Reason'}{requireText ? ' (required)' : ' (optional)'}</label>
          <textarea id="confirm-text" className="input-field" value={text} onChange={e => setText(e.target.value)} placeholder={textPlaceholder} rows={4} maxLength={2000} />
        </div>
      )}
      {error && <div role="alert" className="form-error" style={{ marginTop: 12 }}>{error}</div>}
    </Modal>
  );
}

export function StatusBadge({ config }) {
  return <span className={`badge badge-${config.badge}`}>{config.label}</span>;
}
