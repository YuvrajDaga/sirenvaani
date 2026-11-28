import { useState } from 'react';
import { ClipboardList, Layers, HeartPulse, Droplet, Timer } from 'lucide-react';
import { SECTIONS, FIELD_LABELS, reviewFlags } from '../parser/vitals.js';

const PILL = {
  empty: ['—', 'muted'],
  check: ['Please repeat', 'bad'],
  flag: ['Please check', 'bad'],
  pending: ['Not checked yet', 'warn'],
  confirmed: ['Confirmed', 'good'],
};
const ICONS = { 'What happened': Layers, 'Body readings': HeartPulse, 'First aid': Droplet, Arrival: Timer };

export function usableValues(card) {
  return Object.fromEntries(Object.entries(card).filter(([, f]) => f.status !== 'check').map(([k, f]) => [k, f.value]));
}

/** One-line text for each section, in the same order as the design. */
export function sectionText(title, card) {
  const d = (k) => card[k]?.display;
  if (title === 'What happened') {
    const a = [d('incident'), d('location')].filter(Boolean).join(', ');
    const b = [d('sex'), card.age ? String(card.age.value) : null].filter(Boolean).join(', ');
    return [a, b, d('injury')].filter(Boolean).join(' · ');
  }
  if (title === 'Arrival') return card.eta ? `in ${card.eta.value} minutes` : '';
  if (title === 'First aid') return d('treatment') || '';
  return '';
}

/** Draft handover card: 4 compact rows (Situation, Vitals, Treatment, ETA) with a status pill each. */
export default function DraftCard({ card, flash, sent = false }) {
  const [open, setOpen] = useState(false);
  const flagged = new Set(reviewFlags(usableValues(card)).map((f) => f.key));
  const statusOf = (keys) => {
    const fs = keys.filter((k) => card[k]);
    if (!fs.length) return 'empty';
    if (fs.some((k) => card[k].status === 'check')) return 'check';
    if (fs.some((k) => flagged.has(k))) return 'flag';
    if (fs.some((k) => card[k].status === 'pending')) return 'pending';
    return 'confirmed';
  };
  const captured = SECTIONS.filter((s) => s.keys.some((k) => card[k])).length;

  return (
    <div className="draft">
      <div className="draft-head">
        <ClipboardList size={20} />
        <h3>Patient details <small>{sent ? '(sent ✓)' : '(not sent yet)'}</small></h3>
        <span className="pill good small">{captured}/4 filled</span>
      </div>
      {SECTIONS.map((sec) => {
        const Icon = ICONS[sec.title];
        const st = statusOf(sec.keys);
        const hot = sec.keys.some((k) => flash.includes(k));
        return (
          <div key={sec.title} className={`draft-row ${hot ? 'flash' : ''}`}>
            <Icon size={20} className="draft-ic" />
            <span className="draft-lbl">{sec.title}</span>
            <span className="draft-val">
              {sec.title === 'Body readings' ? (
                ['bp', 'pulse', 'spo2']
                  .filter((k) => card[k])
                  .map((k, i) => (
                    <span key={k} className={flagged.has(k) || card[k].status === 'check' ? 'red' : ''}>
                      {i > 0 && ', '}
                      {k === 'bp' ? `Blood pressure ${card[k].display}` : k === 'pulse' ? `Pulse ${card[k].value}` : `Oxygen ${card[k].display}`}
                    </span>
                  ))
              ) : (
                sectionText(sec.title, card)
              )}
              {st === 'empty' && <span className="muted">fills as you speak</span>}
            </span>
            {st !== 'empty' && <span className={`pill ${PILL[st][1]}`}>{PILL[st][0]}</span>}
          </div>
        );
      })}
      {Object.keys(card).length > 0 && (
        <button type="button" className="link" onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'} field details (what was heard)
        </button>
      )}
      {open && (
        <ul className="details">
          {Object.entries(card).map(([k, f]) => (
            <li key={k}>
              <b>{FIELD_LABELS[k]}</b> {f.display} <em>heard: &ldquo;{f.heard}&rdquo;</em>{' '}
              <span className={`pill ${f.status === 'confirmed' ? 'good' : f.status === 'check' ? 'bad' : 'warn'} small`}>
                {f.status === 'confirmed' ? 'Confirmed' : f.status === 'check' ? 'Please repeat' : 'Not checked yet'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {flagged.size > 0 && <p className="note">Red = outside the normal range, please check. This is not a diagnosis.</p>}
    </div>
  );
}
