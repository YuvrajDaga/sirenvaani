// Field labels, plausibility checks and out-of-range review flags.
// Review flags use simple DEMO ranges so the crew and ER double-check a number.
// They are NOT a diagnosis and NOT treatment advice.

export const FIELD_LABELS = {
  incident: 'Incident',
  location: 'Location',
  sex: 'Sex',
  age: 'Age',
  injury: 'Injury',
  bp: 'Blood pressure',
  pulse: 'Pulse',
  spo2: 'Oxygen level',
  treatment: 'First aid given',
  eta: 'Arrives in',
};

export const SECTIONS = [
  { title: 'What happened', keys: ['incident', 'location', 'sex', 'age', 'injury'] },
  { title: 'Body readings', keys: ['bp', 'pulse', 'spo2'] },
  { title: 'First aid', keys: ['treatment'] },
  { title: 'Arrival', keys: ['eta'] },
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
      if (value.sys != null && value.dia == null) return `${value.sys}/?`; // only one number heard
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
export function spokenValue(key, value, short = false) {
  switch (key) {
    case 'bp':
      return `Blood pressure ${value.sys} by ${value.dia}`;
    case 'pulse':
      return `Pulse ${value}`;
    case 'spo2':
      return short ? `Oxygen ${value}` : `Oxygen ${value} percent`;
    case 'age':
      return `Age ${value}`;
    case 'sex':
      return value === 'F' ? 'Female' : 'Male';
    case 'eta':
      return short ? `${value} minute mein` : `Arriving in ${value} minutes`;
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
    if (bp.sys < r.bpSysLow) flags.push({ key: 'bp', text: `Blood pressure ${bp.sys}/${bp.dia} is low (below ${r.bpSysLow})` });
    else if (bp.sys > r.bpSysHigh) flags.push({ key: 'bp', text: `Blood pressure ${bp.sys}/${bp.dia} is high (above ${r.bpSysHigh})` });
  }
  const p = values.pulse;
  if (plausible('pulse', p)) {
    if (p < r.pulseLow) flags.push({ key: 'pulse', text: `Pulse ${p} is low (below ${r.pulseLow})` });
    else if (p > r.pulseHigh) flags.push({ key: 'pulse', text: `Pulse ${p} is high (above ${r.pulseHigh})` });
  }
  const s = values.spo2;
  if (plausible('spo2', s) && s < r.spo2Low) flags.push({ key: 'spo2', text: `Oxygen ${s}% is low (below ${r.spo2Low}%)` });
  return flags;
}
