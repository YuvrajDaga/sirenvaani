// Field labels, plausibility checks and out-of-range review flags.
// Review flags use simple DEMO ranges so the crew and ER double-check a number.
// They are NOT a diagnosis and NOT treatment advice.

export const FIELD_LABELS = {
  incident: 'Incident',
  location: 'Location',
  sex: 'Sex',
  age: 'Age',
  injury: 'Injury (as reported)',
  bp: 'BP',
  pulse: 'Pulse',
  spo2: 'SpO₂',
  treatment: 'Treatment given',
  eta: 'ETA',
};

export const SECTIONS = [
  { title: 'Situation', keys: ['incident', 'location', 'sex', 'age', 'injury'] },
  { title: 'Vitals', keys: ['bp', 'pulse', 'spo2'] },
  { title: 'Treatment', keys: ['treatment'] },
  { title: 'ETA', keys: ['eta'] },
];

const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

/** Is this number physically believable? If not, the app asks the crew to repeat it. */
export function plausible(key, value) {
  switch (key) {
    case 'bp':
      return !!value && inRange(value.sys, 50, 260) && inRange(value.dia, 20, 160) && value.dia < value.sys;
    case 'pulse':
      return inRange(value, 20, 250);
    case 'spo2':
      return inRange(value, 50, 100);
    case 'age':
      return inRange(value, 0, 120);
    case 'eta':
      return inRange(value, 1, 240);
    default:
      return true;
  }
}

export function formatValue(key, value) {
  if (value == null) return '';
  switch (key) {
    case 'bp':
      return value.sys != null && value.dia != null ? `${value.sys}/${value.dia}` : '?';
    case 'pulse':
      return value == null ? '?' : `${value} /min`;
    case 'spo2':
      return value == null ? '?' : `${value}%`;
    case 'age':
      return value == null ? '?' : `${value} yrs`;
    case 'eta':
      return value == null ? '?' : `${value} min`;
    default:
      return Array.isArray(value) ? value.join(', ') : String(value);
  }
}

/** Words the read-back voice speaks for each field. */
export function spokenValue(key, value) {
  switch (key) {
    case 'bp':
      return `BP ${value.sys} by ${value.dia}`;
    case 'pulse':
      return `Pulse ${value}`;
    case 'spo2':
      return `SpO2 ${value} percent`;
    case 'age':
      return `Age ${value}`;
    case 'sex':
      return value === 'F' ? 'Female' : 'Male';
    case 'eta':
      return `ETA ${value} minute`;
    case 'location':
      return value.replace('-', ' ');
    default:
      return Array.isArray(value) ? value.join(', ') : String(value);
  }
}

// DEMO review ranges (configurable). Shown as "flag for review", never as a diagnosis.
export const REVIEW_RANGES = {
  bpSysLow: 90,
  bpSysHigh: 180,
  pulseLow: 50,
  pulseHigh: 120,
  spo2Low: 92,
};

/** Returns [{ key, text }] for values outside the demo review ranges. */
export function reviewFlags(values) {
  const r = REVIEW_RANGES;
  const flags = [];
  const bp = values.bp;
  if (bp && plausible('bp', bp)) {
    if (bp.sys < r.bpSysLow) flags.push({ key: 'bp', text: `BP ${bp.sys}/${bp.dia} below ${r.bpSysLow} systolic` });
    else if (bp.sys > r.bpSysHigh) flags.push({ key: 'bp', text: `BP ${bp.sys}/${bp.dia} above ${r.bpSysHigh} systolic` });
  }
  const p = values.pulse;
  if (plausible('pulse', p)) {
    if (p < r.pulseLow) flags.push({ key: 'pulse', text: `Pulse ${p} below ${r.pulseLow}` });
    else if (p > r.pulseHigh) flags.push({ key: 'pulse', text: `Pulse ${p} above ${r.pulseHigh}` });
  }
  const s = values.spo2;
  if (plausible('spo2', s) && s < r.spo2Low) flags.push({ key: 'spo2', text: `SpO2 ${s}% below ${r.spo2Low}%` });
  return flags;
}
