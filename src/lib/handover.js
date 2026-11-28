import { FIELD_LABELS, SECTIONS, spokenValue, reviewFlags } from '../parser/vitals.js';

const ORDER = SECTIONS.flatMap((s) => s.keys);

export const valuesOf = (card) => Object.fromEntries(Object.entries(card).map(([k, f]) => [k, f.value]));

// Short read-back (live): only the values that must be checked by ear. Words like "head injury" stay on screen.
const SPOKEN_KEYS = ['location', 'sex', 'age', 'bp', 'pulse', 'spo2', 'treatment', 'eta'];

/** "Male. Age 35. Blood pressure 80 by 50. Pulse 128. Oxygen 94. 8 minute mein. Kya yeh sahi hai?"
 *  short=false reads every field (used by the recorded 30-second demo, whose voice clip says the full version). */
const MISSING_NAMES = { bp: 'Blood pressure', pulse: 'Pulse', spo2: 'Oxygen' };
export function readbackText(card, keys, { short = true, missing = false } = {}) {
  let use = ORDER.filter((k) => keys.includes(k) && card[k]);
  if (short && use.some((k) => SPOKEN_KEYS.includes(k))) use = use.filter((k) => SPOKEN_KEYS.includes(k));
  const parts = use.map((k) => spokenValue(k, card[k].value, short));
  // Never let a reading silently disappear: say which ones were not heard.
  const miss = missing ? Object.keys(MISSING_NAMES).filter((k) => !card[k]) : [];
  if (miss.length) parts.push(`${miss.map((k) => MISSING_NAMES[k]).join(', ')} nahi suna`);
  return parts.length ? `${parts.join('. ')}. Kya yeh sahi hai?` : '';
}

/** When a number looks wrong, say back exactly what was heard (screen text + Hinglish voice line). */
export function repeatText(card) {
  const bad = ORDER.filter((k) => card[k]?.status === 'check');
  const shown = [];
  const spoken = [];
  for (const k of bad) {
    const v = card[k].value;
    if (k === 'bp' && v && v.sys != null && v.dia == null) {
      shown.push(`Blood pressure: only "${v.sys}" heard. Say the full BP, e.g. "assi by pachaas".`);
      spoken.push(`Blood pressure sirf ${v.sys} suna. Poora BP boliye, jaise assi by pachaas.`);
    } else {
      shown.push(`${FIELD_LABELS[k]} ${card[k].display} heard: this does not look right. Please say it again.`);
      spoken.push(`${spokenValue(k, v)} suna, yeh sahi nahi lagta. Dobara boliye.`);
    }
  }
  return { text: shown.join(' '), spoken: spoken.join(' ') };
}

export const timeOf = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

export const isRoadAccident = (card) =>
  card.incident?.value === 'Road accident' || !!card.location;

/** Plain-text handover for WhatsApp / SMS (zero-IT pilot). */
export function whatsappText(h) {
  const f = h.fields;
  const line = (keys) =>
    keys
      .filter((k) => f[k])
      .map((k) => (['incident', 'injury', 'treatment', 'location'].includes(k) ? f[k].display : `${FIELD_LABELS[k]} ${f[k].display}`))
      .join(' · ');
  const out = [
    '🚑 SirenVaani: patient on the way (confirmed by ambulance staff)',
    `What happened: ${line(['incident', 'location', 'sex', 'age', 'injury']) || '-'}`,
    `Readings: ${line(['bp', 'pulse', 'spo2']) || '-'}`,
    `First aid: ${f.treatment?.display || '-'}`,
    `Arrives in: ${f.eta ? f.eta.display : '-'} (sent ${timeOf(h.sentAt)})`,
  ];
  const flags = reviewFlags(valuesOf(f));
  if (flags.length) out.push(`Please check (outside normal range, not a diagnosis): ${flags.map((x) => x.text).join('; ')}`);
  if (h.log.length) out.push(`Corrections: ${h.log.map((l) => `${l.label} ${l.from} → ${l.to}`).join('; ')} (confirmed by voice)`);
  return out.join('\n');
}
