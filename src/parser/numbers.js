// Hindi / Hinglish number words -> integers (1-99, plus "sau" = 100 compounds).
// Covers the common Latin (Hinglish) spellings that speech engines and people type,
// and Devanagari spellings that Chrome returns for hi-IN speech.

const LATIN = {
  1: 'ek', 2: 'do', 3: 'teen tin', 4: 'char chaar', 5: 'paanch panch paach', 6: 'chhe che chhah chah chhai',
  7: 'saat', 8: 'aath aat', 9: 'nau', 10: 'das dus',
  11: 'gyarah gyaarah gyara gyaara', 12: 'barah baarah bara baara', 13: 'terah tera', 14: 'chaudah chauda chodah',
  15: 'pandrah pandra pandhra', 16: 'solah sola', 17: 'satrah satra sattrah', 18: 'atharah athara attharah atthara',
  19: 'unnis unnees unees unis', 20: 'bees bis',
  21: 'ikkis ikkees', 22: 'bais baees baais', 23: 'teis teyis taees', 24: 'chaubis chaubees chobis',
  25: 'pachchis pachees pachis pacchis', 26: 'chhabbis chabbis chhabbees', 27: 'sattais sattaees sattaes',
  28: 'atthais athais atthaees', 29: 'untis untees unatis', 30: 'tees tis',
  31: 'ikattis iktis ikattees', 32: 'battis battees', 33: 'taintis tetis tentees', 34: 'chautis chauntis chauntees',
  35: 'paintis pentis paintees pantis', 36: 'chhattis chattis chhattees', 37: 'saintis sentis saintees', 38: 'adtis artis adtees',
  39: 'untalis unchalis untaalees', 40: 'chalis chaalis chalees chaalees',
  41: 'iktalis iktaalis iktalees', 42: 'bayalis byalis bayaalees', 43: 'taintalis tentalis taintaalees',
  44: 'chauvalis chavalis chauvaalees', 45: 'paintalis pentalis paintaalees', 46: 'chhiyalis chiyalis chhiyaalees',
  47: 'saintalis sentalis saintaalees', 48: 'adtalis artalis adtaalees', 49: 'unchas unanchas unchaas',
  50: 'pachaas pachas pachchas',
  51: 'ikyavan ikyaavan ikyawan', 52: 'bavan baavan bawan', 53: 'tirpan tirepan', 54: 'chauvan chauwan', 55: 'pachpan',
  56: 'chhappan chappan', 57: 'sattavan sattaavan', 58: 'atthavan athaavan athavan', 59: 'unsath unsaath', 60: 'saath sath',
  61: 'iksath iksaath', 62: 'basath baasath baasat', 63: 'tirsath tiresath', 64: 'chausath chaunsath', 65: 'painsath pensath',
  66: 'chhiyasath chiyasath chhiyaasath', 67: 'sadsath sarsath', 68: 'adsath arsath adsaath', 69: 'unhattar', 70: 'sattar',
  71: 'ikhattar ikahattar', 72: 'bahattar', 73: 'tihattar', 74: 'chauhattar', 75: 'pachhattar pachattar',
  76: 'chhihattar chihattar', 77: 'sathattar satattar satahattar', 78: 'athattar atthattar', 79: 'unasi unaasi unyasi',
  80: 'assi assee asi assy aisi asee',
  81: 'ikyasi ikyaasi', 82: 'bayasi byaasi', 83: 'tirasi tiraasi', 84: 'chaurasi chauraasi', 85: 'pachasi pachaasi',
  86: 'chhiyasi chiyasi', 87: 'sattasi sattaasi', 88: 'atthasi athasi athaasi', 89: 'navasi nawasi nawaasi',
  90: 'nabbe nabbay nabe nabbey',
  91: 'ikyanve ikyaanve ikyanbe', 92: 'banve baanve baanbe', 93: 'tiranve tiraanve', 94: 'chauranve chauraanve',
  95: 'pachanve pachaanve', 96: 'chhiyanve chiyanve', 97: 'sattanve sattaanve', 98: 'atthanve athanve athaanve',
  99: 'ninyanve ninanve ninyaanve',
};

const DEVANAGARI = {
  1: 'एक', 2: 'दो', 3: 'तीन', 4: 'चार', 5: 'पांच पाँच', 6: 'छह छः छै छे', 7: 'सात', 8: 'आठ', 9: 'नौ', 10: 'दस',
  11: 'ग्यारह', 12: 'बारह', 13: 'तेरह', 14: 'चौदह', 15: 'पंद्रह पन्द्रह', 16: 'सोलह', 17: 'सत्रह', 18: 'अठारह',
  19: 'उन्नीस', 20: 'बीस',
  21: 'इक्कीस', 22: 'बाईस', 23: 'तेईस', 24: 'चौबीस', 25: 'पच्चीस', 26: 'छब्बीस', 27: 'सत्ताईस', 28: 'अट्ठाईस अठाईस',
  29: 'उनतीस', 30: 'तीस',
  31: 'इकतीस इकत्तीस', 32: 'बत्तीस', 33: 'तैंतीस तेंतीस', 34: 'चौंतीस चौतीस', 35: 'पैंतीस', 36: 'छत्तीस', 37: 'सैंतीस',
  38: 'अड़तीस', 39: 'उनतालीस', 40: 'चालीस',
  41: 'इकतालीस', 42: 'बयालीस', 43: 'तैंतालीस', 44: 'चवालीस चौवालीस', 45: 'पैंतालीस', 46: 'छियालीस', 47: 'सैंतालीस',
  48: 'अड़तालीस', 49: 'उनचास', 50: 'पचास',
  51: 'इक्यावन', 52: 'बावन', 53: 'तिरपन तिरेपन', 54: 'चौवन', 55: 'पचपन', 56: 'छप्पन', 57: 'सत्तावन', 58: 'अट्ठावन अठावन',
  59: 'उनसठ', 60: 'साठ',
  61: 'इकसठ', 62: 'बासठ', 63: 'तिरसठ', 64: 'चौंसठ', 65: 'पैंसठ', 66: 'छियासठ', 67: 'सड़सठ', 68: 'अड़सठ', 69: 'उनहत्तर',
  70: 'सत्तर',
  71: 'इकहत्तर', 72: 'बहत्तर', 73: 'तिहत्तर', 74: 'चौहत्तर', 75: 'पचहत्तर', 76: 'छिहत्तर', 77: 'सतहत्तर', 78: 'अठहत्तर',
  79: 'उनासी उन्यासी', 80: 'अस्सी',
  81: 'इक्यासी', 82: 'बयासी', 83: 'तिरासी', 84: 'चौरासी', 85: 'पचासी', 86: 'छियासी', 87: 'सत्तासी', 88: 'अट्ठासी अठासी',
  89: 'नवासी', 90: 'नब्बे',
  91: 'इक्यानवे', 92: 'बानवे', 93: 'तिरानवे', 94: 'चौरानवे', 95: 'पचानवे', 96: 'छियानवे', 97: 'सत्तानवे', 98: 'अट्ठानवे अठानवे',
  99: 'निन्यानवे',
};

export const WORD_MAP = new Map();
for (const table of [LATIN, DEVANAGARI]) {
  for (const [n, spellings] of Object.entries(table)) {
    for (const w of spellings.split(' ')) WORD_MAP.set(w.normalize('NFC'), Number(n));
  }
}

// Speech engines spell Hindi numbers in many ways ("atthais", "athaees", "chauranve", "chauraanve").
// canon() reduces a Latin spelling to a simple sound-key so all those variants find the same number.
export function canon(w) {
  return w
    .toLowerCase()
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/w/g, 'v')
    .replace(/([bcdfgjklmnpqrstvxyz])h+/g, '$1')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/ai/g, 'e')
    .replace(/e$/, 'i');
}
const CANON = new Map();
for (const [w] of WORD_MAP) if (/^[a-z]+$/.test(w) && !CANON.has(canon(w))) CANON.set(canon(w), w);

/** Replace any spelling variant of a Hindi number word with the spelling the parser knows. */
export function normalizeNumberWords(text) {
  // Only words of 5+ letters are fixed by sound ("atthaais", "chauraanve"). Shorter words must match exactly,
  // otherwise normal words change: "sat" (saturation) became saat = 7 and "car" became char = 4.
  return text.replace(/[a-z]+/g, (w) => (w.length < 5 || WORD_MAP.has(w) ? w : CANON.get(canon(w)) || w));
}

// English number words ("eighty", "one hundred twenty eight", "ninety-four") -> digits.
// Speech engines often write numbers in English even when the rest of the sentence is Hinglish.
const EN = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const EN_RUN = new RegExp(`\\b(?:(?:${Object.keys(EN).join('|')}|hundred|and)\\b[\\s-]*)+`, 'g');
// "eighty five" = 85, but "eighty fifty" = two numbers (80 50), never 130:
// a new number starts when a tens word (twenty..ninety) follows another tens word or a 1-19 word.
const isTens = (w) => EN[w] >= 20 && EN[w] % 10 === 0;
export function englishNumbersToDigits(text) {
  return text.replace(EN_RUN, (run) => {
    const words = run.trim().split(/[\s-]+/).filter((w) => w && w !== 'and');
    if (!words.length) return run;
    const groups = [];
    let total = null;
    let prev = null;
    for (const w of words) {
      // "one forty" / "two twenty" = 140 / 220: one or two followed by a tens word is a hundreds number.
      if (total !== null && isTens(w) && (prev === 'one' || prev === 'two') && total === EN[prev]) {
        total = total * 100 + EN[w];
        prev = w;
        continue;
      }
      const startNew = total !== null && w !== 'hundred' && prev !== 'hundred' && (isTens(w) ? true : isTens(prev) ? EN[w] >= 10 : true);
      if (startNew) {
        groups.push(total);
        total = null;
      }
      if (w === 'hundred') total = (total || 1) * 100;
      else total = (total || 0) + EN[w];
      prev = w;
    }
    groups.push(total);
    return `${groups.join(' ')}${/\s$/.test(run) ? ' ' : ''}`;
  });
}

/** Is this a Hindi number word (any common spelling)? Used to split "baypachaas" into "by pachaas". */
export function isNumberWord(w) {
  return WORD_MAP.has(w) || (w.length >= 5 && CANON.has(canon(w)));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Longest first so "pachaasi"-style words win over their prefixes.
export const NUMBER_WORDS_PATTERN = [...WORD_MAP.keys()]
  .sort((a, b) => b.length - a.length)
  .map(esc)
  .join('|');

const HUNDRED = /^(?:(\S+)\s+)?(?:sau|सौ)(?:\s+(?:aur\s+|और\s+)?(\S+))?$/u;

/** Convert one number token ("128", "assi", "ek sau bees", "अस्सी") to an integer, or null. */
export function toNumber(token) {
  if (token == null) return null;
  const t = String(token).normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  const m = t.match(HUNDRED);
  if (m) {
    const hundreds = m[1] ? (/^\d$/.test(m[1]) ? Number(m[1]) : WORD_MAP.get(m[1])) : 1;
    const rest = m[2] ? (/^\d{1,2}$/.test(m[2]) ? Number(m[2]) : WORD_MAP.get(m[2])) : 0;
    if (hundreds == null || rest == null) return null;
    return hundreds * 100 + rest;
  }
  return WORD_MAP.has(t) ? WORD_MAP.get(t) : null;
}
