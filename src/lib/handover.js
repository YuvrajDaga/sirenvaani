import { FIELD_LABELS, SECTIONS, spokenValue, reviewFlags } from '../parser/vitals.js';

const ORDER = SECTIONS.flatMap((s) => s.keys);

export const valuesOf = (card) => Object.fromEntries(Object.entries(card).map(([k, f]) => [k, f.value]));

// Live read-back: EVERYTHING the staff said, in 3 short lines, the same words on screen and in the voice:
// "Road accident, NH 62, male 35, head injury. BP 80 by 50, pulse 128, oxygen 94. Oxygen started, 8 minute mein. Kya yeh sahi hai?"
// short=false = the older full sentence form, kept only for the recorded 30-second demo clip.
const MISSING_NAMES = { bp: 'BP', pulse: 'pulse', spo2: 'oxygen', eta: 'time' };
// lower-case the first letter, but keep short forms like "IV" / "CPR"; drop "(as reported)" when speaking
const lower = (s) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)).replace(/\s*\(as reported\)/, '');

function shortLines(card, use, missing) {
  const has = (k) => use.includes(k);
  const v = (k) => card[k].value;
  const what = [];
  if (has('incident')) what.push(String(v('incident')).replace(/\s*\(as reported\)/, ''));
  if (has('location')) what.push(String(v('location')).replace('-', ' '));
  if (has('sex') || has('age')) what.push([has('sex') ? (v('sex') === 'F' ? 'female' : 'male') : 'age', has('age') ? v('age') : ''].join(' ').trim());
  if (has('injury')) what.push(...v('injury').map(lower));
  const body = [];
  if (has('bp')) body.push(`BP ${v('bp').sys} by ${v('bp').dia}`);
  if (has('pulse')) body.push(`pulse ${v('pulse')}`);
  if (has('spo2')) body.push(`oxygen ${v('spo2')}`);
  const miss = missing ? Object.keys(MISSING_NAMES).filter((k) => !card[k]) : [];
  if (miss.length) body.push(`${miss.map((k) => MISSING_NAMES[k]).join(', ')} nahi suna`);
  const rest = [];
  if (has('treatment')) rest.push(...v('treatment').map(lower));
  if (has('eta')) rest.push(`${v('eta')} minute mein`);
  const cap = (arr) => (arr.length ? arr.join(', ').replace(/^./, (c) => c.toUpperCase()) : '');
  return [cap(what), cap(body), cap(rest)].filter(Boolean);
}

export function readbackText(card, keys, { short = true, missing = false } = {}) {
  const use = ORDER.filter((k) => keys.includes(k) && card[k]);
  if (short) {
    const lines = shortLines(card, use, missing);
    return lines.length ? `${lines.join('. ')}. Kya yeh sahi hai?` : '';
  }
  const parts = use.map((k) => spokenValue(k, card[k].value));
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
