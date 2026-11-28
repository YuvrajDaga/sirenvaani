// Rule-based handover parser: spoken Hindi / Hinglish / English ambulance update -> structured fields.
// Deterministic, no AI model, no network. It never guesses: a number is only taken when it sits
// right after its field word (BP, pulse, SpO2, age...) and it is then checked for plausibility.

import { NUMBER_WORDS_PATTERN as W, toNumber, normalizeNumberWords, englishNumbersToDigits, isNumberWord } from './numbers.js';
import { plausible, formatValue } from './vitals.js';

const B = '(?<![\\p{L}\\p{M}\\p{N}])'; // start-of-word boundary that also works for Devanagari
const E = '(?![\\p{L}\\p{M}\\p{N}])'; // end-of-word boundary
const NUM = `(?:\\d{1,3}|(?:(?:${W}|\\d)\\s+)?(?:sau|सौ)(?:\\s+(?:aur\\s+|और\\s+)?(?:${W}|\\d{1,2}))?|${W})`;
const N = `${B}(${NUM})${E}`;
// Filler words allowed between a field word and its number. "ke"/"के" is left out on purpose:
// "oxygen ke saath" means "with oxygen", not SpO2 60.
const SEP = `[\\s,:=\\-]*(?:(?:is|was|hai|tha|ka|ki|of|rate|level|reading|around|about|approx|approximately|lagbhag|karib|kareeb|takriban|है|का|की|लगभग)[\\s,:=\\-]+)*`;
const kw = (alts) => `${B}(?:${alts})${E}`;
const rx = (src) => new RegExp(src, 'iu');

const BP_KEY = 'bp|blood\\s*pressure|बीपी|ब्लड\\s*प्रेशर|रक्तचाप';
const BY = `[\\s,]*(?:\\/|${B}(?:by|bye|baye|bay|baay|bai|baai|over|upon|bata|batta|par|pe|per|पर|पे|बाय|बाई|ओवर|बटा)${E})[\\s,]*`;
const BY_AFTER_BP = `(?:${BY}|\\s*[,\\-–]\\s*|\\s+${B}(?:ba|upar|on|ko|aur|and|x|ऊपर|और)${E}\\s+|\\s+)`;
const PULSE_KEY = 'pulse|plus|heart\\s*rate|hr|nabz|nabhs|nabs|nabj|nadi|naadi|पल्स|नब्ज़|नब्ज|नाड़ी|हार्ट\\s*रेट';
const SPO2_KEY =
  'spo2|sats?|saturation|o2\\s*sat(?:uration)?|o2\\s*saa?t|oxygen(?:\\s*(?:saturation|level|sat))?|' +
  'ऑक्सीजन(?:\\s*(?:सैचुरेशन|लेवल))?|ऑक्सिजन|सैचुरेशन|एसपीओ2|एसपीओटू|सैट्स';
const AGE_KEY = 'aged|age|umar|umra|aayu|उम्र|उमर|आयु';
const YEARS = 'years?|yrs?|yo|saal|sal|varsh|साल|वर्ष|बरस|ईयर्स|ईयर';
const MINUTES = 'min|mins|minute|minutes|minat|mint|मिनट|मिनिट';
// Chrome's Hindi (hi-IN) mode writes English words in Devanagari ("मेल", "फीमेल"), so both spellings are listed.
const FEMALE = 'female|woman|lady|aurat|mahila|ladki|girl|महिला|औरत|लड़की|स्त्री|फीमेल|लेडी';
const MALE = 'male|mail|man|aadmi|admi|purush|ladka|laadka|ladke|boy|gents|पुरुष|आदमी|लड़का|मेल|मैन';

const RE = {
  // After the word BP, the two numbers may come with "by" or with just a space ("BP 80 50").
  bp: rx(`${kw(BP_KEY)}${SEP}${N}${BY_AFTER_BP}${N}`),
  bpLoose: rx(`${N}${BY}${N}`),
  // Only one number after BP ("BP 85"): kept, but marked "please repeat" so it is never dropped silently.
  bpOne: rx(`${kw(BP_KEY)}${SEP}${N}`),
  pulse: rx(`${kw(PULSE_KEY)}${SEP}${N}`),
  spo2: rx(`${kw(SPO2_KEY)}${SEP}${N}(?!\\s*(?:l|lit(?:re|er)s?|lpm|लीटर)${E})\\s*(?:%|percent|per\\s*cent|pratishat|प्रतिशत|परसेंट)?`),
  ageKey: rx(`${kw(AGE_KEY)}${SEP}${N}`),
  ageSex: rx(`${kw(`${FEMALE}|${MALE}`)}[\\s,]*(?:patient[\\s,]+)?${N}`),
  ageYears: rx(`${N}\\s*${kw(YEARS)}`),
  etaMin: rx(`${N}\\s*${kw(MINUTES)}`),
  etaKey: rx(`${kw('eta|ईटीए')}${SEP}${N}`),
  female: rx(kw(FEMALE)),
  male: rx(kw(MALE)),
  // NH + number in digits or words: "NH 54", "NH-62", "N H 48", "National Highway fifty four", "NH baasath".
  location: rx(`${B}(?:n\\s*\\.?\\s*h\\.?|national\\s*highway|neshnal\\s*hai\\s*way|राष्ट्रीय\\s*राजमार्ग|नेशनल\\s*हाईवे|एनएच)\\s*(?:no\\.?\\s*|number\\s*|नंबर\\s*)?-?\\s*(?:(\\d{1,3}[a-z]?)(?![\\p{L}\\p{N}])|${N})`),
  confirm: rx(`^${kw('haan(?:\\s*ji)?|haa|han|ji\\s*haan|yes|confirm|theek|thik|हाँ|हां|जी\\s*हाँ|जी\\s*हां|ठीक')}`),
  // Note: a bare "sahi hai" is NOT a confirmation: it is usually the mic hearing the end of the app's own
  // read-back ("...Kya yeh sahi hai?"). "Haan, sahi hai" still confirms because it starts with "haan".
  deny: rx(`^${kw('nahi(?:\\s*ji)?|nahin|nai|na|no|nope|galat|wrong|incorrect|correction|cancel|नहीं|नही|ना|गलत|ग़लत')}`),
};

const INCIDENTS = [
  ['Train accident', /train\s*(?:se\s*)?(?:accident|hadsa|durghatna|takkar|se\s*kat)|rail\w*\s*(?:accident|hadsa|durghatna)|ट्रेन\s*(?:एक्सीडेंट|दुर्घटना|हादसा)|रेल\s*(?:दुर्घटना|हादसा)/iu],
  ['Road accident', /road\s*(?:traffic\s*)?accident|\brta\b|sadak\s*(?:durghatna|hadsa)|सड़क\s*(?:दुर्घटना|हादसा)|रोड\s*(?:एक्सीडेंट|ऐक्सीडेंट|एक्सिडेंट|ऐक्सिडेंट)|highway\s*accident|bike\s*accident|truck\s*accident|car\s*accident|collision|takkar|टक्कर/iu],
  ['Fire / burns', /\bfire\b|aag\s*(?:lag|me|mein|se)|आग/iu],
  ['Drowning', /drown|doob\w*|dub\s*(?:gaya|gayi)|डूब/iu],
  ['Electric shock', /electric\s*shock|current\s*(?:laga|lag\s*gaya|se)|bijli\s*(?:ka\s*)?(?:jhatka|shock|lagi|laga)|करंट|बिजली/iu],
  ['Assault / fight', /assault|maar\s*peet|marpeet|maarpeet|ladai|jhagda|chaku|knife|stab|goli|gunshot|मारपीट|झगड़ा|चाकू|गोली/iu],
  ['Heart attack (as reported)', /heart\s*attack|dil\s*ka\s*daura|हार्ट\s*अटैक|दिल\s*का\s*दौरा/iu],
  ['Stroke (as reported)', /\bstroke\b|lakwa|laqwa|paralysis|लकवा/iu],
  ['Seizure / fits', /seizure|fits?\b|mirgi|मिर्गी|daura\s*pada|दौरा\s*पड़ा/iu],
  ['Animal / dog bite', /dog\s*bite|kutte\s*ne\s*kaata|kutta\s*kaat|animal\s*bite|कुत्ते\s*ने\s*काटा/iu],
  ['Accident', /accident|durghatna|दुर्घटना|एक्सीडेंट|ऐक्सीडेंट|एक्सिडेंट|हादसा/iu],
  ['Fall', /\bfall\b|\bfell\b|gir\s*(?:gaya|gayi|gaye|pada|padi)|गिर\s*(?:गया|गई|गए|पड़ा|पड़ी)/iu],
  ['Burns', /\bburns?\b|jal\s*(?:gaya|gayi|gaye)|जल\s*(?:गया|गई|गए)|झुलस/iu],
  ['Chest pain', /chest\s*pain|seene\s*(?:me|mein|main)\s*dard|सीने\s*में\s*दर्द/iu],
  ['Breathing difficulty', /breathless|difficulty\s*breathing|breathing\s*(?:problem|difficulty)|saa?ns(?:\s+[\p{L}]+){0,3}?\s+(?:taklif|takleef|problem|dikkat|nahi|tez|phool)|सांस|साँस/iu],
  ['Pregnancy / labour', /pregnan|labou?r\s*pain|delivery|prasav|प्रसव|डिलीवरी|गर्भवती/iu],
  ['Unconscious', /unconscious|behosh|बेहोश/iu],
  ['Snake bite', /snake\s*bite|saanp|सांप|साँप/iu],
  ['Poisoning', /poison|zeher|zahar|जहर|ज़हर/iu],
];

const INJURIES = [
  ['Head injury', /h[ae]+i?d\s*(?:injur\w*|trauma)|sir\s*(?:me|mein|main|par|pe)\s*chot|सिर\s*(?:में|पर)\s*चोट|(?:हेड|हैड)\s*(?:इंजरी|इंजुरी|इंज्यूरी)/iu],
  ['Chest injury', /chest\s*injury|seene\s*(?:me|mein|par)\s*chot|सीने\s*(?:में|पर)\s*चोट/iu],
  ['Leg injury', /leg\s*injury|pair\s*(?:me|mein|main|par)\s*chot|पैर\s*(?:में|पर)\s*चोट/iu],
  ['Arm injury', /arm\s*injury|haath\s*(?:me|mein|main|par)\s*chot|हाथ\s*(?:में|पर)\s*चोट/iu],
  ['Fracture (as reported)', /fracture|haddi\s*(?:toot|tut)|हड्डी\s*टूट|फ्रैक्चर/iu],
  ['Bleeding', /bleed|khoon\s*(?:beh|nikal|ja)|खून\s*(?:बह|निकल|जा)|रक्तस्राव/iu],
];

const TREATMENTS = [
  // Up to 3 words may sit between "oxygen" and "start" ("oxygen humne start kar diya hai"), but never a "not"
  // word ("oxygen nahi diya" must NOT count as given).
  ['Oxygen started', /(?:oxygen|o2|ऑक्सीजन|ऑक्सिजन)(?:\s+(?!(?:nahi|nahin|nai|not|no|mat|na|नहीं|नही|मत)(?:\s|$))[\p{L}\p{M}]+){0,3}?\s+(?:started|start|on|given|chalu|shuru|lagaya|lagayi|laga\s*diya|laga\s*di|diya|de\s*diya|de\s*di|शुरू|चालू|लगाया|लगा\s*दिया|दिया|दे\s*दिया|दी|स्टार्टेड|स्टार्ट|ऑन)(?![\p{L}\p{M}])|(?:started|on|lagaya|laga\s*diya|de\s*diya|diya)\s*(?:the\s+)?oxygen|(?:humne|hamne|maine)\s+oxygen\s+(?:laga|de|start|chalu|shuru)/iu],
  ['IV fluids started', /\biv\b|i\.v\.|\bdrip\b|\btrip\s+(?:laga\w*|start\w*|chalu|di|diya)|saline|\bfluids?\b|ड्रिप|सलाइन/iu],
  ['CPR given', /\bcpr\b|सीपीआर/iu],
  ['Bandage / dressing', /bandage|dressing|\bpatti\b|पट्टी|ड्रेसिंग/iu],
  ['Splint applied', /splint|plinth\s+laga\w*|स्प्लिंट/iu],
  ['Cervical collar', /cervical\s*collar|neck\s*collar|c[\s-]?collar|कॉलर/iu],
];

/** Lower-case, unify Devanagari digits and common spoken spellings (B.P., S P O 2, E.T.A.). */
export function normalize(text) {
  return String(text || '')
    .normalize('NFC')
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
    .toLowerCase()
    .replace(/\bb\s*\.?\s*p\s*\.?\s*s\s*\.?\s*c\b\.?/g, 'bp assi ') // "BP assi" sounds like "BPSC"
    .replace(/\bb\s*\.?\s*p\s*\.?(?=\s|\d|$)/g, 'bp ')
    .replace(/\b(?:by|bay|bai|baai)([a-z]{4,})\b/g, (w, rest) => (isNumberWord(rest) ? `by ${rest}` : w))
    .replace(/बी\s*\.?\s*पी/g, 'बीपी')
    .replace(/\bs\s*\.?\s*p\s*\.?\s*o\s*\.?\s*(?:2|two|to)\b/g, 'spo2')
    .replace(/\bsp\s*0\s*2\b/g, 'spo2')
    .replace(/एसपीओ\s*(?:2|टू)/g, 'spo2')
    .replace(/\be\s*\.\s*t\s*\.\s*a\s*\.?/g, 'eta')
    .replace(/\be\s+t\s+a\b/g, 'eta')
    .replace(/\bo\s+(?:two|2)\b/g, 'o2')
    .replace(/ई\s*टी\s*ए/g, 'ईटीए')
    .replace(/।/g, ',')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^.*$/, normalizeNumberWords)
    .replace(/^.*$/, englishNumbersToDigits)
    .replace(/\b(nh|n h)\s+(\d)\s+(\d)\b/g, 'nh $2$3');
}

// Arrival time said in hours. Returns { minutes, heard } or null.
const HOUR = '(?:ghanta|ghante|ghanton|ghante|hour|hours|hr|hrs|घंटा|घंटे|घण्टे)';
const HOUR_FRACTIONS = [
  [new RegExp(`${B}(?:aadha|aadhe|adha|adhe|aada|aade|आधा|आधे)\\s*${HOUR}${E}|${B}half\\s*(?:an\\s*)?hour${E}`, 'iu'), 30],
  [new RegExp(`${B}(?:pauna|paune|पौना|पौने)\\s*${HOUR}${E}`, 'iu'), 45],
  [new RegExp(`${B}(?:sawa|savaa|sava|सवा)\\s*${HOUR}${E}`, 'iu'), 75],
  [new RegExp(`${B}(?:dedh|derh|dedha|डेढ़|डेढ)\\s*${HOUR}${E}|${B}(?:an?\\s*)?hour\\s*and\\s*a\\s*half${E}`, 'iu'), 90],
  [new RegExp(`${B}(?:dhai|dhaai|ढाई)\\s*${HOUR}${E}`, 'iu'), 150],
  [new RegExp(`${B}an\\s*hour${E}`, 'iu'), 60],
];
const HOURS_N = new RegExp(`${N}\\s*${HOUR}${E}`, 'iu');
function hoursToMinutes(text) {
  for (const [re, minutes] of HOUR_FRACTIONS) {
    const m = text.match(re);
    if (m) return { minutes, heard: m[0] };
  }
  const m = text.match(HOURS_N);
  if (m) {
    const n = num(m[1]);
    if (n && n <= 4) return { minutes: n * 60, heard: m[0] };
  }
  return null;
}

function num(token) {
  return toNumber(token);
}

// "saath" (60) and "saat" (7) sound almost the same and speech engines often write "saat".
// A BP of "90 by 7" is impossible, so after "by" the word saat / सात is read as 60.
function bpLow(token) {
  const t = String(token).trim();
  if (/^(?:saat|सात)$/iu.test(t)) return 60;
  if (/^(?:satra|satrah|सत्रह)$/iu.test(t)) return 70; // "sattar" (70) is often written as satra/satrah (17)
  return num(token);
}

function setField(fields, key, value, heard) {
  const ok = plausible(key, value);
  fields[key] = { value, display: formatValue(key, value), heard, valid: ok };
}

// Anything said with "nahi / not / no" right next to it ("CPR nahi diya", "fits nahi aaye", "no head injury")
// is NOT recorded. Used for incidents, injuries and first aid.
const NOT = /(?:^|\s)(?:nahi|nahin|nai|not|no|mat|na|नहीं|नही|मत)(?=\s|$|[.,!?])/iu;
function saidWithoutNot(text, re) {
  const m = text.match(re);
  if (!m) return false;
  const after = text.slice(m.index + m[0].length, m.index + m[0].length + 25);
  const before = text.slice(Math.max(0, m.index - 12), m.index);
  return !NOT.test(` ${m[0]} ${after.split(/[,.;]/)[0]}`) && !/(?:nahi|not|no|बिना|without)\s*$/iu.test(before);
}

/**
 * Parse one spoken (or typed) update.
 * Returns { intent: 'data'|'correction'|'confirm'|'deny'|'none', fields: { key: {value, display, heard, valid} } }
 */
export function parse(rawText) {
  const text = normalize(rawText);
  const fields = {};
  let m;

  if ((m = text.match(RE.bp)) || (m = text.match(RE.bpLoose))) setField(fields, 'bp', { sys: num(m[1]), dia: bpLow(m[2]) }, m[0]);
  else if ((m = text.match(RE.bpOne))) setField(fields, 'bp', { sys: num(m[1]), dia: null }, m[0]);

  if ((m = text.match(RE.pulse))) setField(fields, 'pulse', num(m[1]), m[0]);
  if ((m = text.match(RE.spo2))) setField(fields, 'spo2', num(m[1]), m[0].trim());

  if ((m = text.match(RE.ageKey)) || (m = text.match(RE.ageSex)) || (m = text.match(RE.ageYears))) {
    setField(fields, 'age', num(m[1]), m[0]);
  }

  // Speech engines often hear "male 35" as "mein 35" / "main 35". Only when a plausible age number follows directly.
  const misMale = !RE.male.test(text) && !RE.female.test(text) ? text.match(new RegExp(`${B}(?:mein|main|men)\\s+${N}(?!\\s*(?:min|minute|minat|mint|percent|%|मिनट))`, 'iu')) : null;
  if (misMale && !fields.age && plausible('age', num(misMale[1]))) {
    setField(fields, 'age', num(misMale[1]), misMale[0]);
    fields.sex = { value: 'M', display: 'Male', heard: misMale[0], valid: true };
  }
  if (RE.female.test(text)) fields.sex = { value: 'F', display: 'Female', heard: text.match(RE.female)[0], valid: true };
  else if (RE.male.test(text)) fields.sex = { value: 'M', display: 'Male', heard: text.match(RE.male)[0], valid: true };

  if ((m = text.match(RE.etaMin)) || (m = text.match(RE.etaKey))) setField(fields, 'eta', num(m[1]), m[0]);
  else {
    const h = hoursToMinutes(text);
    if (h) setField(fields, 'eta', h.minutes, h.heard);
  }

  for (const [label, re] of INCIDENTS) {
    const hit = text.match(re);
    if (hit && saidWithoutNot(text, re)) { fields.incident = { value: label, display: label, heard: hit[0], valid: true }; break; }
  }

  if ((m = text.match(RE.location))) {
    const v = m[1] ? m[1].toUpperCase() : num(m[2]);
    const nh = `NH-${v}`;
    fields.location = { value: nh, display: nh, heard: m[0], valid: true };
  }

  const injuries = INJURIES.filter(([, re]) => saidWithoutNot(text, re)).map(([label]) => label);
  if (injuries.length) fields.injury = { value: injuries, display: injuries.join(', '), heard: injuries.join(', '), valid: true };

  const treatments = TREATMENTS.filter(([, re]) => saidWithoutNot(text, re)).map(([label]) => label);
  if (treatments.length) fields.treatment = { value: treatments, display: treatments.join(', '), heard: treatments.join(', '), valid: true };

  const hasFields = Object.keys(fields).length > 0;
  // "Nahi", "galat hai", "saare number galat hai", "yeh sahi nahi hai": wrong-words anywhere, not only at the start.
  const denies = RE.deny.test(text) || /(?:^|\s)(?:galat|galt|wrong|incorrect|गलत|ग़लत)(?=\s|$|[.,!?])|sahi\s*nahi|theek\s*nahi|सही\s*नहीं/iu.test(text);
  const allWrong = denies && /(?:saare|sare|saari|sab|sabhi|all|पूरे|सारे|सब)\s/iu.test(text);
  // A confirmation must be short ("Haan", "Haan, sahi hai", "Yes, bhej do"). Long sentences are never a Haan.
  const confirms =
    (RE.confirm.test(text) && text.split(/\s+/).length <= 4 && !/kya\s*(?:yeh|ye)|क्या/.test(text)) ||
    /^\W*(?:ha|haa+|haan+|hanji|haanji|ha\s*ji)\W*$/i.test(text); // "Ha." alone = a quick "Haan"
  let intent = 'none';
  if (hasFields) intent = denies ? 'correction' : 'data';
  else if (allWrong) intent = 'denyAll';
  else if (denies) intent = 'deny';
  else if (confirms) intent = 'confirm';

  return { intent, fields, normalized: text };
}
