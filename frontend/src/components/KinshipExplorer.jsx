import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crown,
  Dna,
  GitCommitHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatGeneticPct,
  getCategoryMeta,
  getStepDirectionLabel,
} from '../utils/kinshipUi';
import { useLanguage } from '../i18n/LanguageContext';
import {
  buildUrduExplanation,
  translateLineageSide,
  translateRelationshipTitle,
} from '../i18n/urduKinship';
import { toUrduText } from '../i18n/urduNames';

export default function KinshipExplorer({
  persons,
  fromId,
  toId,
  activeKinship,
  farRelatives,
  loadingKinship,
  activePathStepIndex,
  onChangeActivePathStep,
  onChangeFrom,
  onChangeTo,
  onSwap,
  onClearTrace,
}) {
  const { lang, t } = useLanguage();
  const fromSelectId = useId();
  const toSelectId = useId();
  const pathSliderId = useId();
  const minHopsSliderId = useId();

  const [minHops, setMinHops] = useState(2);
  const [radarMode, setRadarMode] = useState('ALL_FAR');

  const personMap = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);

  const maxAvailableHops = useMemo(() => {
    let max = 4;
    for (const r of farRelatives) {
      if (r.hopDistance > max) max = r.hopDistance;
    }
    return max;
  }, [farRelatives]);

  useEffect(() => {
    if (minHops > maxAvailableHops) {
      setMinHops(Math.max(1, maxAvailableHops));
    }
  }, [maxAvailableHops, minHops]);

  const meta = activeKinship ? getCategoryMeta(activeKinship.category, t) : null;
  const pathSteps = activeKinship?.path || [];

  const displayTitle = activeKinship
    ? translateRelationshipTitle(
        activeKinship.relationshipTitle,
        activeKinship.lineageSide,
        activeKinship.path,
        personMap,
        lang
      )
    : '';

  const displayLineage = activeKinship
    ? translateLineageSide(activeKinship.lineageSide, lang)
    : '';

  const displayExplanation = activeKinship
    ? lang === 'ur'
      ? buildUrduExplanation(activeKinship, displayTitle, personMap)
      : activeKinship.explanation
    : '';

  const farRadarList = useMemo(() => {
    return farRelatives
      .filter((r) => {
        if (r.hopDistance < minHops) return false;
        if (radarMode === 'COUSINS') {
          return r.category === 'FAR_COUSIN' || r.category === 'EXTENDED_BLOOD';
        }
        if (radarMode === 'AFFINITY') {
          return r.category === 'IN_LAW' || r.category === 'STEP_OR_AFFINITY';
        }
        return true;
      })
      .map((r) => ({
        ...r,
        displayTitle: translateRelationshipTitle(
          r.relationshipTitle,
          r.lineageSide,
          r.path,
          personMap,
          lang
        ),
      }));
  }, [farRelatives, minHops, radarMode, personMap, lang]);

  const currentStep =
    activePathStepIndex != null && pathSteps[activePathStepIndex]
      ? pathSteps[activePathStepIndex]
      : null;

  return (
    <div className="explorer-wrap">
      <div className="explorer-header">
        <div className="explorer-title">
          <Compass size={18} aria-hidden="true" />
          <h2>{t.tracerTitle}</h2>
        </div>
        {activeKinship && (
          <button
            type="button"
            className="btn-secondary-sm"
            onClick={onClearTrace}
            title={t.clearTrace}
          >
            <X size={13} aria-hidden="true" /> {t.clearTrace}
          </button>
        )}
      </div>

      <div className="compare-box">
        <div className="form-group compact">
          <label htmlFor={fromSelectId}>{t.fromPerspective}</label>
          <select
            id={fromSelectId}
            value={fromId || ''}
            onChange={(e) => onChangeFrom(e.target.value)}
          >
            {persons.map((p) => (
              <option key={p.id} value={p.id}>
                {toUrduText(p.fullName, lang)}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="swap-btn"
          onClick={onSwap}
          aria-label="Swap compared family members"
          title="Swap A and B"
        >
          <ArrowLeftRight size={16} aria-hidden="true" />
        </button>

        <div className="form-group compact">
          <label htmlFor={toSelectId}>{t.toRelative}</label>
          <select
            id={toSelectId}
            value={toId || ''}
            onChange={(e) => onChangeTo(e.target.value)}
          >
            <option value="">{t.selectRelativePlaceholder}</option>
            {persons.map((p) => (
              <option key={p.id} value={p.id}>
                {toUrduText(p.fullName, lang)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loadingKinship && <p className="muted-msg">{t.runningBfs}</p>}

      {!loadingKinship && activeKinship && (
        <section className="kinship-result-card" aria-live="polite">
          <div className="result-hero">
            <span className={`cat-badge lg tone-${meta.tone}`}>
              <span aria-hidden="true">{meta.glyph}</span> {meta.label}
            </span>
            <h3 className="result-title">{displayTitle}</h3>
            <p className="result-pair">
              {t.isPersonsRel(
                toUrduText(activeKinship.toName, lang),
                toUrduText(activeKinship.fromName, lang),
                displayTitle
              )}
            </p>
          </div>

          <div className="metrics-grid">
            <div className="metric-tile">
              <span className="metric-label">{t.graphDistance}</span>
              <strong className="metric-val">
                {activeKinship.hopDistance >= 0
                  ? `${activeKinship.hopDistance} ${activeKinship.hopDistance === 1 ? t.hopSingular : t.hopPlural}`
                  : t.unlinked}
              </strong>
            </div>
            <div className="metric-tile">
              <span className="metric-label">{t.generationGap}</span>
              <strong className="metric-val">
                {activeKinship.generationDelta === 0
                  ? t.sameGen
                  : activeKinship.generationDelta > 0
                  ? t.youngerGen(activeKinship.generationDelta)
                  : t.olderGen(activeKinship.generationDelta)}
              </strong>
            </div>
            <div className="metric-tile">
              <span className="metric-label">{t.wrightsKinship}</span>
              <strong className="metric-val">
                <Dna size={13} aria-hidden="true" /> {formatGeneticPct(activeKinship.geneticSimilarityPct, t)}
              </strong>
            </div>
            {activeKinship.lineageSide && (
              <div className="metric-tile">
                <span className="metric-label">{t.lineageDescent}</span>
                <strong className="metric-val">{displayLineage}</strong>
              </div>
            )}
            {activeKinship.consanguinityDegree != null && (
              <div className="metric-tile">
                <span className="metric-label">{t.consanguinity}</span>
                <strong className="metric-val">
                  {t.degreeF(
                    activeKinship.consanguinityDegree,
                    Number((activeKinship.offspringInbreedingPct || 0).toFixed(2))
                  )}
                </strong>
              </div>
            )}
            {activeKinship.cousinDegree != null && (
              <div className="metric-tile">
                <span className="metric-label">{t.cousinFormula}</span>
                <strong className="metric-val">
                  {t.degRem(activeKinship.cousinDegree, activeKinship.timesRemoved)}
                </strong>
              </div>
            )}
          </div>

          {activeKinship.commonAncestorNames?.length > 0 && (
            <div className="lca-callout">
              <Crown size={16} aria-hidden="true" />
              <div>
                <strong>{t.lcaLabel}</strong>{' '}
                {activeKinship.commonAncestorNames
                  .map((n) => toUrduText(n, lang))
                  .join(lang === 'ur' ? ' اور ' : ' & ')}
              </div>
            </div>
          )}

          <p className="explanation-text">{displayExplanation}</p>

          {pathSteps.length > 0 && (
            <div className="path-stepper">
              <div className="path-stepper-head">
                <h4>
                  <GitCommitHorizontal size={15} aria-hidden="true" /> {t.stepSliderTitle}
                </h4>
                <span className="muted-small">
                  {activePathStepIndex == null
                    ? t.allSteps(pathSteps.length)
                    : t.stepOf(activePathStepIndex + 1, pathSteps.length)}
                </span>
              </div>

              <div className="slider-control-row">
                <button
                  type="button"
                  className="ctrl-btn-sm"
                  aria-label="Previous path step"
                  disabled={activePathStepIndex === 0}
                  onClick={() => {
                    if (activePathStepIndex == null) {
                      onChangeActivePathStep(pathSteps.length - 1);
                    } else {
                      onChangeActivePathStep(Math.max(0, activePathStepIndex - 1));
                    }
                  }}
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                </button>
                <label htmlFor={pathSliderId} className="visually-hidden">
                  {t.stepSliderTitle}
                </label>
                <input
                  id={pathSliderId}
                  type="range"
                  className="range-slider"
                  min={-1}
                  max={pathSteps.length - 1}
                  step={1}
                  value={activePathStepIndex ?? -1}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onChangeActivePathStep(val < 0 ? null : val);
                  }}
                />
                <button
                  type="button"
                  className="ctrl-btn-sm"
                  aria-label="Next path step"
                  disabled={activePathStepIndex === pathSteps.length - 1}
                  onClick={() => {
                    if (activePathStepIndex == null) {
                      onChangeActivePathStep(0);
                    } else {
                      onChangeActivePathStep(Math.min(pathSteps.length - 1, activePathStepIndex + 1));
                    }
                  }}
                >
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </div>

              {currentStep && (
                <div className="active-step-callout">
                  <strong>{t.stepN(activePathStepIndex + 1)}</strong> {toUrduText(currentStep.fromName, lang)}{' '}
                  <span className="step-dir">{getStepDirectionLabel(currentStep.direction, t)}</span>{' '}
                  {toUrduText(currentStep.toName, lang)}
                </div>
              )}

              <ol className="step-list">
                {pathSteps.map((step, idx) => (
                  <li key={`${step.fromId}-${step.toId}-${idx}`}>
                    <button
                      type="button"
                      className={`step-item ${activePathStepIndex === idx ? 'is-focused-step' : ''}`}
                      onClick={() =>
                        onChangeActivePathStep(activePathStepIndex === idx ? null : idx)
                      }
                    >
                      <span className="step-from">{toUrduText(step.fromName, lang)}</span>
                      <span className="step-dir">{getStepDirectionLabel(step.direction, t)}</span>
                      <span className="step-to">{toUrduText(step.toName, lang)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      <section className="far-radar" aria-label="Far relatives radar">
        <div className="section-head">
          <h3>
            <Sparkles size={15} aria-hidden="true" /> {t.farRadarTitle(farRadarList.length)}
          </h3>
          <span className="muted-small">{t.minHopsBadge(minHops)}</span>
        </div>

        <div className="radar-slider-card">
          <div className="radar-slider-top">
            <label htmlFor={minHopsSliderId}>{t.distanceFilter}</label>
            <strong>{t.hopsRange(minHops, maxAvailableHops)}</strong>
          </div>
          <input
            id={minHopsSliderId}
            type="range"
            className="range-slider"
            min={1}
            max={maxAvailableHops}
            step={1}
            value={minHops}
            onChange={(e) => setMinHops(Number(e.target.value))}
          />
          <div className="filter-pills" role="group" aria-label="Filter far relatives">
            {[
              { key: 'ALL_FAR', label: t.filterAll },
              { key: 'COUSINS', label: t.bloodCousins },
              { key: 'AFFINITY', label: t.filterAffinity },
            ].map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`pill-btn ${radarMode === opt.key ? 'is-active' : ''}`}
                onClick={() => setRadarMode(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="radar-list">
          {farRadarList.length === 0 && (
            <p className="muted-msg">{t.noFarRadarMatch(minHops)}</p>
          )}
          {farRadarList.map((rel) => {
            const m = getCategoryMeta(rel.category, t);
            return (
              <button
                key={rel.toId}
                type="button"
                className={`radar-item ${toId === rel.toId ? 'is-selected' : ''}`}
                onClick={() => {
                  onChangeActivePathStep(null);
                  onChangeTo(rel.toId);
                }}
              >
                <div className="radar-top">
                  <strong>{toUrduText(rel.toName, lang)}</strong>
                  <span className={`cat-badge tone-${m.tone}`}>{rel.displayTitle}</span>
                </div>
                <div className="radar-sub">
                  <span>
                    {rel.hopDistance} {rel.hopDistance === 1 ? t.hopSingular : t.hopPlural}
                  </span>
                  <span>{formatGeneticPct(rel.geneticSimilarityPct, t)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
