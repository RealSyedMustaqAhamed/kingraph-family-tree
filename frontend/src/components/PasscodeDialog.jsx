import React, { useEffect, useId, useRef, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function PasscodeDialog({ open, onUnlock, onUseBrowserPrivate }) {
  const { lang } = useLanguage();
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const titleId = useId();
  const inputId = useId();

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      setCode('');
      setError('');
      setBusy(false);
      if (!dlg.open) dlg.showModal();
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!code.trim()) {
      setError(lang === 'ur' ? 'براہ کرم پرائیویٹ پاس کوڈ درج کریں۔' : 'Please enter the private access passcode.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onUnlock(code.trim());
    } catch (ex) {
      setError(ex.message || (lang === 'ur' ? 'غلط پاس کوڈ۔' : 'Invalid passcode.'));
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="app-dialog" aria-labelledby={titleId}>
      <div className="dialog-header">
        <div className="dialog-title-wrap">
          <Lock size={19} aria-hidden="true" />
          <h1 id={titleId}>
            {lang === 'ur' ? 'پرائیویٹ شجرہ لاک' : 'Private Tree Locked'}
          </h1>
        </div>
      </div>

      <p className="dialog-subtitle">
        <span>
          {lang === 'ur'
            ? 'یہ سرور پرائیویٹ پاس کوڈ سے محفوظ ہے۔ رسائی کے لیے پاس کوڈ درج کریں یا مکمل آف لائن براؤزر موڈ استعمال کریں۔'
            : 'This hosted backend is protected by a private passcode. Enter the passcode to unlock, or switch to Browser-Private Mode (zero server storage).'}
        </span>
      </p>

      <form onSubmit={handleSubmit} className="dialog-form">
        <div className="form-group">
          <label htmlFor={inputId}>
            {lang === 'ur' ? 'پاس کوڈ' : 'Access Passcode'}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="password"
            autoComplete="current-password"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="••••••••"
          />
        </div>

        {error && (
          <div className="server-error" role="alert">
            <span aria-hidden="true">⚠</span> {error}
          </div>
        )}

        <div className="dialog-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={onUseBrowserPrivate}
          >
            <ShieldCheck size={15} aria-hidden="true" />{' '}
            {lang === 'ur' ? 'براؤزر پرائیویٹ موڈ' : 'Use Browser-Private Mode'}
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? (lang === 'ur' ? 'تصدیق ہو رہی ہے…' : 'Verifying…') : (lang === 'ur' ? 'ان لاک کریں' : 'Unlock')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
