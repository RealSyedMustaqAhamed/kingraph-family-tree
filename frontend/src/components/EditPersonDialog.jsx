import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Pencil, Unlink, X, Link2 } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { toUrduText } from '../i18n/urduNames';

export default function EditPersonDialog({
  open,
  person,
  persons,
  edges,
  onClose,
  onSave,
  onDeleteEdge,
  onOpenConnect,
}) {
  const { lang, t } = useLanguage();
  const dialogRef = useRef(null);
  const nameInputRef = useRef(null);
  const titleId = useId();
  const nameId = useId();
  const nameErrId = useId();
  const birthId = useId();
  const deathId = useId();
  const notesId = useId();

  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('OTHER');
  const [birthYear, setBirthYear] = useState('');
  const [deathYear, setDeathYear] = useState('');
  const [notes, setNotes] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [nameError, setNameError] = useState('');
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const GENDERS = useMemo(
    () => [
      { value: 'FEMALE', label: t.genderFemale },
      { value: 'MALE', label: t.genderMale },
      { value: 'OTHER', label: t.genderOther },
    ],
    [t]
  );

  useEffect(() => {
    if (open && person) {
      setFullName(person.fullName || '');
      setGender(person.gender || 'OTHER');
      setBirthYear(person.birthYear != null ? String(person.birthYear) : '');
      setDeathYear(person.deathYear != null ? String(person.deathYear) : '');
      setNotes(person.notes || '');
      setNameTouched(false);
      setNameError('');
      setServerError('');
      setSubmitting(false);

      const dlg = dialogRef.current;
      if (dlg && !dlg.open) {
        dlg.showModal();
      }
      requestAnimationFrame(() => nameInputRef.current?.focus());
    } else if (!open && dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [open, person]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const handleClose = () => {
      dlg.returnValue = '';
      onClose();
    };
    dlg.addEventListener('close', handleClose);

    let cleanupPointer = () => {};
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e) => {
        pressedOutside = outside(e);
      };
      const onUp = (e) => {
        if (pressedOutside && outside(e)) dlg.close();
      };
      dlg.addEventListener('pointerdown', onDown);
      dlg.addEventListener('pointerup', onUp);
      cleanupPointer = () => {
        dlg.removeEventListener('pointerdown', onDown);
        dlg.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dlg.removeEventListener('close', handleClose);
      cleanupPointer();
    };
  }, [onClose]);

  const directConnections = useMemo(() => {
    if (!person) return [];
    const personMap = new Map(persons.map((p) => [p.id, p]));
    const list = [];
    for (const edge of edges) {
      if (edge.sourceId !== person.id && edge.targetId !== person.id) continue;
      if (edge.type === 'PARENT_OF') {
        if (edge.sourceId === person.id) {
          const child = personMap.get(edge.targetId);
          if (child) list.push({ edgeId: edge.id, role: t.quickChild, otherName: toUrduText(child.fullName, lang) });
        } else {
          const parent = personMap.get(edge.sourceId);
          if (parent) list.push({ edgeId: edge.id, role: t.quickParent, otherName: toUrduText(parent.fullName, lang) });
        }
      } else if (edge.type === 'SPOUSE_OF') {
        const otherId = edge.sourceId === person.id ? edge.targetId : edge.sourceId;
        const spouse = personMap.get(otherId);
        if (spouse) list.push({ edgeId: edge.id, role: t.quickSpouse, otherName: toUrduText(spouse.fullName, lang) });
      } else if (edge.type === 'SIBLING_OF') {
        const otherId = edge.sourceId === person.id ? edge.targetId : edge.sourceId;
        const sib = personMap.get(otherId);
        if (sib) list.push({ edgeId: edge.id, role: t.modeSiblingOf, otherName: toUrduText(sib.fullName, lang) });
      }
    }
    return list;
  }, [person, persons, edges, t, lang]);

  function validateName(val) {
    if (!val.trim()) return t.editNameReq;
    if (val.trim().length > 120) {
      return lang === 'ur' ? 'نام 120 حروف سے کم ہونا چاہیے۔' : 'Name must be 120 characters or fewer.';
    }
    return '';
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!person) return;
    setNameTouched(true);
    const err = validateName(fullName);
    setNameError(err);
    if (err) {
      nameInputRef.current?.focus();
      return;
    }

    setServerError('');
    setSubmitting(true);
    try {
      await onSave(person.id, {
        fullName: fullName.trim(),
        gender,
        birthYear: birthYear ? Number(birthYear) : null,
        deathYear: deathYear ? Number(deathYear) : null,
        notes: notes.trim() || null,
      });
    } catch (ex) {
      setServerError(ex.message || 'Could not update person.');
      setSubmitting(false);
    }
  }

  async function handleUnlink(edgeId) {
    setServerError('');
    try {
      await onDeleteEdge(edgeId);
    } catch (ex) {
      setServerError(ex.message || 'Could not remove connection.');
    }
  }

  return (
    <dialog ref={dialogRef} className="app-dialog" aria-labelledby={titleId} closedby="any">
      <div className="dialog-header">
        <div className="dialog-title-wrap">
          <Pencil size={19} aria-hidden="true" />
          <h1 id={titleId}>{t.editCardTitle}</h1>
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
        <span>{t.editCardSub}</span>
      </p>

      <form onSubmit={handleSubmit} noValidate className="dialog-form">
        <div className="form-group">
          <label htmlFor={nameId}>
            {t.fullNameLabel} <span aria-hidden="true" className="req">*</span>
          </label>
          <input
            ref={nameInputRef}
            id={nameId}
            name="fullName"
            type="text"
            required
            maxLength={120}
            autoComplete="name"
            value={fullName}
            aria-invalid={nameTouched && Boolean(nameError) ? 'true' : undefined}
            aria-describedby={nameError ? nameErrId : undefined}
            onChange={(e) => {
              const v = e.target.value;
              setFullName(v);
              if (nameError && !validateName(v)) setNameError('');
            }}
            onBlur={() => {
              setNameTouched(true);
              setNameError(validateName(fullName));
            }}
          />
          {nameTouched && nameError && (
            <div id={nameErrId} className="field-error" role="status">
              <span aria-hidden="true">⚠</span> {nameError}
            </div>
          )}
        </div>

        <fieldset className="form-fieldset">
          <legend>{t.genderForTitles}</legend>
          <div className="radio-row">
            {GENDERS.map((g) => (
              <label key={g.value} className="radio-chip">
                <input
                  type="radio"
                  name="editGender"
                  value={g.value}
                  checked={gender === g.value}
                  onChange={() => setGender(g.value)}
                />
                <span>{g.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="two-col-row">
          <div className="form-group">
            <label htmlFor={birthId}>{t.birthYearLabel}</label>
            <input
              id={birthId}
              name="birthYear"
              type="text"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              placeholder="e.g., 1968"
              value={birthYear}
              onChange={(e) => setBirthYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            />
          </div>
          <div className="form-group">
            <label htmlFor={deathId}>{t.deathYearLabel}</label>
            <input
              id={deathId}
              name="deathYear"
              type="text"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              placeholder={t.livingPlaceholder}
              value={deathYear}
              onChange={(e) => setDeathYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor={notesId}>{t.notesBioLabel}</label>
          <textarea
            id={notesId}
            name="notes"
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="connections-box">
          <div className="connections-head">
            <span>{t.directConnections(directConnections.length)}</span>
            {persons.length >= 2 && person && (
              <button
                type="button"
                className="btn-soft"
                onClick={() => {
                  dialogRef.current?.close();
                  onOpenConnect(person.id);
                }}
              >
                <Link2 size={13} aria-hidden="true" /> {t.connectMemberBtn}
              </button>
            )}
          </div>
          {directConnections.length === 0 ? (
            <p className="muted-small">{t.noConnectionsHint}</p>
          ) : (
            <ul className="connection-list">
              {directConnections.map((conn) => (
                <li key={conn.edgeId} className="connection-item">
                  <span>
                    <strong>{conn.role}:</strong> {conn.otherName}
                  </span>
                  <button
                    type="button"
                    className="btn-unlink"
                    title={t.unlinkBtn}
                    onClick={() => handleUnlink(conn.edgeId)}
                  >
                    <Unlink size={13} aria-hidden="true" /> {t.unlinkBtn}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {serverError && (
          <div className="server-error" role="alert">
            <span aria-hidden="true">⚠</span> {serverError}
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
            {submitting ? t.savingChanges : t.saveChanges}
          </button>
        </div>
      </form>
    </dialog>
  );
}
