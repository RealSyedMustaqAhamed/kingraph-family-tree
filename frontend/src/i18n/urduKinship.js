import { toUrduText } from './urduNames.js';

/**
 * Translates backend English KinshipResult titles, categories, lineages, and explanations
 * into authentic, culturally accurate Urdu kinship terms (distinguishing Dada/Nana,
 * Dadi/Nani, Pota/Nawasa, Chacha/Mamoo, Phuphi/Khala, Chachazad/Mamoozad, etc.).
 */

const EXACT_URDU_MAP = {
  Self: 'خود (آپ)',
  Father: 'والد',
  Mother: 'والدہ',
  Parent: 'والد / والدہ',
  Son: 'بیٹا',
  Daughter: 'بیٹی',
  Child: 'اولاد',
  Husband: 'شوہر',
  Wife: 'بیوی',
  Spouse: 'شریکِ حیات',
  Brother: 'بھائی',
  Sister: 'بہن',
  Sibling: 'بہن / بھائی',
  'Half-Brother': 'سوتیلا بھائی (جزوی)',
  'Half-Sister': 'سوتیلی بہن (جزوی)',
  'Half-Sibling': 'سوتیلا بہن/بھائی',
  'Father-in-law': 'سسر',
  'Mother-in-law': 'ساس',
  'Parent-in-law': 'سسر / ساس',
  'Son-in-law': 'داماد',
  'Daughter-in-law': 'بہو',
  'Child-in-law': 'داماد / بہو',
  'Brother-in-law': 'بہنوئی / سالا / دیور',
  'Sister-in-law': 'بھابھی / سالی / نند',
  'Sibling-in-law': 'سسرالی بھائی/بہن',
  'Co-brother-in-law': 'ہم زلف / ہم سسرالی',
  'Co-sister-in-law': 'دیورانی / جٹھانی / ہم سسرالی',
  'Co-parent-in-law': 'سمڈھی / سمڈھن',
  'Uncle-in-law': 'سسرالی چچا / ماموں / پھوپھا',
  'Aunt-in-law': 'سسرالی پھوپھی / خالہ / ممانی',
  'Nephew-in-law': 'بھتیجا / بھانجا داماد',
  'Niece-in-law': 'بھتیجی / بھانجی بہو',
  'Grandfather-in-law': 'سسرالی دادا / نانا',
  'Grandmother-in-law': 'سسرالی دادی / نانی',
  'Grandson-in-law': 'نواسی / پوتی کا شوہر',
  'Granddaughter-in-law': 'پوتے / نواسے کی بیوی',
  'Step-father': 'سوتیلے والد',
  'Step-mother': 'سوتیلی والدہ',
  'Step-parent': 'سوتیلے والد/والدہ',
  'Step-son': 'سوتیلا بیٹا',
  'Step-daughter': 'سوتیلی بیٹی',
  'Step-child': 'سوتیلی اولاد',
  'Step-brother': 'سوتیلا بھائی',
  'Step-sister': 'سوتیلی بہن',
  'Step-sibling': 'سوتیلا بہن/بھائی',
  'Step-grandfather': 'سوتیلا دادا / نانا',
  'Step-grandmother': 'سوتیلا دادی / نانی',
  'Step-grandson': 'سوتیلا پوتا / نواسا',
  'Step-granddaughter': 'سوتیلی پوتی / نواسی',
  Unrelated: 'کوئی خاندانی رشتہ نہیں',
};

const LINEAGE_URDU_MAP = {
  Self: 'ذاتی',
  'Direct Paternal Line': 'سلسلۂ پدری (والد کی طرف سے)',
  'Direct Maternal Line (mtDNA)': 'سلسلۂ مادری (ماں کی طرف سے · mtDNA)',
  'Paternal Line': 'پدری شاخ (والد کی جانب)',
  'Maternal Line (mtDNA)': 'مادری شاخ (والدہ کی جانب · mtDNA)',
  'Paternal Side': 'ددیال (والد کی طرف)',
  'Maternal Side': 'ننھیال (والدہ کی طرف)',
  'Shared Parentage': 'مشترکہ والدین',
  Bilateral: 'دو طرفہ خاندانی تعلق',
  Affinity: 'ازدواجی رشتہ',
  'Affinity / Step': 'سسرالی / سوتیلا رشتہ',
  'Consanguineous Spouse': 'خونی و ازدواجی رشتہ',
  'Explicit Sibling Branch': 'برادرانہ شاخ',
  None: 'کوئی نہیں',
};

export function translateLineageSide(lineageSide, lang) {
  if (lang !== 'ur' || !lineageSide) return lineageSide;
  return LINEAGE_URDU_MAP[lineageSide] || lineageSide;
}

function getPersonGenderFromMap(personMap, id) {
  return personMap?.get(id)?.gender || 'OTHER';
}

function translateSingleBloodTitle(title, lineageSide, path, personMap) {
  const isPaternal = lineageSide?.includes('Paternal');
  const isMaternal = lineageSide?.includes('Maternal');

  if (title === 'Grandfather') {
    if (isPaternal) return 'دادا';
    if (isMaternal) return 'نانا';
    return 'دادا / نانا';
  }
  if (title === 'Grandmother') {
    if (isPaternal) return 'دادی';
    if (isMaternal) return 'نانی';
    return 'دادی / نانی';
  }
  if (title.endsWith('Grandfather')) {
    const greats = (title.match(/Great-/g) || []).length;
    const prefix = 'پر'.repeat(greats);
    return isPaternal ? `${prefix}دادا` : isMaternal ? `${prefix}نانا` : `${prefix}دادا / نانا`;
  }
  if (title.endsWith('Grandmother')) {
    const greats = (title.match(/Great-/g) || []).length;
    const prefix = 'پر'.repeat(greats);
    return isPaternal ? `${prefix}دادی` : isMaternal ? `${prefix}نانی` : `${prefix}دادی / نانی`;
  }

  if (title === 'Grandson') {
    if (isPaternal) return 'پوتا';
    if (isMaternal) return 'نواسا';
    return 'پوتا / نواسا';
  }
  if (title === 'Granddaughter') {
    if (isPaternal) return 'پوتی';
    if (isMaternal) return 'نواسی';
    return 'پوتی / نواسی';
  }
  if (title.endsWith('Grandson')) {
    const greats = (title.match(/Great-/g) || []).length;
    const prefix = 'پر'.repeat(greats);
    return isPaternal ? `${prefix}پوتا` : isMaternal ? `${prefix}نواسا` : `${prefix}پوتا / نواسا`;
  }
  if (title.endsWith('Granddaughter')) {
    const greats = (title.match(/Great-/g) || []).length;
    const prefix = 'پر'.repeat(greats);
    return isPaternal ? `${prefix}پوتی` : isMaternal ? `${prefix}نواسی` : `${prefix}پوتی / نواسی`;
  }

  if (title === 'Uncle' || title === 'Half-Uncle') {
    const half = title.startsWith('Half-') ? ' (جزوی)' : '';
    if (isPaternal) return `چچا / تایا${half}`;
    if (isMaternal) return `ماموں${half}`;
    return `چچا / ماموں${half}`;
  }
  if (title === 'Aunt' || title === 'Half-Aunt') {
    const half = title.startsWith('Half-') ? ' (جزوی)' : '';
    if (isPaternal) return `پھوپھی${half}`;
    if (isMaternal) return `خالہ${half}`;
    return `پھوپھی / خالہ${half}`;
  }
  if (title.endsWith('Uncle')) {
    const greats = (title.match(/Great-/g) || []).length;
    const base = isPaternal ? 'دادا چچا / تایا' : isMaternal ? 'نانا ماموں' : 'بزرگ چچا / ماموں';
    return greats > 1 ? `${base} (درجہ ${greats})` : base;
  }
  if (title.endsWith('Aunt')) {
    const greats = (title.match(/Great-/g) || []).length;
    const base = isPaternal ? 'دادی پھوپھی' : isMaternal ? 'نانی خالہ' : 'بزرگ پھوپھی / خالہ';
    return greats > 1 ? `${base} (درجہ ${greats})` : base;
  }

  // Nephew / Niece: check sibling gender along path
  if (title === 'Nephew' || title === 'Niece' || title.startsWith('Half-Nephew') || title.startsWith('Half-Niece')) {
    const isFemaleTarget = title.includes('Niece');
    let sibGender = 'OTHER';
    if (path && path.length >= 2) {
      // If via PARENT -> CHILD -> CHILD (sibling is path[1].toId), or SIBLING -> CHILD (sibling is path[0].toId)
      const sibStep = path.find((s) => s.direction === 'SIBLING') || path.find((s) => s.direction === 'CHILD');
      if (sibStep) sibGender = getPersonGenderFromMap(personMap, sibStep.toId);
    }
    if (sibGender === 'MALE') return isFemaleTarget ? 'بھتیجی' : 'بھتیجا';
    if (sibGender === 'FEMALE') return isFemaleTarget ? 'بھانجی' : 'بھانجا';
    return isFemaleTarget ? 'بھتیجی / بھانجی' : 'بھتیجا / بھانجا';
  }
  if (title.includes('Grand-nephew') || title.includes('Grand-niece')) {
    return title.includes('niece') ? 'پوتی / نواسی (بھتیجی/بھانجی نسل)' : 'پوتا / نواسا (بھتیجا/بھانجا نسل)';
  }

  // Cousins: e.g. "1st Cousin", "2nd Cousin Once Removed", "Half 1st Cousin"
  const cousinMatch = title.match(/^(Half )?(\d+)(?:st|nd|rd|th) Cousin(?: (Once|Twice|\d+ Times) Removed)?$/);
  if (cousinMatch) {
    const isHalf = Boolean(cousinMatch[1]);
    const degree = Number(cousinMatch[2]);
    const removedRaw = cousinMatch[3];

    let specificFirstCousin = null;
    if (degree === 1 && !removedRaw && path && path.length >= 4 && personMap) {
      // path: [from -> parent -> grandparent -> parentSibling -> cousin]
      const upSteps = path.filter((s) => s.direction === 'PARENT');
      const downSteps = path.filter((s) => s.direction === 'CHILD');
      if (upSteps.length >= 1 && downSteps.length >= 1) {
        const myParentGender = getPersonGenderFromMap(personMap, upSteps[0].toId);
        const otherParentGender = getPersonGenderFromMap(personMap, downSteps[0].toId);
        if (myParentGender === 'MALE' && otherParentGender === 'MALE') specificFirstCousin = 'چچازاد کزن';
        else if (myParentGender === 'MALE' && otherParentGender === 'FEMALE') specificFirstCousin = 'پھوپھی زاد کزن';
        else if (myParentGender === 'FEMALE' && otherParentGender === 'MALE') specificFirstCousin = 'ماموں زاد کزن';
        else if (myParentGender === 'FEMALE' && otherParentGender === 'FEMALE') specificFirstCousin = 'خالہ زاد کزن';
      }
    }

    const degreeLabel = specificFirstCousin || `درجہ ${degree} کزن`;
    let removedText = '';
    if (removedRaw === 'Once') removedText = ' (1 نسل فرق)';
    else if (removedRaw === 'Twice') removedText = ' (2 نسلیں فرق)';
    else if (removedRaw) {
      const n = removedRaw.split(' ')[0];
      removedText = ` (${n} نسلیں فرق)`;
    }
    return `${isHalf ? 'جزوی ' : ''}${degreeLabel}${removedText}`;
  }

  return null;
}

export function translateRelationshipTitle(title, lineageSide, path, personMap, lang) {
  if (lang !== 'ur' || !title) return title;
  if (EXACT_URDU_MAP[title]) return EXACT_URDU_MAP[title];

  const singleBlood = translateSingleBloodTitle(title, lineageSide, path, personMap);
  if (singleBlood) return singleBlood;

  // Compound affinity titles like "Wife's 1st Cousin" or "Step-daughter's Step-daughter"
  if (title.includes("'s ") || title.includes("' ")) {
    const parts = title.split(/'s |' /);
    const translatedParts = parts.map((part) => {
      const p = part.trim();
      return (
        EXACT_URDU_MAP[p] ||
        translateSingleBloodTitle(p, null, null, personMap) ||
        p
      );
    });
    return translatedParts.join(' ← ');
  }

  const extMatch = title.match(/^Extended Relative \((\d+) hops\)$/);
  if (extMatch) {
    return `دور کا خونی رشتہ (${extMatch[1]} مراحل)`;
  }

  return title;
}

export function buildUrduExplanation(rel, translatedTitle, personMap) {
  if (!rel) return '';
  const fromDisplay = toUrduText(rel.fromName, 'ur');
  const toDisplay = toUrduText(rel.toName, 'ur');
  if (rel.category === 'SELF') {
    return `${fromDisplay} منتخب شدہ فرد ہیں۔`;
  }
  if (rel.category === 'UNRELATED') {
    return `${fromDisplay} اور ${toDisplay} کے درمیان فی الحال کوئی خاندانی ربط موجود نہیں ہے۔`;
  }
  const dna =
    rel.geneticSimilarityPct > 0
      ? ` (مشترکہ جینیاتی نسبت: ${Number(rel.geneticSimilarityPct.toFixed(2))}%)`
      : ' (ازدواجی / سسرالی نسبت)';

  const lcaText =
    rel.commonAncestorNames?.length > 0
      ? ` — مشترک جدِ امجد: ${rel.commonAncestorNames.map((n) => toUrduText(n, 'ur')).join(' اور ')}`
      : '';

  const stepsCount = rel.hopDistance >= 0 ? `، فاصلہ: ${rel.hopDistance} مراحل` : '';
  return `${toDisplay}، ${fromDisplay} کے/کی «${translatedTitle}» ہیں${dna}${stepsCount}${lcaText}۔`;
}
