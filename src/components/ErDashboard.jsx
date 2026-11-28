import { useEffect, useState } from 'react';
import {
  Building2, CheckCircle2, ArrowRight, MapPin, Siren, Clock, TriangleAlert, Ambulance, CalendarDays,
  Layers, HeartPulse, Droplet, Timer, ClipboardList, Check, BedDouble, Copy, Play,
} from 'lucide-react';
import Art from './Art.jsx';
import { FIELD_LABELS, reviewFlags } from '../parser/vitals.js';
import { valuesOf } from '../lib/handover.js';

const mmss = (sec) => {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const stamp = (ms) =>
  new Date(ms).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
const clock = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

const ACKS = [
  ['seen', 'Seen'],
  ['team', 'Doctors told'],
  ['ready', 'Ready to receive'],
];

function Steps({ h, left }) {
  const stage = !h ? -1 : left == null ? 1 : left <= 0 ? 3 : left <= 120 ? 2 : 1;
  const steps = [
    [CheckCircle2, 'Confirmed'],
    [ArrowRight, 'On the way'],
    [MapPin, left != null && left > 0 ? `Arriving (${mmss(left)})` : 'Arriving'],
    [Building2, 'At hospital'],
  ];
  return (
    <div className="steps">
      {steps.map(([Icon, label], i) => (
        <div key={label} className={`step ${i < stage || i === 0 ? (h ? 'done' : '') : ''} ${i === stage ? 'now' : ''}`}>
          <span className="dot">
            <Icon size={22} />
          </span>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

/** Simulated receiving-hospital screen: shows only crew-confirmed handovers. */
export default function ErDashboard({ handovers, onAck, onCopy, copied, onDemo, demo }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const h = handovers[0];
  const f = h?.fields || {};
  const eta = f.eta?.value;
  const left = h && eta ? eta * 60 - (now - h.sentAt) / 1000 : null;
  const flags = h ? reviewFlags(valuesOf(f)) : [];
  const flagged = new Set(flags.map((x) => x.key));
  const flagNames = [...new Set(flags.map((x) => FIELD_LABELS[x.key]))];
  const fresh = h && now - h.sentAt < 9000;

  return (
    <section className="panel er" aria-label="Simulated ER dashboard">
      <div className="er-hero">
        <Art name="header" className="hero-art" />
        <div className="er-title">
          <Building2 size={40} className="title-ic" />
          <div>
            <h2>HOSPITAL DASHBOARD</h2>
            <p>Incoming patient &middot; what the hospital sees before the ambulance arrives (demo)</p>
          </div>
        </div>
        <Steps h={h} left={left} />
      </div>

      {!h ? (
        <div className="er-wait">
          <strong className="guide-title">{demo ? demo : 'Try SirenVaani in 30 seconds'}</strong>
          {!demo && (
            <button type="button" className="demo-btn big" onClick={onDemo}>
              <Play size={26} fill="currentColor" /> Play 30-second demo
              <small>no mic needed &middot; watch the full flow</small>
            </button>
          )}
          <ol className="guide">
            <li>
              <span>1</span>
              <div>
                <b>Tap the mic and say the patient details</b> (any numbers, Hindi or English):
                <em className="line">🎤 &ldquo;Road accident, male 35, head injury, BP assi by pachaas, pulse ek sau atthaais, oxygen chauraanve, oxygen start kiya, aath minute mein pahunchenge&rdquo;</em>
                <small className="app-does">The form fills by itself. Odd numbers show in red.</small>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <b>Tap the mic and say:</b> <em>🎤 &ldquo;Haan&rdquo;</em> (or press Haan)
                <small className="app-does">🔊 The app reads every number back: &ldquo;Blood pressure 80 by 50, pulse 128&hellip; Kya yeh sahi hai?&rdquo;</small>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <b>If one number is wrong, tap the mic and say:</b> <em>🎤 &ldquo;Nahi, BP nabbe by saath&rdquo;</em>
                <small className="app-does">Only that number changes to 90/60. 🔊 &ldquo;Blood pressure 90 by 60. Kya yeh sahi hai?&rdquo;</small>
              </div>
            </li>
            <li>
              <span>4</span>
              <div>
                <b>Tap the mic and say:</b> <em>🎤 &ldquo;Haan&rdquo;</em>
                <small className="app-does">🔊 &ldquo;Hospital ko bhej diya&rdquo; &mdash; the patient appears here with an arrival countdown.</small>
              </div>
            </li>
          </ol>
          <small className="guide-note">
            <HeartPulse size={14} /> Only details confirmed with &ldquo;Haan&rdquo; arrive here. No mic? Use the samples on the left.
          </small>
        </div>
      ) : (
        <>
          <article className={`alert ${fresh ? 'pulse' : ''}`}>
            <div className="alert-top">
              <Art name="alarm" className="alarm-art" fallback={<Siren size={54} className="alarm-ic" />} />
              <div className="alert-title">
                <h3>{h.example ? 'EXAMPLE PATIENT · sample data' : 'PATIENT ARRIVING · confirmed by ambulance staff'}</h3>
                <p>Sent from the ambulance so the hospital can get ready</p>
              </div>
              <div className="eta-box">
                <Clock size={30} />
                {left == null ? 'Arrival —' : left > 0 ? `Arrives in ${mmss(left)}` : 'Arriving now'}
              </div>
            </div>
            <div className="info-row">
              {flagNames.length > 0 && (
                <span className="pill amber">
                  <TriangleAlert size={16} /> Please check: {flagNames.join(', ')}
                </span>
              )}
              <span>
                <Ambulance size={18} /> {left != null && left <= 0 ? 'Ambulance arriving' : 'Ambulance on the way'}
              </span>
              <span>
                <CalendarDays size={18} /> Received: {stamp(h.sentAt)}
              </span>
              {h.road && <span className="pill amber-soft">Road accident &middot; Govt free-treatment scheme (PM RAHAT) may apply</span>}
            </div>

            <div className="er-grid">
              <div className="tile mint">
                <div className="tile-head">
                  <Layers size={22} /> What happened <span className="pill good">Confirmed</span>
                </div>
                <div className="big">{[f.incident?.display, f.sex?.display, f.age?.value].filter(Boolean).join(', ') || '—'}</div>
                <div className="small">{[f.injury?.display, f.location?.display].filter(Boolean).join(' · ')}</div>
                <Art name="car" className="tile-art" fallback={<Layers size={64} className="tile-fallback" />} />
              </div>

              <div className="tile red">
                <Art name="ecg" className="ecg-art" />
                <div className="tile-head">
                  <HeartPulse size={22} /> Body readings
                </div>
                <div className="vitals">
                  {[
                    ['bp', 'Blood pressure', f.bp?.display],
                    ['pulse', 'Pulse', f.pulse ? `${f.pulse.value} bpm` : null],
                    ['spo2', 'Oxygen level', f.spo2?.display],
                  ].map(([k, label, val]) => (
                    <div key={k} className={`vital ${flagged.has(k) ? 'flagged' : ''}`}>
                      <span>{label}</span>
                      <b>{val || '—'}</b>
                      {flagged.has(k) && (
                        <span className="pill bad small">
                          <TriangleAlert size={12} /> Please check
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="tile mint">
                <div className="tile-head">
                  <Droplet size={22} /> First aid given <small>(in ambulance)</small> <span className="pill good">Confirmed</span>
                </div>
                <div className="big">{f.treatment?.display || 'None reported'}</div>
                <Art name="iv" className="tile-art" fallback={<Droplet size={64} className="tile-fallback" />} />
              </div>

              <div className="tile mint">
                <div className="tile-head">
                  <Timer size={22} /> Arrival <span className="pill good">Confirmed</span>
                </div>
                <div className="big">{eta ? `in ${eta} min` : '—'}</div>
                <div className="small">{left == null ? '' : left > 0 ? `${mmss(left)} left` : 'Arriving now'}</div>
                <Art name="road" className="tile-art" fallback={<MapPin size={64} className="tile-fallback" />} />
              </div>
            </div>
            {flags.length > 0 && (
              <p className="note">
                {flags.map((x) => x.text).join(' · ')} &mdash; outside the normal range, please check (not a diagnosis).
              </p>
            )}
          </article>

          <div className="er-bottom">
            <div className="box">
              <div className="box-head">
                <ClipboardList size={20} /> History &middot; what was heard and changed
              </div>
              <ol className="timeline">
                {h.events.map((e, i) => (
                  <li key={i} className={e.type}>
                    <span className="t">{clock(e.at)}</span>
                    <span className="txt">{e.text}</span>
                    <span className={`pill ${e.type === 'captured' ? 'lav' : 'good'} small`}>
                      {e.type === 'captured' ? 'Captured' : e.type === 'updated' ? 'Updated' : 'Confirmed'}
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" className="btn small" onClick={onCopy}>
                <Copy size={14} /> {copied ? 'Copied ✓' : 'Copy for WhatsApp'}
              </button>
            </div>

            <div className="box ack">
              <div className="box-head">
                <Building2 size={20} /> Hospital reply
              </div>
              <div className="ack-list">
                {ACKS.map(([key, label]) => (
                  <button key={key} type="button" className={`ack-btn ${h.ack[key] ? 'on' : ''}`} onClick={() => onAck(h.id, key)}>
                    {h.ack[key] ? <Check size={18} /> : <span className="box-dot" />} {label}
                  </button>
                ))}
                <small>Hospital staff click these</small>
              </div>
              <Art name="bed" className="bed-art" fallback={<BedDouble size={80} className="tile-fallback" />} />
            </div>
          </div>

          {handovers.length > 1 && <p className="note">Earlier patients this session: {handovers.length - 1}</p>}
        </>
      )}
    </section>
  );
}
