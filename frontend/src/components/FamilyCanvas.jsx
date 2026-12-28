import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Plus,
  Heart,
  Crown,
  GitBranch,
  Pencil,
  Sparkles,
  UserCheck,
  Search as SearchIcon,
} from 'lucide-react';
import { formatLifeSpan, getInitials, getStepDirectionLabel } from '../utils/kinshipUi';
import { useLanguage } from '../i18n/LanguageContext';
import { toUrduText } from '../i18n/urduNames';

const CARD_W = 232;
const CARD_H = 94;
const H_GAP = 38;
const V_GAP = 118;
const PAD_X = 72;
const PAD_Y = 64;

const COUPLE_COLORS = [
  '#0d9488',
  '#6366f1',
  '#e11d48',
  '#d97706',
  '#059669',
  '#8b5cf6',
];

export default function FamilyCanvas({
  persons,
  edges,
  selectedPersonId,
  myPersonId,
  activeKinship,
  activePathStepIndex,
  savedProjectsCount,
  onSelectPerson,
  onQuickAdd,
  onEditPerson,
  onSetCompareTarget,
  onStartOwnTree,
  onLoadSample,
  onOpenProjects,
}) {
  const { lang, t } = useLanguage();
  const containerRef = useRef(null);
  const didAutoFitRef = useRef(false);
  const [zoom, setZoom] = useState(0.85);
  const [pan, setPan] = useState({ x: 24, y: 16 });
  const [dragging, setDragging] = useState(false);
  const [hoveredUnionId, setHoveredUnionId] = useState(null);
  const [jumpQuery, setJumpQuery] = useState('');
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  // Onboarding quick-start form state when tree is empty
  const starterNameId = useId();
  const starterBirthId = useId();
  const starterNotesId = useId();
  const [starterName, setStarterName] = useState('');
  const [starterGender, setStarterGender] = useState('MALE');
  const [starterBirth, setStarterBirth] = useState('');
  const [starterNotes, setStarterNotes] = useState('');
  const [starterTouched, setStarterTouched] = useState(false);
  const [starterError, setStarterError] = useState('');
  const [starterBusy, setStarterBusy] = useState(false);

  const personMap = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons]);

  const layout = useMemo(() => {
    const byGen = new Map();
    for (const p of persons) {
      if (!byGen.has(p.generation)) byGen.set(p.generation, []);
      byGen.get(p.generation).push(p);
    }

    const sortedGens = Array.from(byGen.keys()).sort((a, b) => a - b);
    let maxRowWidth = 0;
    for (const g of sortedGens) {
      const count = byGen.get(g).length;
      const rowW = count * CARD_W + Math.max(0, count - 1) * H_GAP;
      if (rowW > maxRowWidth) maxRowWidth = rowW;
    }

    const totalWidth = Math.max(920, maxRowWidth + PAD_X * 2);
    const totalHeight = Math.max(520, sortedGens.length * (CARD_H + V_GAP) + PAD_Y * 2);

    const positions = new Map();
    sortedGens.forEach((g, rowIdx) => {
      const row = byGen.get(g);
      const rowW = row.length * CARD_W + Math.max(0, row.length - 1) * H_GAP;
      const startX = (totalWidth - rowW) / 2;
      const y = PAD_Y + rowIdx * (CARD_H + V_GAP);
      row.forEach((person, colIdx) => {
        positions.set(person.id, {
          x: startX + colIdx * (CARD_W + H_GAP),
          y,
          cx: startX + colIdx * (CARD_W + H_GAP) + CARD_W / 2,
          cy: y + CARD_H / 2,
        });
      });
    });

    return { positions, totalWidth, totalHeight, sortedGens, byGen };
  }, [persons]);

  // Build parent lookups and Couple-Union groups
  const graphTopology = useMemo(() => {
    const childParents = new Map(); // childId -> Set<parentId>
    const spouseEdges = [];
    const siblingEdges = [];

    for (const edge of edges) {
      if (edge.type === 'PARENT_OF') {
        if (!childParents.has(edge.targetId)) childParents.set(edge.targetId, new Set());
        childParents.get(edge.targetId).add(edge.sourceId);
      } else if (edge.type === 'SPOUSE_OF') {
        spouseEdges.push(edge);
      } else if (edge.type === 'SIBLING_OF') {
        siblingEdges.push(edge);
      }
    }

    // Track which (parentId -> childId) edges are represented by a Couple Union
    const coveredParentChildKeys = new Set();

    const coupleUnions = spouseEdges
      .map((edge, idx) => {
        const pA = layout.positions.get(edge.sourceId);
        const pB = layout.positions.get(edge.targetId);
        if (!pA || !pB) return null;

        const leftId = pA.cx <= pB.cx ? edge.sourceId : edge.targetId;
        const rightId = pA.cx <= pB.cx ? edge.targetId : edge.sourceId;
        const leftPos = layout.positions.get(leftId);
        const rightPos = layout.positions.get(rightId);

        const sameRow = Math.abs(leftPos.cy - rightPos.cy) < 10;
        const x1 = sameRow ? leftPos.x + CARD_W : leftPos.cx;
        const y1 = leftPos.cy;
        const x2 = sameRow ? rightPos.x : rightPos.cx;
        const y2 = rightPos.cy;
        const hubX = (x1 + x2) / 2;
        const hubY = (y1 + y2) / 2 - (sameRow ? 0 : 18);

        const sharedChildren = [];
        for (const [childId, parentSet] of childParents.entries()) {
          if (parentSet.has(leftId) && parentSet.has(rightId) && layout.positions.has(childId)) {
            sharedChildren.push(childId);
            coveredParentChildKeys.add(`${leftId}->${childId}`);
            coveredParentChildKeys.add(`${rightId}->${childId}`);
          }
        }
        sharedChildren.sort((c1, c2) => layout.positions.get(c1).cx - layout.positions.get(c2).cx);

        const parentGen = personMap.get(leftId)?.generation ?? 0;
        return {
          id: edge.id,
          leftId,
          rightId,
          sameRow,
          x1,
          y1,
          x2,
          y2,
          hubX,
          hubY,
          parentBottomY: Math.max(leftPos.y, rightPos.y) + CARD_H,
          parentGen,
          sharedChildren,
          color: COUPLE_COLORS[idx % COUPLE_COLORS.length],
        };
      })
      .filter(Boolean);

    // Assign staggered busY per generation so multiple couple sibling buses never overlap
    const unionsByGen = new Map();
    for (const u of coupleUnions) {
      if (u.sharedChildren.length === 0) continue;
      if (!unionsByGen.has(u.parentGen)) unionsByGen.set(u.parentGen, []);
      unionsByGen.get(u.parentGen).push(u);
    }
    for (const list of unionsByGen.values()) {
      list.sort((a, b) => a.hubX - b.hubX);
      const count = list.length;
      list.forEach((u, i) => {
        // Spread buses evenly inside the vertical gap below the couple cards
        const step = Math.min(16, Math.floor((V_GAP - 36) / Math.max(1, count)));
        u.busY = u.parentBottomY + 20 + i * step;
      });
    }

    // Group remaining single-parent edges by parentId
    const singleParentGroups = new Map();
    for (const edge of edges) {
      if (edge.type !== 'PARENT_OF') continue;
      const key = `${edge.sourceId}->${edge.targetId}`;
      if (coveredParentChildKeys.has(key)) continue;
      if (!layout.positions.has(edge.sourceId) || !layout.positions.has(edge.targetId)) continue;
      if (!singleParentGroups.has(edge.sourceId)) singleParentGroups.set(edge.sourceId, []);
      singleParentGroups.get(edge.sourceId).push(edge.targetId);
    }

    return { childParents, coupleUnions, singleParentGroups, siblingEdges };
  }, [edges, layout.positions, personMap]);

  const highlightedNodes = useMemo(() => {
    if (!activeKinship || !activeKinship.pathNodeIds) return new Set();
    return new Set(activeKinship.pathNodeIds);
  }, [activeKinship]);

  const focusedStepNodes = useMemo(() => {
    if (
      activePathStepIndex == null ||
      !activeKinship?.path ||
      !activeKinship.path[activePathStepIndex]
    ) {
      return new Set();
    }
    const step = activeKinship.path[activePathStepIndex];
    return new Set([step.fromId, step.toId]);
  }, [activeKinship, activePathStepIndex]);

  const lcaNodes = useMemo(() => {
    if (!activeKinship || !activeKinship.commonAncestorIds) return new Set();
    return new Set(activeKinship.commonAncestorIds);
  }, [activeKinship]);

  const highlightedEdgeKeys = useMemo(() => {
    const keys = new Map();
    if (!activeKinship || !activeKinship.path) return keys;
    for (const step of activeKinship.path) {
      keys.set(`${step.fromId}->${step.toId}`, step);
      keys.set(`${step.toId}->${step.fromId}`, step);
    }
    return keys;
  }, [activeKinship]);

  // Immediate family set for selected person (when no trace is active)
  const immediateFamilyIds = useMemo(() => {
    const ids = new Set();
    if (!selectedPersonId) return ids;
    ids.add(selectedPersonId);
    for (const e of edges) {
      if (e.sourceId === selectedPersonId) ids.add(e.targetId);
      if (e.targetId === selectedPersonId) ids.add(e.sourceId);
    }
    return ids;
  }, [selectedPersonId, edges]);

  const fitView = useCallback(() => {
    if (!containerRef.current || persons.length === 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = (rect.width - 48) / layout.totalWidth;
    const scaleY = (rect.height - 64) / layout.totalHeight;
    const nextZoom = Math.min(1.0, Math.max(0.36, Math.min(scaleX, scaleY)));
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.max(16, (rect.width - layout.totalWidth * nextZoom) / 2),
      y: Math.max(16, (rect.height - layout.totalHeight * nextZoom) / 2),
    });
  }, [layout.totalWidth, layout.totalHeight, persons.length]);

  // Auto-fit once when tree populates from empty or on initial mount
  useEffect(() => {
    if (persons.length === 0) {
      didAutoFitRef.current = false;
      return;
    }
    if (!didAutoFitRef.current) {
      didAutoFitRef.current = true;
      requestAnimationFrame(() => fitView());
    }
  }, [persons.length, fitView]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e) => {
      if (persons.length === 0) return;
      if (e.ctrlKey || Math.abs(e.deltaY) > 0) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.07 : 0.93;
        setZoom((z) => Math.min(1.8, Math.max(0.3, Number((z * factor).toFixed(2)))));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [persons.length]);

  function handlePointerDown(e) {
    if (
      e.target.closest('.node-card') ||
      e.target.closest('.canvas-controls') ||
      e.target.closest('.canvas-jump-box') ||
      e.target.closest('.onboarding-card')
    ) {
      return;
    }
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  }

  function handlePointerMove(e) {
    if (!dragging) return;
    setPan({
      x: dragOrigin.current.panX + (e.clientX - dragOrigin.current.x),
      y: dragOrigin.current.panY + (e.clientY - dragOrigin.current.y),
    });
  }

  function handlePointerUp() {
    setDragging(false);
  }

  function focusOnPerson(personId) {
    onSelectPerson(personId);
    setJumpQuery('');
    const pos = layout.positions.get(personId);
    const rect = containerRef.current?.getBoundingClientRect();
    if (!pos || !rect) return;
    const targetZoom = Math.max(zoom, 0.78);
    setZoom(targetZoom);
    setPan({
      x: rect.width / 2 - pos.cx * targetZoom,
      y: rect.height / 2 - pos.cy * targetZoom,
    });
  }

  const jumpMatches = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    if (!q) return [];
    return persons
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          toUrduText(p.fullName, 'ur').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [jumpQuery, persons]);

  async function handleStarterSubmit(e) {
    e.preventDefault();
    setStarterTouched(true);
    if (!starterName.trim()) {
      setStarterError('Please enter your name or a founding ancestor’s name.');
      return;
    }
    setStarterError('');
    setStarterBusy(true);
    try {
      await onStartOwnTree({
        fullName: starterName.trim(),
        gender: starterGender,
        birthYear: starterBirth ? Number(starterBirth) : null,
        deathYear: null,
        notes: starterNotes.trim() || 'Tree starter (Me)',
        relationMode: 'ROOT',
        anchorPersonId: null,
        linkAnchorSpouseAsCoParent: true,
      });
      setStarterName('');
      setStarterBirth('');
      setStarterNotes('');
      setStarterTouched(false);
    } catch (ex) {
      setStarterError(ex.message || 'Could not start tree.');
    } finally {
      setStarterBusy(false);
    }
  }

  if (persons.length === 0) {
    return (
      <div ref={containerRef} className="family-canvas empty-onboarding-wrap" role="region" aria-label="Start your family tree">
        <section className="onboarding-card">
          <div className="onboarding-badge">
            <Sparkles size={15} aria-hidden="true" />
            <span>{t.onboardingBadge}</span>
          </div>
          <h2>{t.onboardingTitle}</h2>
          <p className="onboarding-desc">{t.onboardingDesc}</p>

          <form onSubmit={handleStarterSubmit} noValidate className="onboarding-form">
            <div className="form-group">
              <label htmlFor={starterNameId}>
                {t.onboardingNameLabel} <span aria-hidden="true" className="req">*</span>
              </label>
              <input
                id={starterNameId}
                type="text"
                required
                maxLength={120}
                autoComplete="name"
                placeholder={t.onboardingNamePlaceholder}
                value={starterName}
                aria-invalid={starterTouched && !starterName.trim() ? 'true' : undefined}
                onChange={(e) => {
                  setStarterName(e.target.value);
                  if (starterError && e.target.value.trim()) setStarterError('');
                }}
                onBlur={() => {
                  setStarterTouched(true);
                  if (!starterName.trim()) {
                    setStarterError(lang === 'ur' ? 'آغاز کے لیے نام درج کریں۔' : 'Please enter a name to begin.');
                  }
                }}
              />
              {starterError && (
                <div className="field-error" role="status">
                  <span aria-hidden="true">⚠</span> {starterError}
                </div>
              )}
            </div>

            <fieldset className="form-fieldset">
              <legend>{t.genderLabel}</legend>
              <div className="radio-row">
                {[
                  { value: 'MALE', label: t.genderMale },
                  { value: 'FEMALE', label: t.genderFemale },
                  { value: 'OTHER', label: t.genderOther },
                ].map((g) => (
                  <label key={g.value} className="radio-chip">
                    <input
                      type="radio"
                      name="starterGender"
                      value={g.value}
                      checked={starterGender === g.value}
                      onChange={() => setStarterGender(g.value)}
                    />
                    <span>{g.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="two-col-row">
              <div className="form-group">
                <label htmlFor={starterBirthId}>{t.birthYearOpt}</label>
                <input
                  id={starterBirthId}
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="e.g., 1998"
                  value={starterBirth}
                  onChange={(e) => setStarterBirth(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                />
              </div>
              <div className="form-group">
                <label htmlFor={starterNotesId}>{t.noteLocationOpt}</label>
                <input
                  id={starterNotesId}
                  type="text"
                  maxLength={120}
                  placeholder={t.noteLocationPlaceholder}
                  value={starterNotes}
                  onChange={(e) => setStarterNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="onboarding-actions">
              <button type="submit" className="btn-primary" disabled={starterBusy}>
                {starterBusy ? t.creatingCard : t.startMyTree}
              </button>
              <button type="button" className="btn-secondary" onClick={onOpenProjects}>
                {t.loadSavedImport(savedProjectsCount)}
              </button>
              <button type="button" className="btn-secondary" onClick={onLoadSample}>
                {t.loadFourGenSample}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  const hasActiveTrace = highlightedNodes.size > 1;

  function formatParentsSummary(personId) {
    const pSet = graphTopology.childParents.get(personId);
    if (!pSet || pSet.size === 0) return t.foundingNoParents;
    const names = Array.from(pSet)
      .map((id) => {
        const raw = personMap.get(id)?.fullName;
        if (!raw) return null;
        return toUrduText(raw, lang).split(' ')[0];
      })
      .filter(Boolean);
    if (names.length === 1) return t.oneParentLabel(names[0]);
    return t.ofParentsLabel(names);
  }

  return (
    <div
      ref={containerRef}
      className={`family-canvas ${dragging ? 'is-panning' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      role="region"
      aria-label="Interactive family tree graph"
    >
      {/* Quick Jump Search Overlay */}
      <div className="canvas-jump-box">
        <search className="jump-search">
          <SearchIcon size={14} aria-hidden="true" className="jump-ico" />
          <input
            type="search"
            aria-label={t.jumpPlaceholder}
            placeholder={t.jumpPlaceholder}
            value={jumpQuery}
            onChange={(e) => setJumpQuery(e.target.value)}
          />
        </search>
        {jumpMatches.length > 0 && (
          <ul className="jump-results">
            {jumpMatches.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => focusOnPerson(m.id)}>
                  <strong>{toUrduText(m.fullName, lang)}</strong>
                  <span>{t.genLabel(m.generation + 1)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="canvas-controls" role="toolbar" aria-label="Canvas zoom controls">
        <button
          type="button"
          className="ctrl-btn"
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.12).toFixed(2))))}
        >
          <ZoomOut size={16} aria-hidden="true" />
        </button>
        <input
          type="range"
          className="zoom-slider"
          aria-label="Canvas zoom level"
          min={30}
          max={180}
          step={2}
          value={Math.round(zoom * 100)}
          onChange={(e) => setZoom(Number(e.target.value) / 100)}
        />
        <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="ctrl-btn"
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.12).toFixed(2))))}
        >
          <ZoomIn size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ctrl-btn"
          title="Fit tree to screen"
          aria-label="Fit tree to screen"
          onClick={fitView}
        >
          <Maximize2 size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="canvas-legend" aria-hidden="true">
        <span><i className="leg-line leg-couple" /> {t.legendCouple}</span>
        <span><i className="leg-line leg-single" /> {t.legendSingle}</span>
        <span><i className="leg-line leg-spouse" /> {t.legendSpouse}</span>
        {hasActiveTrace && <span className="leg-trace"><i className="leg-line leg-path" /> {t.legendTrace}</span>}
      </div>

      <div
        className="canvas-stage"
        dir="ltr"
        style={{
          width: layout.totalWidth,
          height: layout.totalHeight,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
      >
        {layout.sortedGens.map((g, idx) => (
          <div
            key={g}
            className="generation-band"
            style={{
              top: PAD_Y + idx * (CARD_H + V_GAP) - 18,
              height: CARD_H + 36,
            }}
          >
            <span className="gen-label">{t.genLabel(g + 1)}</span>
          </div>
        ))}

        {/* Couple-Union & Single-Parent Orthogonal SVG Connectors */}
        <svg
          className="canvas-svg"
          width={layout.totalWidth}
          height={layout.totalHeight}
          aria-hidden="true"
        >
          {/* 1. Couple Unions + Shared Sibling Bus Bars */}
          {graphTopology.coupleUnions.map((u) => {
            const spouseTrace =
              highlightedEdgeKeys.get(`${u.leftId}->${u.rightId}`) ||
              highlightedEdgeKeys.get(`${u.rightId}->${u.leftId}`);

            const involvesSelected =
              !hasActiveTrace &&
              (u.leftId === selectedPersonId ||
                u.rightId === selectedPersonId ||
                u.sharedChildren.includes(selectedPersonId));
            const isHovered = hoveredUnionId === u.id;
            const isFocusUnion = involvesSelected || isHovered;

            const minChildX = u.sharedChildren.length
              ? Math.min(...u.sharedChildren.map((cid) => layout.positions.get(cid).cx))
              : u.hubX;
            const maxChildX = u.sharedChildren.length
              ? Math.max(...u.sharedChildren.map((cid) => layout.positions.get(cid).cx))
              : u.hubX;
            const busStartX = Math.min(u.hubX, minChildX);
            const busEndX = Math.max(u.hubX, maxChildX);

            const hasAnyTracedChild = u.sharedChildren.some(
              (cid) =>
                highlightedEdgeKeys.has(`${u.leftId}->${cid}`) ||
                highlightedEdgeKeys.has(`${u.rightId}->${cid}`)
            );

            const unionOpacity = hasActiveTrace
              ? spouseTrace || hasAnyTracedChild
                ? 1
                : 0.16
              : selectedPersonId && !isFocusUnion
              ? 0.42
              : 0.92;

            const strokeCol = isFocusUnion ? u.color : u.color;

            return (
              <g
                key={u.id}
                style={{ opacity: unionOpacity, transition: 'opacity 0.2s ease' }}
                onMouseEnter={() => setHoveredUnionId(u.id)}
                onMouseLeave={() => setHoveredUnionId(null)}
              >
                {/* Spouse horizontal/curved bar */}
                <path
                  d={
                    u.sameRow
                      ? `M ${u.x1} ${u.y1} L ${u.x2} ${u.y2}`
                      : `M ${u.x1} ${u.y1} Q ${u.hubX} ${u.hubY} ${u.x2} ${u.y2}`
                  }
                  fill="none"
                  stroke={spouseTrace ? 'var(--accent-path)' : '#e11d48'}
                  strokeWidth={spouseTrace ? 3.5 : isFocusUnion ? 2.8 : 2.1}
                />

                {/* Couple Children Trunk + Horizontal Bus Bar */}
                {u.sharedChildren.length > 0 && u.busY != null && (
                  <g>
                    {/* Vertical stem from ♥ union hub down to busY */}
                    <path
                      d={`M ${u.hubX} ${u.hubY + 8} L ${u.hubX} ${u.busY}`}
                      fill="none"
                      stroke={hasAnyTracedChild ? 'var(--accent-path)' : strokeCol}
                      strokeWidth={hasAnyTracedChild ? 3.2 : isFocusUnion ? 2.6 : 1.9}
                    />
                    {/* Horizontal sibling bus bar */}
                    {busEndX > busStartX && (
                      <path
                        d={`M ${busStartX} ${u.busY} L ${busEndX} ${u.busY}`}
                        fill="none"
                        stroke={hasAnyTracedChild ? 'var(--accent-path)' : strokeCol}
                        strokeWidth={hasAnyTracedChild ? 3.2 : isFocusUnion ? 2.6 : 1.9}
                      />
                    )}
                    {/* Individual vertical drops into each child card */}
                    {u.sharedChildren.map((cid) => {
                      const cPos = layout.positions.get(cid);
                      const traceStep =
                        highlightedEdgeKeys.get(`${u.leftId}->${cid}`) ||
                        highlightedEdgeKeys.get(`${u.rightId}->${cid}`);
                      const isTraced = Boolean(traceStep);
                      return (
                        <g key={`${u.id}-${cid}`}>
                          <path
                            d={`M ${cPos.cx} ${u.busY} L ${cPos.cx} ${cPos.y}`}
                            fill="none"
                            stroke={isTraced ? 'var(--accent-path)' : strokeCol}
                            strokeWidth={isTraced ? 3.4 : isFocusUnion ? 2.6 : 1.9}
                          />
                          {isTraced && traceStep && (
                            <g transform={`translate(${cPos.cx}, ${(u.busY + cPos.y) / 2})`}>
                              <rect x="-34" y="-10" width="68" height="20" rx="10" className="step-pill-bg" />
                              <text x="0" y="3.5" textAnchor="middle" className="step-pill-text">
                                {getStepDirectionLabel(traceStep.direction, t)}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* ♥ Couple Hub Badge */}
                <circle
                  cx={u.hubX}
                  cy={u.hubY}
                  r={isFocusUnion ? 10 : 8.5}
                  fill="var(--bg-surface)"
                  stroke={spouseTrace ? 'var(--accent-path)' : u.sharedChildren.length > 0 ? strokeCol : '#e11d48'}
                  strokeWidth={2}
                />
                <text x={u.hubX} y={u.hubY + 3.5} textAnchor="middle" className="spouse-heart">
                  ♥
                </text>
              </g>
            );
          })}

          {/* 2. Single-Parent Drops (for children with only 1 recorded parent or unlinked parents) */}
          {Array.from(graphTopology.singleParentGroups.entries()).map(([parentId, childIds]) => {
            const pPos = layout.positions.get(parentId);
            if (!pPos) return null;
            const parentBottom = pPos.y + CARD_H;
            const busY = parentBottom + 28;
            const xs = childIds.map((cid) => layout.positions.get(cid).cx);
            const busStart = Math.min(pPos.cx, ...xs);
            const busEnd = Math.max(pPos.cx, ...xs);

            const hasTraced = childIds.some((cid) => highlightedEdgeKeys.has(`${parentId}->${cid}`));
            const involvesSelected =
              !hasActiveTrace && (parentId === selectedPersonId || childIds.includes(selectedPersonId));
            const opacity = hasActiveTrace ? (hasTraced ? 1 : 0.16) : selectedPersonId && !involvesSelected ? 0.38 : 0.82;

            return (
              <g key={`single-${parentId}`} style={{ opacity }}>
                <path
                  d={`M ${pPos.cx} ${parentBottom} L ${pPos.cx} ${busY}`}
                  className={`edge-path edge-single-parent ${hasTraced ? 'is-path' : ''}`}
                />
                {busEnd > busStart && (
                  <path
                    d={`M ${busStart} ${busY} L ${busEnd} ${busY}`}
                    className={`edge-path edge-single-parent ${hasTraced ? 'is-path' : ''}`}
                  />
                )}
                {childIds.map((cid) => {
                  const cPos = layout.positions.get(cid);
                  const step = highlightedEdgeKeys.get(`${parentId}->${cid}`);
                  return (
                    <g key={`single-${parentId}-${cid}`}>
                      <path
                        d={`M ${cPos.cx} ${busY} L ${cPos.cx} ${cPos.y}`}
                        className={`edge-path edge-single-parent ${step ? 'is-path' : ''}`}
                      />
                      {step && (
                        <g transform={`translate(${cPos.cx}, ${(busY + cPos.y) / 2})`}>
                          <rect x="-34" y="-10" width="68" height="20" rx="10" className="step-pill-bg" />
                          <text x="0" y="3.5" textAnchor="middle" className="step-pill-text">
                            {getStepDirectionLabel(step.direction, t)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* 3. Explicit Sibling Links (without shared parents) */}
          {graphTopology.siblingEdges.map((edge) => {
            const p1 = layout.positions.get(edge.sourceId);
            const p2 = layout.positions.get(edge.targetId);
            if (!p1 || !p2) return null;
            const isPath = highlightedEdgeKeys.has(`${edge.sourceId}->${edge.targetId}`);
            const x1 = p1.cx;
            const y1 = p1.y + CARD_H;
            const x2 = p2.cx;
            const y2 = p2.y + CARD_H;
            const midX = (x1 + x2) / 2;
            const arcY = Math.max(y1, y2) + 26;
            return (
              <path
                key={edge.id}
                d={`M ${x1} ${y1} Q ${midX} ${arcY} ${x2} ${y2}`}
                className={`edge-path edge-sibling ${isPath ? 'is-path' : hasActiveTrace ? 'is-dimmed' : ''}`}
              />
            );
          })}
        </svg>

        {persons.map((person) => {
          const pos = layout.positions.get(person.id);
          if (!pos) return null;

          const isSelected = person.id === selectedPersonId;
          const isMe = person.id === myPersonId;
          const isOnPath = highlightedNodes.has(person.id);
          const isFocusedStep = focusedStepNodes.has(person.id);
          const isLca = lcaNodes.has(person.id);
          const isImmediate = immediateFamilyIds.has(person.id);
          const isDimmed = hasActiveTrace ? !isOnPath : Boolean(selectedPersonId && !isImmediate);
          const parentsText = formatParentsSummary(person.id);
          const isSingleParent = graphTopology.childParents.get(person.id)?.size === 1;
          const displayName = toUrduText(person.fullName, lang);

          return (
            <article
              key={person.id}
              className={`node-card gender-${person.gender.toLowerCase()} ${isSelected ? 'is-selected' : ''} ${isOnPath ? 'is-on-path' : ''} ${isFocusedStep ? 'is-step-active' : ''} ${isLca ? 'is-lca' : ''} ${isDimmed ? 'is-soft-dimmed' : ''}`}
              style={{ left: pos.x, top: pos.y, width: CARD_W, height: CARD_H }}
              onClick={() => onSelectPerson(person.id)}
            >
              <div className="node-main">
                <div className="node-avatar" aria-hidden="true">
                  {getInitials(person.fullName, lang)}
                </div>
                <div className="node-info">
                  <button
                    type="button"
                    className="node-name-btn"
                    title={displayName}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPerson(person.id);
                    }}
                  >
                    {displayName}
                  </button>
                  <div className="node-meta">
                    <span>{formatLifeSpan(person.birthYear, person.deathYear, t) || t.genLabel(person.generation + 1)}</span>
                  </div>
                  <div className={`node-parents-line ${isSingleParent ? 'is-incomplete' : ''}`} title={parentsText}>
                    {parentsText}
                  </div>
                </div>
              </div>

              {isMe && (
                <span className="me-badge" title={t.youMePill}>
                  <UserCheck size={11} aria-hidden="true" /> {t.meShort}
                </span>
              )}

              {isLca && (
                <span className="lca-badge" title={t.lcaLabel}>
                  <Crown size={12} aria-hidden="true" /> {t.lcaShort}
                </span>
              )}

              {isSelected && (
                <div className="node-quick-actions" role="group" aria-label={displayName}>
                  <button
                    type="button"
                    className="quick-chip"
                    title={t.quickEdit}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditPerson(person);
                    }}
                  >
                    <Pencil size={11} aria-hidden="true" /> {t.quickEdit}
                  </button>
                  <button
                    type="button"
                    className="quick-chip"
                    title={t.quickChild}
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickAdd(person.id, 'CHILD_OF');
                    }}
                  >
                    <Plus size={11} aria-hidden="true" /> {t.quickChild}
                  </button>
                  <button
                    type="button"
                    className="quick-chip"
                    title={t.quickSpouse}
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickAdd(person.id, 'SPOUSE_OF');
                    }}
                  >
                    <Heart size={11} aria-hidden="true" /> {t.quickSpouse}
                  </button>
                  <button
                    type="button"
                    className="quick-chip"
                    title={t.quickParent}
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickAdd(person.id, 'PARENT_OF');
                    }}
                  >
                    <GitBranch size={11} aria-hidden="true" /> {t.quickParent}
                  </button>
                  <button
                    type="button"
                    className="quick-chip"
                    title={t.quickTrace}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetCompareTarget(person.id);
                    }}
                  >
                    {t.quickTrace}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
