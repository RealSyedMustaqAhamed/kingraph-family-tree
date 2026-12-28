import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Trash2,
  Search as SearchIcon,
  ArrowUpRight,
  Dna,
  Sparkles,
  Pencil,
  UserCheck,
} from 'lucide-react';
import {
  formatGeneticPct,
  formatLifeSpan,
  getCategoryMeta,
  getInitials,
} from '../utils/kinshipUi';
import { useLanguage } from '../i18n/LanguageContext';
import { translateRelationshipTitle } from '../i18n/urduKinship';
import { toUrduText } from '../i18n/urduNames';

export default function PersonInspector({
  person,
  persons = [],
  isMe,
  relatives,
  loadingRelatives,
  onEditPerson,
  onSetAsMe,
  onLinkCoParent,
  onQuickAdd,
  onDeletePerson,
  onTraceRelative,
}) {
  const { lang, t } = useLanguage();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const personMap = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);

  const FILTER_OPTIONS = useMemo(
    () => [
      { key: 'ALL', label: t.filterAll },
      { key: 'IMMEDIATE', label: t.filterImmediate },
      { key: 'FAR_COUSIN', label: t.filterFarCousin },
      { key: 'EXTENDED_BLOOD', label: t.filterExtended },
      { key: 'ANCESTOR_DESC', label: t.filterAncestors },
      { key: 'AFFINITY', label: t.filterAffinity },
    ],
    [t]
  );

  const enrichedRelatives = useMemo(() => {
    return relatives.map((r) => ({
      ...r,
      displayToName: toUrduText(r.toName, lang),
      displayTitle: translateRelationshipTitle(
        r.relationshipTitle,
        r.lineageSide,
        r.path,
        personMap,
        lang
      ),
    }));
  }, [relatives, personMap, lang]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enrichedRelatives.filter((r) => {
      if (filter === 'IMMEDIATE' && r.category !== 'IMMEDIATE') return false;
      if (filter === 'FAR_COUSIN' && r.category !== 'FAR_COUSIN') return false;
      if (filter === 'EXTENDED_BLOOD' && r.category !== 'EXTENDED_BLOOD') return false;
      if (
        filter === 'ANCESTOR_DESC' &&
        r.category !== 'ANCESTOR' &&
        r.category !== 'DESCENDANT'
      ) {
        return false;
      }
      if (
        filter === 'AFFINITY' &&
        r.category !== 'IN_LAW' &&
        r.category !== 'STEP_OR_AFFINITY'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.toName.toLowerCase().includes(q) ||
        r.displayToName.toLowerCase().includes(q) ||
        r.relationshipTitle.toLowerCase().includes(q) ||
        r.displayTitle.toLowerCase().includes(q)
      );
    });
  }, [enrichedRelatives, query, filter]);

  if (!person) {
    return (
      <div className="empty-panel">
        <Sparkles size={28} aria-hidden="true" />
        <p>{t.inspectorEmpty}</p>
      </div>
    );
  }

  const displayPersonName = toUrduText(person.fullName, lang);
  const displayNotes = toUrduText(person.notes, lang);
  const displayCoParentName = person.suggestedCoParentName
    ? toUrduText(person.suggestedCoParentName, lang)
    : '';
  const lifeSpanText = formatLifeSpan(person.birthYear, person.deathYear, t);

  const genderLabel =
    person.gender === 'MALE'
      ? t.genderMale
      : person.gender === 'FEMALE'
      ? t.genderFemale
      : t.genderOther;

  return (
    <div className="inspector-wrap">
      <section className="person-summary-card" aria-label="Selected family member">
        <div className="summary-top">
          <div className={`summary-avatar gender-${person.gender.toLowerCase()}`} aria-hidden="true">
            {getInitials(person.fullName, lang)}
          </div>
          <div className="summary-text">
            <div className="summary-title-row">
              <h2>{displayPersonName}</h2>
              {isMe && <span className="me-pill">{t.youMePill}</span>}
            </div>
            <p className="summary-meta">
              {genderLabel}
              {' · '}
              {t.genLabel(person.generation + 1)}
              {lifeSpanText ? ` · ${lifeSpanText}` : ''}
            </p>
            {displayNotes && <p className="summary-notes">{displayNotes}</p>}
          </div>
        </div>

        <div className="summary-actions">
          <button
            type="button"
            className="btn-soft btn-edit-card"
            onClick={() => onEditPerson(person)}
          >
            <Pencil size={14} aria-hidden="true" /> {t.editCard}
          </button>
          {!isMe && (
            <button
              type="button"
              className="btn-soft"
              onClick={() => onSetAsMe(person.id)}
              title={t.setAsMe}
            >
              <UserCheck size={14} aria-hidden="true" /> {t.setAsMe}
            </button>
          )}
          <button
            type="button"
            className="btn-soft"
            onClick={() => onQuickAdd(person.id, 'CHILD_OF')}
          >
            <UserPlus size={14} aria-hidden="true" /> {t.addChildBtn}
          </button>
          <button
            type="button"
            className="btn-soft"
            onClick={() => onQuickAdd(person.id, 'SPOUSE_OF')}
          >
            {t.addSpouseBtn}
          </button>
          <button
            type="button"
            className="btn-soft"
            onClick={() => onQuickAdd(person.id, 'SIBLING_OF')}
          >
            {t.addSiblingBtn}
          </button>
          <button
            type="button"
            className="btn-soft"
            onClick={() => onQuickAdd(person.id, 'PARENT_OF')}
          >
            {t.addParentBtn}
          </button>
        </div>

        {person.suggestedCoParentId && (
          <div className="coparent-alert" role="region" aria-label="Missing co-parent suggestion">
            <span>{t.coParentPrompt(displayCoParentName)}</span>
            <button
              type="button"
              className="btn-fix-coparent"
              onClick={() => onLinkCoParent(person.suggestedCoParentId, person.id)}
            >
              {t.linkName(displayCoParentName)}
            </button>
          </div>
        )}

        <div className="danger-row">
          {!confirmDelete ? (
            <button
              type="button"
              className="btn-ghost-danger"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} aria-hidden="true" /> {t.removeMember}
            </button>
          ) : (
            <div className="confirm-delete-bar">
              <span>{t.removeConfirmQ(displayPersonName)}</span>
              <button
                type="button"
                className="btn-danger-sm"
                onClick={() => {
                  setConfirmDelete(false);
                  onDeletePerson(person.id);
                }}
              >
                {t.confirmBtn}
              </button>
              <button
                type="button"
                className="btn-secondary-sm"
                onClick={() => setConfirmDelete(false)}
              >
                {t.keepBtn}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="relatives-section" aria-label="Automatically inferred relationships">
        <div className="section-head">
          <h3>{t.autoInferredTitle(relatives.length)}</h3>
        </div>

        {relatives.length === 0 && !loadingRelatives ? (
          <div className="starter-hint-box">
            <p>{t.noRelativesHint(displayPersonName)}</p>
          </div>
        ) : (
          <>
            <search className="rel-search-box">
              <SearchIcon size={15} aria-hidden="true" className="search-ico" />
              <input
                type="search"
                aria-label={t.filterRelPlaceholder}
                placeholder={t.filterRelPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </search>

            <div className="filter-pills" role="group" aria-label="Filter by relationship category">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={`pill-btn ${filter === opt.key ? 'is-active' : ''}`}
                  onClick={() => setFilter(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relatives-list">
              {loadingRelatives && <p className="muted-msg">{t.computingKinship}</p>}
              {!loadingRelatives && filtered.length === 0 && (
                <p className="muted-msg">{t.noMatchingFilter}</p>
              )}
              {filtered.map((rel) => {
                const meta = getCategoryMeta(rel.category, t);
                return (
                  <button
                    key={rel.toId}
                    type="button"
                    className="relative-row"
                    onClick={() => onTraceRelative(person.id, rel.toId)}
                  >
                    <div className="rel-row-top">
                      <span className="rel-person-name">{rel.displayToName}</span>
                      <span className={`cat-badge tone-${meta.tone}`}>
                        <span aria-hidden="true">{meta.glyph}</span> {rel.displayTitle}
                      </span>
                    </div>
                    <div className="rel-row-meta">
                      <span>
                        {rel.hopDistance} {rel.hopDistance === 1 ? t.hopSingular : t.hopPlural}
                      </span>
                      <span className="dna-tag">
                        <Dna size={12} aria-hidden="true" /> {formatGeneticPct(rel.geneticSimilarityPct, t)}
                      </span>
                      <span className="trace-cta">
                        {t.tracePath} <ArrowUpRight size={13} aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
