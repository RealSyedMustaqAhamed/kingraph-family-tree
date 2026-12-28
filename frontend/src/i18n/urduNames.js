// Pure display-time Urdu transliteration & dictionary mapping.
// Stored database values stay untouched so switching EN <-> اردو is instant and lossless.

const HAS_URDU_SCRIPT = /[\u0600-\u06FF]/;

// Longer multi-word phrases matched first (case-insensitive)
const PHRASE_MAP = [
  ['auto-backup before', 'خودکار بیک اپ از'],
  ['reset demo tree', 'نمونہ شجرہ بحال کریں'],
  ['import json', 'JSON فائل درآمد'],
  ['clear tree', 'شجرہ خالی کریں'],
  ['load project', 'پروجیکٹ لوڈ کریں'],
  ['maternal grandfather', 'نانا جان'],
  ['paternal grandfather', 'دادا جان'],
  ['maternal grandmother', 'نانی جان'],
  ['paternal grandmother', 'دادی جان'],
  ['(edit name)', '(نام درج کریں)'],
  ['bi bi', 'بی بی'],
];

// Word-level dictionary for common South Asian & international names
const WORD_MAP = {
  // Common Muslim / Urdu / South Asian names & honorifics
  fatima: 'فاطمہ',
  fathima: 'فاطمہ',
  bibi: 'بی بی',
  saheb: 'صاحب',
  sahib: 'صاحب',
  ibrahim: 'ابراہیم',
  begum: 'بیگم',
  banu: 'بانو',
  ismail: 'اسماعیل',
  pasha: 'پاشا',
  ayesha: 'عائشہ',
  aisha: 'عائشہ',
  ahmed: 'احمد',
  ahmad: 'احمد',
  syed: 'سید',
  sayed: 'سید',
  rizwan: 'رضوان',
  mohammed: 'محمد',
  mohammad: 'محمد',
  muhammad: 'محمد',
  akram: 'اکرم',
  ullah: 'اللہ',
  noor: 'نور',
  zeenat: 'زینت',
  siddiq: 'صدیق',
  siddique: 'صدیق',
  siddiqi: 'صدیقی',
  khalil: 'خلیل',
  abu: 'ابو',
  bakar: 'بکر',
  bakr: 'بکر',
  junaid: 'جنید',
  yasmin: 'یاسمین',
  farooq: 'فاروق',
  faruq: 'فاروق',
  javed: 'جاوید',
  anas: 'انس',
  anwar: 'انور',

  // Additional common Muslim / Indian names & demo tree names
  narayana: 'نارائن',
  rao: 'راؤ',
  saraswati: 'سرسوتی',
  rajesh: 'راجیش',
  lakshmi: 'لکشمی',
  kavita: 'کویتا',
  suresh: 'سریش',
  iyer: 'ایئر',
  rohan: 'روہن',
  neha: 'نیہا',
  vikram: 'وکرم',
  ananya: 'اننیا',
  meera: 'میرا',
  arjun: 'ارجن',
  priya: 'پریا',
  dev: 'دیو',
  kabir: 'کبیر',
  tara: 'تارا',
  aarav: 'آرو',
  diya: 'دیا',
  sharma: 'شرما',
  kulkarni: 'کلکرنی',
  reddy: 'ریڈی',
  verma: 'ورما',
  patel: 'پٹیل',
  khan: 'خان',
  ali: 'علی',
  hussain: 'حسین',
  husain: 'حسین',
  hassan: 'حسن',
  hasan: 'حسن',
  zaid: 'زید',
  umar: 'عمر',
  omar: 'عمر',
  usman: 'عثمان',
  salman: 'سلمان',
  imran: 'عمران',
  kamran: 'کامران',
  tariq: 'طارق',
  bilal: 'بلال',
  hamza: 'حمزہ',
  amina: 'آمنہ',
  ameena: 'آمنہ',
  maryam: 'مریم',
  mariam: 'مریم',
  zainab: 'زینب',
  khadija: 'خدیجہ',
  hira: 'حرا',
  sana: 'ثناء',
  sara: 'سارہ',
  yusuf: 'یوسف',
  yousuf: 'یوسف',
  ahsan: 'احسن',
  faisal: 'فیصل',
  irfan: 'عرفان',
  adnan: 'عدنان',
  danish: 'دانش',
  saad: 'سعد',
  farhan: 'فرحان',
  shoaib: 'شعیب',
  bushra: 'بشریٰ',
  farah: 'فرح',
  nida: 'ندا',
  iqra: 'اقرا',
  sadia: 'سعدیہ',

  // Common project / note words
  me: 'میں',
  family: 'خاندان',
  tree: 'شجرہ',
  alpha: 'الفا',
  restored: 'بحال شدہ',
  previous: 'پچھلا',
  member: 'فرد',
  members: 'افراد',
  project: 'پروجیکٹ',
  generation: 'نسل',
  default: 'بنیادی',
  demo: 'نمونہ',
  root: 'بنیاد',
  and: 'اور',
};

const DIGRAPHS = [
  ['sh', 'ش'],
  ['kh', 'خ'],
  ['gh', 'غ'],
  ['ch', 'چ'],
  ['zh', 'ژ'],
  ['th', 'تھ'],
  ['ph', 'ف'],
  ['dh', 'دھ'],
  ['bh', 'بھ'],
  ['ng', 'نگ'],
  ['aa', 'ا'],
  ['ee', 'ی'],
  ['ii', 'ی'],
  ['oo', 'و'],
  ['uu', 'و'],
  ['ai', 'ی'],
  ['ay', 'ے'],
  ['au', 'و'],
  ['aw', 'و'],
];

const CHAR_MAP = {
  b: 'ب',
  c: 'ک',
  d: 'د',
  f: 'ف',
  g: 'گ',
  h: 'ہ',
  j: 'ج',
  k: 'ک',
  l: 'ل',
  m: 'م',
  n: 'ن',
  p: 'پ',
  q: 'ق',
  r: 'ر',
  s: 'س',
  t: 'ت',
  v: 'و',
  w: 'و',
  x: 'کس',
  y: 'ی',
  z: 'ز',
};

function transliterateWord(word) {
  if (!word) return '';
  if (HAS_URDU_SCRIPT.test(word)) return word;

  // Separate leading/trailing punctuation so tokens like "Ja..." match cleanly
  const match = word.match(/^([^A-Za-z0-9]*)([A-Za-z0-9-]+)([^A-Za-z0-9]*)$/);
  if (!match) return word;
  const [, prefix, core, suffix] = match;
  if (/^\d+$/.test(core)) return word;

  const lower = core.toLowerCase();
  if (WORD_MAP[lower]) {
    return `${prefix}${WORD_MAP[lower]}${suffix}`;
  }

  // Handle hyphenated words part by part
  if (core.includes('-')) {
    const parts = core.split('-').map((p) => transliterateWord(p));
    return `${prefix}${parts.join('-')}${suffix}`;
  }

  let out = '';
  let i = 0;
  while (i < lower.length) {
    const two = lower.slice(i, i + 2);
    const dg = DIGRAPHS.find(([k]) => k === two);
    if (dg) {
      if (i === 0 && two === 'aa') {
        out += 'آ';
      } else {
        out += dg[1];
      }
      i += 2;
      continue;
    }

    const ch = lower[i];
    const isStart = i === 0;
    const isEnd = i === lower.length - 1;

    if (CHAR_MAP[ch]) {
      // Soft 'c' before e/i/y
      if (ch === 'c' && 'eiy'.includes(lower[i + 1] || '')) {
        out += 'س';
      } else {
        out += CHAR_MAP[ch];
      }
    } else if (ch === 'a') {
      if (isStart) out += 'ا';
      else if (isEnd) out += 'ا';
    } else if (ch === 'e' || ch === 'i') {
      if (isStart) out += 'ا';
      else if (isEnd) out += ch === 'e' ? 'ے' : 'ی';
      else if (ch === 'i') out += 'ی';
    } else if (ch === 'o' || ch === 'u') {
      if (isStart) out += 'او';
      else out += 'و';
    } else {
      out += ch;
    }
    i += 1;
  }

  return `${prefix}${out || core}${suffix}`;
}

/**
 * Converts a Latin person name, project name, or short note into Urdu script when `lang === 'ur'`.
 * When `lang !== 'ur'` or if the string already contains Urdu/Arabic script, returns it unchanged.
 */
export function toUrduText(text, lang = 'en') {
  if (!text || lang !== 'ur') return text || '';
  if (HAS_URDU_SCRIPT.test(text)) return text;

  let working = String(text);

  // Replace known multi-word phrases first, leaving remaining segments for word transliteration
  for (const [eng, ur] of PHRASE_MAP) {
    const escaped = eng.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    working = working.replace(regex, ur);
  }

  // Tokenize by whitespace while preserving spaces
  return working
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? part : transliterateWord(part)))
    .join('');
}

/**
 * Produces a clean badge/monogram for person avatars.
 * For English: 2 uppercase initials (e.g. "FB").
 * For Urdu: avoids splitting Urdu ligatures awkwardly — uses the first short token (up to 4 chars) or first letter + dotless monogram.
 */
export function formatInitials(name = '', lang = 'en') {
  if (!name || !name.trim()) return '؟';
  if (lang === 'ur') {
    const urduName = toUrduText(name, 'ur').replace(/[().…]/g, '').trim();
    const parts = urduName.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '؟';
    if (parts[0].length <= 4) return parts[0];
    return Array.from(parts[0])[0] || '؟';
  }
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
