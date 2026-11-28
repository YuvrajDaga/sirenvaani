import { FIELD_LABELS, SECTIONS, spokenValue, reviewFlags } from '../parser/vitals.js';

const ORDER = SECTIONS.flatMap((s) => s.keys);

export const valuesOf = (card) => Object.fromEntries(Object.entries(card).map(([k, f]) => [k, f.value]));

/** "BP 80 by 50. Pulse 128. ... Sahi hai?" for the given keys (in card order). */
export function readbackText(card, keys) {
  const parts = ORDER.filter((k) => keys.includes(k) && card[k]).map((k) => spokenValue(k, card[k].value));
  return parts.length ? `${parts.join('. ')}. Sahi hai?` : '';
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
