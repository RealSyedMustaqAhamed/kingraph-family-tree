import { formatInitials } from '../i18n/urduNames';

export const CATEGORY_META = {
  SELF: { labelKey: 'catSelf', glyph: '●', tone: 'neutral' },
  IMMEDIATE: { labelKey: 'catImmediate', glyph: '★', tone: 'emerald' },
  ANCESTOR: { labelKey: 'catAncestor', glyph: '↑', tone: 'amber' },
  DESCENDANT: { labelKey: 'catDescendant', glyph: '↓', tone: 'sky' },
  EXTENDED_BLOOD: { labelKey: 'catExtended', glyph: '◈', tone: 'indigo' },
  FAR_COUSIN: { labelKey: 'catFarCousin', glyph: '❖', tone: 'violet' },
  IN_LAW: { labelKey: 'catInLaw', glyph: '∞', tone: 'rose' },
  STEP_OR_AFFINITY: { labelKey: 'catAffinity', glyph: '◇', tone: 'teal' },
  UNRELATED: { labelKey: 'catUnrelated', glyph: '○', tone: 'muted' },
};

export const STEP_DIRECTION_LABEL = {
  PARENT: '↑ Parent',
  CHILD: '↓ Child',
  SPOUSE: '♥ Spouse',
  SIBLING: '⇄ Sibling',
};

export function getStepDirectionLabel(dir, t) {
  if (!t) return STEP_DIRECTION_LABEL[dir] || dir;
  if (dir === 'PARENT') return t.dirParent;
  if (dir === 'CHILD') return t.dirChild;
  if (dir === 'SPOUSE') return t.dirSpouse;
  if (dir === 'SIBLING') return t.dirSibling;
  return dir;
}

export function getCategoryMeta(category, t) {
  const base = CATEGORY_META[category] || CATEGORY_META.UNRELATED;
  return {
    ...base,
    label: t ? t[base.labelKey] : base.labelKey,
  };
}

export function formatLifeSpan(birthYear, deathYear, t) {
  if (!birthYear && !deathYear) return '';
  if (birthYear && deathYear) return `${birthYear} – ${deathYear}`;
  const bPrefix = t?.birthShort || 'b.';
  const dPrefix = t?.deathShort || 'd.';
  if (birthYear) return `${bPrefix} ${birthYear}`;
  return `${dPrefix} ${deathYear}`;
}

export function formatGeneticPct(pct, t) {
  if (!pct || pct <= 0) return t ? t.affinityDna : '0% (Affinity)';
  const unit = t ? t.dnaUnit : 'DNA';
  if (pct >= 1) return `${Number(pct.toFixed(2))}% ${unit}`;
  return `${Number(pct.toFixed(4))}% ${unit}`;
}

export function getInitials(name = '', lang = 'en') {
  return formatInitials(name, lang);
}
