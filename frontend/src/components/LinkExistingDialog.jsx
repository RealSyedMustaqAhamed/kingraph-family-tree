import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { toUrduText } from '../i18n/urduNames';

export default function LinkExistingDialog({ open, persons, defaultSourceId, onClose, onSubmit }) {
  const { lang, t } = useLanguage();
  const dialogRef = useRef(null);
  const titleId = useId();
  const sourceSelectId = useId();
  const targetSelectId = useId();

  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [type, setType] = useState('PARENT_OF');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const LINK_TYPES = useMemo(
    () => [
      { value: 'PARENT_OF', label: t.isParentOf },
      { value: 'SPOUSE_OF', label: t.isSpouseOf },
      { value: 'SIBLING_OF', label: t.isSiblingOf },
    ],
    [t]
  );

  useEffect(() => {
    if (open) {
      const s = defaultSourceId || persons[0]?.id || '';
      const tId = persons.find((p) => p.id !== s)?.id || '';
      setSourceId(s);
      setTargetId(tId);
      setType('SPOUSE_OF');
      setError('');
      setSubmitting(false);
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [open, defaultSourceId, persons]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const handleClose = () => {
      dlg.returnValue = '';
      onClose();
    };
    dlg.addEventListener('close', handleClose);
    return () => dlg.removeEventListener('close', handleClose);
  }, [onClose]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!sourceId || !targetId || sourceId === targetId) {
      setError(t.linkBothReq);
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({ sourceId, targetId, type });
    } catch (ex) {
      setError(ex.message || 'Could not link members.');
      setSubmitting(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="app-dialog" aria-labelledby={titleId} closedby="any">
      <div className="dialog-header">
        <div className="dialog-title-wrap">
          <Link2 size={20} aria-hidden="true" />
          <h1 id={titleId}>{t.linkTitle}</h1>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close dialog"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <p className="dialog-subtitle">
        <span>{t.linkSub}</span>
      </p>

      <form onSubmit={handleSubmit} className="dialog-form">
        <div className="form-group">
          <label htmlFor={sourceSelectId}>{t.firstPerson}</label>
          <select
            id={sourceSelectId}
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
          >
            {persons.map((p) => (
              <option key={p.id} value={p.id}>
                {toUrduText(p.fullName, lang)}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="form-fieldset">
          <legend>{t.relationshipLabel}</legend>
          <div className="radio-row">
            {LINK_TYPES.map((lt) => (
              <label key={lt.value} className="radio-chip">
                <input
                  type="radio"
                  name="linkType"
                  value={lt.value}
                  checked={type === lt.value}
                  onChange={() => setType(lt.value)}
                />
                <span>{lt.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="form-group">
          <label htmlFor={targetSelectId}>{t.secondPerson}</label>
          <select
            id={targetSelectId}
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
          >
            {persons.map((p) => (
              <option key={p.id} value={p.id}>
                {toUrduText(p.fullName, lang)}
              </option>
            ))}
          </select>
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
            onClick={() => dialogRef.current?.close()}
          >
            {t.cancel}
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? t.linkingBtn : t.createConnection}
          </button>
        </div>
      </form>
    </dialog>
  );
}
