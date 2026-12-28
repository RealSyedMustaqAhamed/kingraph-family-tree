import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X, Sparkles, UserPlus } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { toUrduText } from '../i18n/urduNames';

export default function AddPersonDialog({
  open,
  persons,
  edges,
  defaultAnchorId,
  defaultMode = 'CHILD_OF',
  onClose,
  onSubmit,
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
  const anchorId = useId();
  const secondParentSelectId = useId();

  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('FEMALE');
  const [birthYear, setBirthYear] = useState('');
  const [deathYear, setDeathYear] = useState('');
  const [notes, setNotes] = useState('');
  const [relationMode, setRelationMode] = useState(defaultMode);
  const [anchorPersonId, setAnchorPersonId] = useState(defaultAnchorId || '');
  const [secondaryParentId, setSecondaryParentId] = useState('');
  const [linkSpouse, setLinkSpouse] = useState(true);
  const [linkAsSpouseOfParent, setLinkAsSpouseOfParent] = useState(true);
  const [linkToSiblings, setLinkToSiblings] = useState(true);
  const [nameTouched, setNameTouched] = useState(false);
  const [nameError, setNameError] = useState('');
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const RELATION_MODES = useMemo(
    () => [
      { value: 'CHILD_OF', label: t.modeChildOf },
      { value: 'PARENT_OF', label: t.modeParentOf },
      { value: 'SPOUSE_OF', label: t.modeSpouseOf },
      { value: 'SIBLING_OF', label: t.modeSiblingOf },
      { value: 'ROOT', label: t.modeRoot },
    ],
    [t]
  );

  const GENDERS = useMemo(
    () => [
      { value: 'FEMALE', label: t.genderFemale },
      { value: 'MALE', label: t.genderMale },
      { value: 'OTHER', label: t.genderOther },
    ],
    [t]
  );

  const PARENT_ROLES = useMemo(
    () => [
      { value: 'FEMALE', label: t.roleMother },
      { value: 'MALE', label: t.roleFather },
      { value: 'OTHER', label: t.roleParentNeutral },
    ],
    [t]
  );

  const personMap = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);

  const anchorSpouses = useMemo(() => {
    if (!anchorPersonId) return [];
    return edges
      .filter((e) => e.type === 'SPOUSE_OF' && (e.sourceId === anchorPersonId || e.targetId === anchorPersonId))
      .map((e) => personMap.get(e.sourceId === anchorPersonId ? e.targetId : e.sourceId))
      .filter(Boolean);
  }, [anchorPersonId, edges, personMap]);

  const anchorExistingParents = useMemo(() => {
    if (!anchorPersonId) return [];
    return edges
      .filter((e) => e.type === 'PARENT_OF' && e.targetId === anchorPersonId)
      .map((e) => personMap.get(e.sourceId))
      .filter(Boolean);
  }, [anchorPersonId, edges, personMap]);

  const anchorSiblingsNeedingParent = useMemo(() => {
    if (!anchorPersonId || relationMode !== 'PARENT_OF') return [];
    const sibIds = new Set();
    const myParents = edges.filter((e) => e.type === 'PARENT_OF' && e.targetId === anchorPersonId).map((e) => e.sourceId);
    for (const pid of myParents) {
      edges
        .filter((e) => e.type === 'PARENT_OF' && e.sourceId === pid && e.targetId !== anchorPersonId)
        .forEach((e) => sibIds.add(e.targetId));
    }
    edges
      .filter((e) => e.type === 'SIBLING_OF' && (e.sourceId === anchorPersonId || e.targetId === anchorPersonId))
      .forEach((e) => sibIds.add(e.sourceId === anchorPersonId ? e.targetId : e.sourceId));

    return Array.from(sibIds)
      .map((id) => personMap.get(id))
      .filter((p) => {
        if (!p) return false;
        const pCount = edges.filter((e) => e.type === 'PARENT_OF' && e.targetId === p.id).length;
        return pCount < 2;
      });
  }, [anchorPersonId, relationMode, edges, personMap]);

  useEffect(() => {
    if (open) {
      const initialAnchor = defaultAnchorId || (persons[0]?.id ?? '');
      const initialMode = persons.length === 0 ? 'ROOT' : defaultMode || 'CHILD_OF';
      setFullName('');
      setGender('FEMALE');
      setBirthYear('');
      setDeathYear('');
      setNotes('');
      setRelationMode(initialMode);
      setAnchorPersonId(initialAnchor);

      const spEdge = edges.find(
        (e) => e.type === 'SPOUSE_OF' && (e.sourceId === initialAnchor || e.targetId === initialAnchor)
      );
      setSecondaryParentId(
        spEdge ? (spEdge.sourceId === initialAnchor ? spEdge.targetId : spEdge.sourceId) : ''
      );

      setLinkSpouse(true);
      setLinkAsSpouseOfParent(true);
      setLinkToSiblings(true);
      setNameTouched(false);
      setNameError('');
      setServerError('');
      setSubmitting(false);

      const dlg = dialogRef.current;
      if (dlg && !dlg.open) {
        dlg.showModal();
      }
      requestAnimationFrame(() => nameInputRef.current?.focus());
    } else if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [open, defaultAnchorId, defaultMode, persons, edges]);

  function handleAnchorChange(nextAnchorId) {
    setAnchorPersonId(nextAnchorId);
    const spEdge = edges.find(
      (e) => e.type === 'SPOUSE_OF' && (e.sourceId === nextAnchorId || e.targetId === nextAnchorId)
    );
    setSecondaryParentId(
      spEdge ? (spEdge.sourceId === nextAnchorId ? spEdge.targetId : spEdge.sourceId) : ''
    );
  }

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

  const anchorPerson = personMap.get(anchorPersonId);

  const anchorSingleParentChildrenCount =
    relationMode === 'SPOUSE_OF' && anchorPersonId
      ? edges.filter((e) => {
          if (e.type !== 'PARENT_OF' || e.sourceId !== anchorPersonId) return false;
          const childParentCount = edges.filter(
            (pe) => pe.type === 'PARENT_OF' && pe.targetId === e.targetId
          ).length;
          return childParentCount === 1;
        }).length
      : 0;

  const existingParentHasNoSpouse =
    relationMode === 'PARENT_OF' &&
    anchorExistingParents.length === 1 &&
    !edges.some(
      (e) =>
        e.type === 'SPOUSE_OF' &&
        (e.sourceId === anchorExistingParents[0].id || e.targetId === anchorExistingParents[0].id)
    );

  function validateName(val) {
    if (!val.trim()) return lang === 'ur' ? 'براہِ کرم پورا نام درج کریں۔' : 'Please enter a full name.';
    if (val.trim().length > 120) return lang === 'ur' ? 'نام 120 حروف سے کم ہونا چاہیے۔' : 'Name must be 120 characters or fewer.';
    return '';
  }

  async function handleSubmit(e) {
    e.preventDefault();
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
      await onSubmit({
        fullName: fullName.trim(),
        gender,
        birthYear: birthYear ? Number(birthYear) : null,
        deathYear: deathYear ? Number(deathYear) : null,
        notes: notes.trim() || null,
        relationMode,
        anchorPersonId: relationMode === 'ROOT' ? null : anchorPersonId || null,
        secondaryParentId:
          relationMode === 'CHILD_OF' && secondaryParentId ? secondaryParentId : null,
        linkAnchorSpouseAsCoParent: linkSpouse,
        linkAsSpouseOfExistingParent:
          relationMode === 'PARENT_OF' ? linkAsSpouseOfParent : false,
        linkToSiblings: relationMode === 'PARENT_OF' ? linkToSiblings : false,
      });
    } catch (ex) {
      setServerError(ex.message || 'Could not add person.');
      setSubmitting(false);
    }
  }

  const secondParentCandidates = useMemo(() => {
    if (relationMode !== 'CHILD_OF' || !anchorPersonId) return [];
    const spouseIds = new Set(anchorSpouses.map((s) => s.id));
    const others = persons.filter((p) => p.id !== anchorPersonId && !spouseIds.has(p.id));
    return [...anchorSpouses, ...others];
  }, [relationMode, anchorPersonId, anchorSpouses, persons]);

  const activeModeLabel = RELATION_MODES.find((r) => r.value === relationMode)?.label.toLowerCase() || '';

  return (
    <dialog ref={dialogRef} className="app-dialog" aria-labelledby={titleId} closedby="any">
      <div className="dialog-header">
        <div className="dialog-title-wrap">
          <UserPlus size={20} aria-hidden="true" />
          <h1 id={titleId}>{persons.length === 0 ? t.addFirstTitle : t.addMemberTitle}</h1>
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
        <Sparkles size={14} aria-hidden="true" />
        <span>{persons.length === 0 ? t.addFirstSub : t.addMemberSub}</span>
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
            placeholder={t.onboardingNamePlaceholder}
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
          <legend>{t.howConnected}</legend>
          <div className="radio-row">
            {RELATION_MODES.map((m) => (
              <label
                key={m.value}
                className={`radio-chip ${persons.length === 0 && m.value !== 'ROOT' ? 'disabled-chip' : ''}`}
              >
                <input
                  type="radio"
                  name="relationMode"
                  value={m.value}
                  disabled={persons.length === 0 && m.value !== 'ROOT'}
                  checked={relationMode === m.value}
                  onChange={() => setRelationMode(m.value)}
                />
                <span>{m.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {relationMode === 'PARENT_OF' ? (
          <fieldset className="form-fieldset">
            <legend>{t.specifyParentRole}</legend>
            <div className="radio-row">
              {PARENT_ROLES.map((pr) => (
                <label key={pr.value} className="radio-chip">
                  <input
                    type="radio"
                    name="parentRole"
                    value={pr.value}
                    checked={gender === pr.value}
                    onChange={() => setGender(pr.value)}
                  />
                  <span>{pr.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <fieldset className="form-fieldset">
            <legend>{t.genderForTitles}</legend>
            <div className="radio-row">
              {GENDERS.map((g) => (
                <label key={g.value} className="radio-chip">
                  <input
                    type="radio"
                    name="gender"
                    value={g.value}
                    checked={gender === g.value}
                    onChange={() => setGender(g.value)}
                  />
                  <span>{g.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {relationMode !== 'ROOT' && persons.length > 0 && (
          <div className="form-group">
            <label htmlFor={anchorId}>
              {relationMode === 'CHILD_OF' ? t.firstParentLabel : t.selectWhom(activeModeLabel)}
            </label>
            <select
              id={anchorId}
              name="anchorPersonId"
              value={anchorPersonId}
              onChange={(e) => handleAnchorChange(e.target.value)}
            >
              {persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {toUrduText(p.fullName, lang)} {p.birthYear ? `(${t.birthShort} ${p.birthYear})` : ''}
                </option>
              ))}
            </select>

            {relationMode === 'CHILD_OF' && secondParentCandidates.length > 0 && (
              <div className="sub-parent-box">
                <label htmlFor={secondParentSelectId}>{t.secondParentLabel}</label>
                <select
                  id={secondParentSelectId}
                  value={secondaryParentId}
                  onChange={(e) => setSecondaryParentId(e.target.value)}
                >
                  <option value="">{t.singleParentOnly}</option>
                  {anchorSpouses.length > 0 && (
                    <optgroup label={t.spousesOptgroup}>
                      {anchorSpouses.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          ♥ {toUrduText(sp.fullName, lang)} (
                          {sp.gender === 'FEMALE'
                            ? t.roleMother
                            : sp.gender === 'MALE'
                            ? t.roleFather
                            : t.quickSpouse}
                          )
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label={t.otherMembersOptgroup}>
                    {secondParentCandidates
                      .filter((p) => !anchorSpouses.some((sp) => sp.id === p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {toUrduText(p.fullName, lang)} {p.birthYear ? `(${t.birthShort} ${p.birthYear})` : ''}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>
            )}

            {relationMode === 'PARENT_OF' && anchorPerson && (
              <div className="parent-context-box">
                {anchorExistingParents.length === 0 ? (
                  <p className="muted-small">
                    {lang === 'ur'
                      ? `${toUrduText(anchorPerson.fullName, lang)} کے والدین ابھی درج نہیں ہیں۔`
                      : `No parents recorded yet for ${anchorPerson.fullName}.`}
                  </p>
                ) : anchorExistingParents.length === 1 ? (
                  <p className="muted-small">
                    {lang === 'ur' ? 'درج شدہ والد/والدہ: ' : 'Recorded parent: '}
                    <strong>
                      {toUrduText(anchorExistingParents[0].fullName, lang)} (
                      {anchorExistingParents[0].gender === 'MALE'
                        ? t.roleFather
                        : anchorExistingParents[0].gender === 'FEMALE'
                        ? t.roleMother
                        : t.quickParent}
                      )
                    </strong>
                  </p>
                ) : (
                  <p className="field-error">
                    ⚠{' '}
                    {lang === 'ur'
                      ? `${toUrduText(anchorPerson.fullName, lang)} کے 2 والدین پہلے سے درج ہیں`
                      : `${anchorPerson.fullName} already has 2 parents`}{' '}
                    ({anchorExistingParents.map((p) => toUrduText(p.fullName, lang)).join(lang === 'ur' ? ' اور ' : ' & ')}).
                  </p>
                )}

                {existingParentHasNoSpouse && (
                  <label className="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={linkAsSpouseOfParent}
                      onChange={(e) => setLinkAsSpouseOfParent(e.target.checked)}
                    />
                    <span>
                      {lang === 'ur'
                        ? `${toUrduText(anchorExistingParents[0].fullName, lang)} کے شریکِ حیات کے طور پر بھی جوڑیں`
                        : `Also link as spouse of ${anchorExistingParents[0].fullName}`}
                    </span>
                  </label>
                )}

                {anchorSiblingsNeedingParent.length > 0 && (
                  <label className="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={linkToSiblings}
                      onChange={(e) => setLinkToSiblings(e.target.checked)}
                    />
                    <span>
                      {lang === 'ur'
                        ? `${toUrduText(anchorPerson.fullName, lang)} کے بہن بھائیوں کے والد/والدہ کے طور پر بھی جوڑیں: `
                        : `Also link as parent of ${anchorPerson.fullName}'s sibling(s): `}
                      <strong>
                        {anchorSiblingsNeedingParent.map((s) => toUrduText(s.fullName, lang)).join(lang === 'ur' ? '، ' : ', ')}
                      </strong>
                    </span>
                  </label>
                )}
              </div>
            )}

            {anchorSingleParentChildrenCount > 0 && anchorPerson && (
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={linkSpouse}
                  onChange={(e) => setLinkSpouse(e.target.checked)}
                />
                <span>
                  {lang === 'ur'
                    ? `${toUrduText(anchorPerson.fullName, lang)} کی موجودہ اولاد (${anchorSingleParentChildrenCount}) کے شریکِ والدین کے طور پر بھی جوڑیں`
                    : `Also link as co-parent of ${anchorPerson.fullName}'s ${anchorSingleParentChildrenCount} existing child(ren)`}
                </span>
              </label>
            )}
          </div>
        )}

        <div className="two-col-row">
          <div className="form-group">
            <label htmlFor={birthId}>{t.birthYearOpt}</label>
            <input
              id={birthId}
              name="birthYear"
              type="text"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              placeholder="e.g., 1998"
              value={birthYear}
              onChange={(e) => setBirthYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            />
          </div>

          <div className="form-group">
            <label htmlFor={deathId}>{t.deathYearOpt}</label>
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
            {submitting ? t.inferringBtn : t.addAndInfer}
          </button>
        </div>
      </form>
    </dialog>
  );
}
