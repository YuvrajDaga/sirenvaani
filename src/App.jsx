import { useCallback, useEffect, useRef, useState } from 'react';
import { Zap, Languages, KeyRound, ShieldCheck, Radio, Volume2, Check, X, Keyboard, Play } from 'lucide-react';
import { parse } from './parser/parse.js';
import { FIELD_LABELS } from './parser/vitals.js';
import { useSpeech } from './lib/useSpeech.js';
import { speak, stopSpeaking, chime, createSiren } from './lib/audio.js';
import { readbackText, whatsappText, isRoadAccident } from './lib/handover.js';
import Art from './components/Art.jsx';
import MicButton from './components/MicButton.jsx';
import DraftCard from './components/DraftCard.jsx';
import ErDashboard from './components/ErDashboard.jsx';
import { Ambulance } from 'lucide-react';
// Note: JSX text below uses real characters (not \u escapes), because JSX text does not process escapes.

const LOW_CONFIDENCE = 0.6;
const LIST_FIELDS = ['injury', 'treatment'];
const VITALS = ['bp', 'pulse', 'spo2'];

const LANGS = [
  { id: 'hi', label: 'Hindi (हिंदी)', code: 'hi-IN' },
  { id: 'en', label: 'English', code: 'en-IN' },
  { id: 'hinglish', label: 'Hinglish', code: 'en-IN' },
];

export const SAMPLES = [
  {
    label: 'Hinglish sample',
    text: 'Road accident NH-62, male 35, head injury, BP assi by pachaas, pulse 128, oxygen level 94, oxygen started, 8 minute mein pahunchenge',
  },
  {
    label: 'Hindi sample',
    text: 'सड़क दुर्घटना, पुरुष 35 साल, सिर में चोट, बीपी अस्सी बाय पचास, पल्स 128, ऑक्सीजन शुरू, 8 मिनट में पहुंचेंगे',
  },
  { label: 'Unclear speech', text: 'BP assi by ... pulse ek sau', confidence: 0.42 },
  { label: '"Nahi, BP 90 by 60"', text: 'Nahi, BP 90 by 60' },
];

export const SAY_THIS = 'Road accident, male 35, BP assi by pachaas, pulse 128, oxygen started, 8 minute mein pahunchenge';
const START_MSG = `Tap the mic and say: “${SAY_THIS}” — then say “Haan”. Or press ▶ Play demo.`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (s, n = 42) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Add parsed fields to the card. Returns { next, changes } where changes logs any value that was replaced. */
function mergeFields(prev, fields) {
  const next = { ...prev };
  const changes = [];
  for (const [k, f] of Object.entries(fields)) {
    let field = { ...f };
    if (LIST_FIELDS.includes(k) && prev[k]) {
      const value = [...new Set([...prev[k].value, ...f.value])];
      field = { ...f, value, display: value.join(', ') };
    } else if (prev[k] && prev[k].display !== f.display) {
      changes.push({ key: k, label: FIELD_LABELS[k], from: prev[k].display, to: f.display, at: Date.now() });
    }
    next[k] = { ...field, status: field.valid ? 'pending' : 'check' };
  }
  return { next, changes };
}

/** Timeline entries for what was heard in one capture. */
function capturedEvents(fields, text) {
  const at = Date.now();
  const vit = VITALS.filter((k) => fields[k]);
  if (vit.length) {
    return vit.map((k) => ({ type: 'captured', at, text: `Heard: “${fields[k].heard}” → Parsed: ${FIELD_LABELS[k]} ${fields[k].display}` }));
  }
  const n = Object.keys(fields).length;
  return [{ type: 'captured', at, text: `Heard: “${clip(text)}” → ${n} field${n > 1 ? 's' : ''}` }];
}

export default function App() {
  const [langId, setLangId] = useState('hi');
  const [card, setCard] = useState({});
  const [stage, setStage] = useState('capture'); // capture | readback | correction | sent
  const [readKeys, setReadKeys] = useState([]);
  const [heard, setHeard] = useState(null);
  const [lowConf, setLowConf] = useState(null);
  const [log, setLog] = useState([]);
  const [events, setEvents] = useState([]);
  const [er, setEr] = useState([]);
  const [msg, setMsg] = useState(START_MSG);
  const [readback, setReadback] = useState('');
  const [flash, setFlash] = useState([]);
  const [typed, setTyped] = useState('');
  const [sirenOn, setSirenOn] = useState(false);
  const [copied, setCopied] = useState(false);
  const sirenRef = useRef(null);
  const lang = LANGS.find((l) => l.id === langId).code;
  const stateRef = useRef();
  stateRef.current = { card, stage, readKeys, log, events, lowConf, lang };

  // Read-back voice is OFF by default: browser voices are often robotic or slow to start.
  const [voiceOn, setVoiceOn] = useState(() => {
    try {
      return localStorage.getItem('sv-voice') === 'on';
    } catch {
      return false;
    }
  });
  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    if (!next) stopSpeaking();
    try {
      localStorage.setItem('sv-voice', next ? 'on' : 'off');
    } catch {
      /* storage blocked: setting lasts for this visit only */
    }
  };

  const say = useCallback((text, spoken) => {
    setMsg(text);
    if (spoken && voiceRef.current) speak(spoken);
  }, []);

  const flashKeys = (keys) => {
    setFlash(keys);
    setTimeout(() => setFlash([]), 1800);
  };

  const readBack = useCallback(
    (cardNow, keys) => {
      const bad = Object.entries(cardNow).filter(([, f]) => f.status === 'check');
      if (bad.length) {
        const names = bad.map(([k]) => FIELD_LABELS[k]).join(', ');
        setStage('capture');
        setReadback('');
        say(`${names}: the number did not look right. Please say it again.`, `${names} dobara boliye`);
        return;
      }
      const pending = keys ?? Object.keys(cardNow).filter((k) => cardNow[k].status === 'pending');
      const text = readbackText(cardNow, pending);
      setReadKeys(pending);
      setStage('readback');
      if (!text) {
        setReadback('');
        say('Nothing new to read back. Tap Haan to send, or speak more details.');
        return;
      }
      setReadback(text.replace(/ Sahi hai\?$/, ' Kya yeh sahi hai?'));
      say('Listen to the read-back. Say or tap Haan to confirm, or correct one value, e.g. “Nahi, BP 90 by 60”.', text);
    },
    [say],
  );

  const confirmAndSend = useCallback(() => {
    const { card: c, log: l, events: ev } = stateRef.current;
    const keys = Object.keys(c);
    if (!keys.length) return say('Nothing to send yet. Speak the patient update first.');
    if (keys.some((k) => c[k].status === 'check')) return readBack(c);
    const confirmed = Object.fromEntries(keys.map((k) => [k, { ...c[k], status: 'confirmed' }]));
    const allEvents = [...ev, { type: 'confirmed', at: Date.now(), text: 'Confirmed (Haan) → Sent to hospital' }];
    const h = {
      id: Date.now(),
      sentAt: Date.now(),
      fields: confirmed,
      log: l,
      events: allEvents,
      road: isRoadAccident(confirmed),
      ack: { seen: false, team: false, ready: false },
    };
    setCard(confirmed);
    setEvents(allEvents);
    setStage('sent');
    setReadback('');
    setEr((prev) => [h, ...prev]);
    setCopied(false);
    chime();
    say('Sent to the hospital ✓ Only confirmed details were sent. Start a new patient any time.', 'Hospital ko bhej diya');
    return undefined;
  }, [readBack, say]);

  const process = useCallback(
    (text) => {
      const { card: c, stage: st, readKeys: rk, log: l, events: ev } = stateRef.current;
      const p = parse(text);

      if (st === 'readback' || st === 'correction') {
        if (p.intent === 'confirm') return confirmAndSend();
        if (p.intent === 'deny') {
          setStage('correction');
          return say('Which value is wrong? Say only that value, e.g. “BP 90 by 60”.', 'Kaunsa galat hai? Sirf woh boliye.');
        }
        if (p.intent === 'none') return say('I did not catch a value, Haan or Naa. Please repeat.', 'Dobara boliye');
        // One-field correction: values already read back (and not disputed) become confirmed.
        const base = {};
        for (const [k, f] of Object.entries(c)) {
          base[k] = f.status === 'pending' && rk.includes(k) && !p.fields[k] ? { ...f, status: 'confirmed' } : f;
        }
        const { next, changes } = mergeFields(base, p.fields);
        const upd = Object.keys(p.fields).map((k) => ({
          type: 'updated',
          at: Date.now(),
          text: `Correction (crew): “${clip(text, 34)}” → Updated: ${FIELD_LABELS[k]} ${next[k].display}`,
        }));
        setCard(next);
        setLog([...l, ...changes]);
        setEvents([...ev, ...upd]);
        flashKeys(Object.keys(p.fields));
        return readBack(next, Object.keys(p.fields));
      }

      let base = c;
      let baseLog = l;
      let baseEv = ev;
      if (st === 'sent') {
        base = {};
        baseLog = [];
        baseEv = [];
      }
      if (p.intent === 'confirm') {
        if (Object.keys(base).length) return readBack(base);
        return say('Say the patient update first.');
      }
      if (p.intent === 'deny' || p.intent === 'none') {
        return say('No patient details found in that. Try: “BP 120 by 80, pulse 90”.');
      }
      const { next, changes } = mergeFields(base, p.fields);
      setCard(next);
      setLog([...baseLog, ...changes]);
      setEvents([...baseEv, ...capturedEvents(p.fields, text)]);
      setStage('capture');
      setReadback('');
      flashKeys(Object.keys(p.fields));
      const n = Object.keys(p.fields).length;
      const bad = Object.values(next).some((f) => f.status === 'check');
      return say(
        bad
          ? 'One number did not look right — it is marked “Please repeat”. Say it again.'
          : `${n} field${n > 1 ? 's' : ''} filled. Keep speaking, or tap Haan to hear the read-back.`,
      );
    },
    [confirmAndSend, readBack, say],
  );

  const handleUtterance = useCallback(
    (text, confidence, source) => {
      setHeard({ text, confidence, source });
      setLowConf(null);
      if (confidence != null && confidence < LOW_CONFIDENCE) {
        setLowConf({ text, confidence });
        say(
          `Not sure I heard that right (confidence ${Math.round(confidence * 100)}%). Please repeat — or tap Haan to use it anyway, Naa to discard.`,
          'Saaf nahi suna, dobara boliye',
        );
        return;
      }
      process(text);
    },
    [process, say],
  );

  const speech = useSpeech({ lang, onFinal: (t, c) => handleUtterance(t, c, 'Browser mic') });

  // ---- Guided demo: plays the whole story by itself (for judges and for the video) ----
  const [demo, setDemo] = useState(null); // null or 'Step x of 4 · ...'
  const demoRef = useRef(false);
  const typeOut = async (text) => {
    for (let i = 2; i < text.length; i += 3) {
      setHeard({ text: text.slice(0, i), confidence: null, source: 'Demo' });
      await wait(30);
    }
    setHeard({ text, confidence: null, source: 'Demo' });
  };
  const runDemo = async () => {
    if (demoRef.current) return;
    demoRef.current = true;
    speech.stop();
    reset();
    try {
      setDemo('Step 1 of 4 · Ambulance staff speak the patient details (Hindi + English)');
      await wait(500);
      const s1 = SAMPLES[0].text;
      await typeOut(s1);
      process(s1);
      await wait(2600);
      setDemo('Step 2 of 4 · The app reads every number back aloud to check it');
      readBack(stateRef.current.card);
      await wait(5200);
      setDemo('Step 3 of 4 · Staff fix one wrong number: only BP changes');
      const s2 = 'Nahi, BP 90 by 60';
      await typeOut(s2);
      process(s2);
      await wait(4200);
      setDemo('Step 4 of 4 · Staff say “Haan” → the hospital is alerted before the ambulance arrives');
      setHeard({ text: 'Haan', confidence: null, source: 'Demo' });
      confirmAndSend();
      await wait(4000);
    } finally {
      demoRef.current = false;
      setDemo(null);
    }
  };

  const onHaan = () => {
    if (lowConf) {
      const t = lowConf.text;
      setLowConf(null);
      process(t);
    } else if (stage === 'readback' || stage === 'correction') confirmAndSend();
    else if (Object.keys(card).length && stage !== 'sent') readBack(card);
  };
  const onNaa = () => {
    if (lowConf) {
      setLowConf(null);
      say('Discarded. Please say it again.', 'Dobara boliye');
    } else if (stage === 'readback') {
      setStage('correction');
      say('Which value is wrong? Say only that value, e.g. “BP 90 by 60”.', 'Kaunsa galat hai? Sirf woh boliye.');
    }
  };
  const reset = () => {
    setCard({});
    setLog([]);
    setEvents([]);
    setStage('capture');
    setHeard(null);
    setLowConf(null);
    setReadback('');
    setMsg(START_MSG);
  };
  const submitTyped = () => {
    if (!typed.trim()) return;
    handleUtterance(typed.trim(), null, 'Typed / Wispr Flow');
    setTyped('');
  };
  const copyWhatsapp = async () => {
    if (!er[0]) return;
    const text = whatsappText(er[0]);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
  };
  const onAck = (id, key) => setEr((list) => list.map((h) => (h.id === id ? { ...h, ack: { ...h.ack, [key]: !h.ack[key] } } : h)));

  // Spacebar = push-to-talk (ignored while typing in a box).
  useEffect(() => {
    const typing = (e) => ['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName);
    const down = (e) => {
      if (e.code !== 'Space' || typing(e)) return;
      e.preventDefault();
      if (!e.repeat) speech.start();
    };
    const up = (e) => {
      if (e.code !== 'Space' || typing(e)) return;
      e.preventDefault();
      speech.stop();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [speech.start, speech.stop]);

  useEffect(() => {
    if (sirenOn) {
      sirenRef.current = createSiren();
      sirenRef.current.start();
    }
    return () => sirenRef.current?.stop();
  }, [sirenOn]);

  const reviewing = stage === 'readback' || stage === 'correction';
  const haanReady = !!lowConf || reviewing || (Object.keys(card).length > 0 && stage === 'capture');
  const confPct = heard?.confidence != null ? Math.round(heard.confidence * 100) : null;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <img className="logo-img" src="/art/logo.webp" alt="SirenVaani: Ambulance Handover Co-pilot" />
          <div className="tagline">
            <strong>Ambulance staff speak. Hospital gets ready.</strong>
            <span>Speak &rsaquo; Check &rsaquo; Send to hospital</span>
          </div>
        </div>
        <div className="badges">
          <span className="badge mint">
            <Zap size={16} /> Live Demo
          </span>
          <span className="badge lav">
            <Languages size={16} /> Hindi &middot; English
          </span>
          <span className="badge blue">
            <KeyRound size={16} /> Free &middot; no keys
          </span>
          <span className="badge red">
            <ShieldCheck size={16} /> For ambulance staff
          </span>
        </div>
      </header>

      <main className="split">
        <section className="panel emt" aria-label="EMT console">
          <div className="emt-head">
            <Art name="ambulance" className="amb-art" fallback={<Ambulance size={46} className="amb-ic" />} />
            <div>
              <h2>AMBULANCE STAFF</h2>
              <p>The person treating the patient speaks here</p>
            </div>
            <span className="pill good duty">
              <i /> On Duty
            </span>
          </div>

          <div className="safety">
            <ShieldCheck size={18} /> Only writes down what staff say &middot; gives no medical advice &middot; not for the driver
          </div>

          <div className="langs" role="radiogroup" aria-label="Speech language">
            {LANGS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={langId === l.id}
                className={`lang-pill ${langId === l.id ? 'on' : ''}`}
                disabled={speech.listening}
                onClick={() => setLangId(l.id)}
              >
                {langId === l.id && <Check size={16} />} {l.label}
              </button>
            ))}
          </div>

          <button type="button" className={`demo-btn ${demo ? 'running' : ''}`} onClick={runDemo} disabled={!!demo}>
            <Play size={22} fill="currentColor" /> {demo ? 'Demo running…' : 'Play 30-second demo'}
            <small>{demo || 'no mic needed · shows the full flow'}</small>
          </button>

          <MicButton listening={speech.listening} hearing={speech.hearing} disabled={!!demo} onToggle={speech.toggle} />
          {speech.error && <p className="err">{speech.error}</p>}

          <div className="live-box">
            <Radio size={22} className="box-ic" />
            <div>
              <div className="box-label">
                What I heard {heard && !speech.listening && <small>&middot; {heard.source}</small>}
                {speech.listening && (
                  <span className="pill good small">
                    <i className="dot-live" /> Live
                  </span>
                )}
                {confPct != null && !speech.listening && (
                  <span className={`pill small ${confPct < LOW_CONFIDENCE * 100 ? 'amber' : 'good'}`}>confidence {confPct}%</span>
                )}
              </div>
              <p>{speech.listening ? speech.interim || '…' : heard?.text || '—'}</p>
            </div>
          </div>

          <div className={`rb-box ${readback ? 'on' : ''}`}>
            <Volume2 size={24} className="box-ic" />
            <div>
              <div className="box-label">
                App reads it back &middot; कृपया पुष्टि करें
                <button type="button" className={`voice-tg ${voiceOn ? 'on' : ''}`} onClick={toggleVoice} aria-pressed={voiceOn}>
                  {voiceOn ? '🔊 Voice on' : '🔇 Voice off'}
                </button>
              </div>
              <p>{readback || msg}</p>
              {!readback && Object.keys(card).length === 0 && !demo && (
                <div className="say-this">
                  <span>Say this:</span> &ldquo;{SAY_THIS}&rdquo;
                </div>
              )}
            </div>
          </div>

          <div className="hn">
            <button type="button" className="hn-btn haan" onClick={onHaan} disabled={!haanReady}>
              <Check size={30} strokeWidth={3} /> Haan <small>(Confirm)</small>
            </button>
            <button type="button" className="hn-btn naa" onClick={onNaa} disabled={!lowConf && stage !== 'readback'}>
              <X size={30} strokeWidth={3} /> Naa <small>(Correct)</small>
            </button>
          </div>

          <DraftCard card={card} flash={flash} />

          {stage === 'sent' && (
            <button type="button" className="btn wide" onClick={reset}>
              New patient
            </button>
          )}

          <details className="try" open>
            <summary>
              <Keyboard size={16} /> No mic? Try a sample, type, or dictate with Wispr Flow
            </summary>
            <div className="samples">
              {SAMPLES.map((s) => (
                <button key={s.label} type="button" className="chip-btn" onClick={() => handleUtterance(s.text, s.confidence ?? null, s.label)}>
                  {s.label}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={typed}
              aria-label="Type or dictate the update"
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitTyped();
                }
              }}
              placeholder="Click here and dictate with Wispr Flow, or type: BP assi by pachaas, pulse 128, then press Enter"
            />
            <div className="row-actions">
              <button type="button" className="btn small" onClick={submitTyped}>
                Use this text
              </button>
              <label className="siren">
                <input type="checkbox" checked={sirenOn} onChange={(e) => setSirenOn(e.target.checked)} /> Siren sound (try speaking over it)
              </label>
              {Object.keys(card).length > 0 && stage !== 'sent' && (
                <button type="button" className="btn small ghost" onClick={reset}>
                  Clear
                </button>
              )}
            </div>
          </details>
        </section>

        <ErDashboard handovers={er} onAck={onAck} onCopy={copyWhatsapp} copied={copied} onDemo={runDemo} demo={demo} />
      </main>

      <footer className="foot">
        Prototype for Build for Bharat 2026. The hospital screen is a demo and is not linked to any real hospital. The app stores nothing; speech
        recognition uses your browser&apos;s built-in service (in Chrome it is processed by Google). Do not enter real patient data.
      </footer>
    </div>
  );
}
