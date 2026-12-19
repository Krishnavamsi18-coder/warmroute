/** Deterministic fallbacks for the AI agents (AI_ENABLED=false). */

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
export function normalizeDigits(s: string): string {
  return s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
}

const HINDI_NUMBER_WORDS: Record<string, number> = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, no: 0, zero: 0, koi: 0,
};

const BED = /(bistar|bistare|bister|beds?|bed|बिस्तर|बेड|palang|खाट|khaat|jagah|जगह)/;
const BLANKET = /(kambal|kambl|blankets?|कंबल|कम्बल|razai|रजाई)/;
const FREE = /(khali|khaali|free|empty|vacant|available|खाली|बचे?\s*हैं|bache|baaki|बाकी)/;
const FULL = /(bhara|bhar\s*gaya|full|भरा|भर\s*गया|फुल|no\s+(beds?|space)|jagah\s+nahi|जगह\s+नहीं)/;
const OCCUPIED = /(occupied|bhare|filled|भरे|sote|so\s*rahe|सो\s*रहे|log\s+hain|लोग\s+हैं)/;

function tokens(text: string) {
  return normalizeDigits(text.toLowerCase())
    .replace(/[,.;!?।]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function numberAt(tok: string): number | null {
  if (/^\d+$/.test(tok)) return parseInt(tok, 10);
  return tok in HINDI_NUMBER_WORDS ? HINDI_NUMBER_WORDS[tok] : null;
}

export interface ShelterParse {
  bedsOccupied?: number;
  bedsFree?: number;
  blanketsInStock?: number;
  markFull?: boolean;
  note: string;
}

/** "aaj 12 bistar khali hain, 30 kambal bache" → { bedsFree: 12, blanketsInStock: 30 } */
export function parseShelterUpdate(text: string): ShelterParse {
  const t = tokens(text);
  const out: ShelterParse = { note: text.trim().slice(0, 280) };
  const window = (i: number, re: RegExp, span = 3) =>
    t.slice(Math.max(0, i - span), i + span + 1).some((w) => re.test(w)) ||
    re.test(t.slice(Math.max(0, i - span), i + span + 1).join(' '));

  for (let i = 0; i < t.length; i++) {
    const n = numberAt(t[i]);
    if (n === null) continue;
    const near = t.slice(i + 1, i + 4).join(' ') + ' ' + t.slice(Math.max(0, i - 2), i).join(' ');
    if (BLANKET.test(near) && out.blanketsInStock === undefined) {
      out.blanketsInStock = n;
    } else if (BED.test(near) || window(i, FREE) || window(i, OCCUPIED)) {
      if (window(i, OCCUPIED) && !window(i, FREE)) {
        if (out.bedsOccupied === undefined) out.bedsOccupied = n;
      } else if (out.bedsFree === undefined) {
        out.bedsFree = n;
      }
    }
  }
  const joined = t.join(' ');
  if (FULL.test(joined) && out.bedsFree === undefined) {
    out.markFull = true;
    out.bedsFree = 0;
  }
  return out;
}

const NOT_RESPONDING = [
  'hil nahi raha', 'hil nahin raha', 'hilta nahi', 'behosh', 'behoshi', 'saans nahi', 'jawab nahi de raha', 'nahi uth raha',
  'हिल नहीं', 'बेहोश', 'सांस नहीं', 'साँस नहीं', 'जवाब नहीं', 'नहीं उठ',
  'not moving', 'unconscious', 'not responding', 'not breathing', 'unresponsive', "won't wake", 'not waking', 'collapsed',
];
const TRIAGE_KEYWORDS: Record<string, string[]> = {
  child: ['bachcha', 'bachche', 'baccha', 'bacche', 'bachi', 'child', 'kid', 'baby', 'infant', 'बच्चा', 'बच्चे', 'बच्ची', 'शिशु'],
  woman: ['aurat', 'mahila', 'woman', 'women', 'lady', 'girl', 'ladki', 'औरत', 'महिला', 'लड़की'],
  elderly: ['buzurg', 'budha', 'boodha', 'budhi', 'old man', 'old woman', 'elderly', 'aged', 'बुज़ुर्ग', 'बुजुर्ग', 'बूढ़ा', 'बूढ़ी'],
  disability: ['wheelchair', 'disabled', 'viklang', 'divyang', 'blind', 'andha', 'langda', 'विकलांग', 'दिव्यांग'],
  unwell: ['bimar', 'beemar', 'bukhar', 'khansi', 'sick', 'ill', 'fever', 'cough', 'injured', 'chot', 'zakhmi', 'बीमार', 'बुखार', 'खांसी', 'चोट', 'घायल'],
  no_blanket: ['bina kambal', 'kambal nahi', 'no blanket', 'without blanket', 'shivering', 'kaanp', 'kanp', 'कंबल नहीं', 'बिना कंबल', 'कांप'],
};

export interface TriageResult {
  needs: string[];
  notResponding: boolean;
  peopleCount?: number;
}

/** Report Triage Assistant fallback: suggests chips; the user confirms. */
export function triageNote(text: string): TriageResult {
  const lower = normalizeDigits(text.toLowerCase());
  const needs = new Set<string>();
  const notResponding = NOT_RESPONDING.some((k) => lower.includes(k));
  if (notResponding) needs.add('not_responding');
  for (const [need, words] of Object.entries(TRIAGE_KEYWORDS)) {
    if (words.some((w) => new RegExp(`(^|[^\\p{L}])${w}`, 'u').test(lower) || lower.includes(` ${w}`) || lower.startsWith(w))) needs.add(need);
  }
  let peopleCount: number | undefined;
  const m = lower.match(/(\d+)\s*(log|people|persons?|admi|aadmi|लोग|व्यक्ति)/u);
  if (m) peopleCount = Math.min(10, Math.max(1, parseInt(m[1], 10)));
  return { needs: [...needs], notResponding, peopleCount };
}

const BLOCK_WORDS = [
  // English abuse / slurs (kept short; mild words not included)
  'fuck', 'shit', 'bitch', 'bastard', 'asshole', 'cunt', 'slut', 'whore', 'retard', 'kill yourself', 'kys',
  // Hinglish / Hindi abuse
  'chutiya', 'chutiye', 'madarchod', 'behenchod', 'bhenchod', 'bhosdi', 'gandu', 'randi', 'harami', 'kutte', 'kamina', 'saala', 'saale',
  'चूतिया', 'मादरचोद', 'बहनचोद', 'भोसड़ी', 'गांडू', 'रंडी', 'हरामी', 'कुत्ते', 'कमीना', 'साला',
];
const UNCERTAIN_WORDS = ['hate', 'idiot', 'stupid', 'useless', 'beggar', 'bhikhari', 'nafrat', 'bewakoof', 'pagal', 'भिखारी', 'नफ़रत', 'बेवकूफ', 'पागल'];
const POSITIVE = ['thank', 'great', 'good', 'warm', 'clean', 'safe', 'helpful', 'kind', 'shukriya', 'dhanyavad', 'accha', 'achha', 'badhiya', 'saaf', 'धन्यवाद', 'शुक्रिया', 'अच्छा', 'बढ़िया', 'साफ़', 'साफ', 'सुरक्षित'];
const NEGATIVE = ['dirty', 'bad', 'cold', 'unsafe', 'rude', 'smell', 'broken', 'no water', 'ganda', 'gandagi', 'kharab', 'thanda', 'badbu', 'गंदा', 'गंदगी', 'ख़राब', 'खराब', 'ठंडा', 'बदबू', 'असुरक्षित'];

export interface ClassifyResult {
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'MIXED';
  toxic: boolean;
  uncertain: boolean;
  reasons: string[];
}

/** language-tools `classify` fallback: EN/HI word lists. */
export function classifyText(text: string): ClassifyResult {
  const lower = text.toLowerCase();
  const reasons: string[] = [];
  const toxicHit = BLOCK_WORDS.filter((w) => lower.includes(w));
  const unsureHit = UNCERTAIN_WORDS.filter((w) => lower.includes(w));
  if (toxicHit.length) reasons.push('abusive_language');
  if (unsureHit.length) reasons.push('possibly_hurtful');
  const pos = POSITIVE.filter((w) => lower.includes(w)).length;
  const neg = NEGATIVE.filter((w) => lower.includes(w)).length;
  const sentiment = pos && neg ? 'MIXED' : pos ? 'POSITIVE' : neg ? 'NEGATIVE' : 'NEUTRAL';
  return { sentiment, toxic: toxicHit.length > 0, uncertain: unsureHit.length > 0, reasons };
}

export const THEME_KEYWORDS: Record<string, string[]> = {
  sanitation: ['toilet', 'bathroom', 'dirty', 'clean', 'smell', 'sanitation', 'ganda', 'gandagi', 'safai', 'shauchalay', 'badbu', 'शौचालय', 'गंदा', 'गंदगी', 'सफ़ाई', 'सफाई', 'बदबू'],
  safety: ['safe', 'unsafe', 'theft', 'stolen', 'fight', 'drunk', 'harass', 'security', 'guard', 'chori', 'ladai', 'nasha', 'darr', 'surakshit', 'चोरी', 'लड़ाई', 'नशा', 'डर', 'सुरक्षित', 'असुरक्षित'],
  food: ['food', 'meal', 'tea', 'chai', 'khana', 'roti', 'dal', 'hungry', 'bhookh', 'खाना', 'चाय', 'रोटी', 'भूख'],
  staff: ['staff', 'caretaker', 'manager', 'rude', 'behaviour', 'behavior', 'helpful', 'kind', 'vyavhar', 'badtameez', 'स्टाफ', 'व्यवहार', 'बदतमीज़'],
  cold: ['cold', 'freezing', 'blanket', 'heater', 'thand', 'thanda', 'kambal', 'razai', 'ठंड', 'ठंडा', 'कंबल', 'रजाई', 'हीटर'],
  water: ['water', 'hot water', 'geyser', 'paani', 'pani', 'garam paani', 'पानी', 'गरम पानी', 'गीज़र'],
};

/** Feedback themes fallback: keyword-tag counts. */
export function themeCounts(comments: string[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(Object.keys(THEME_KEYWORDS).map((k) => [k, 0]));
  for (const c of comments) {
    const lower = c.toLowerCase();
    for (const [theme, words] of Object.entries(THEME_KEYWORDS)) if (words.some((w) => lower.includes(w))) out[theme]++;
  }
  return out;
}
