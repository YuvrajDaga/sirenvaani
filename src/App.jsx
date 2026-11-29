import { useCallback, useEffect, useRef, useState } from 'react';
import { Zap, Languages, KeyRound, ShieldCheck, Radio, Volume2, Check, X, Keyboard, Play, Ambulance } from 'lucide-react';
import { parse } from './parser/parse.js';
import { FIELD_LABELS } from './parser/vitals.js';
import { useSpeech } from './lib/useSpeech.js';
import { sarvamAvailable, sarvamSay, stopSarvamVoice, useSarvamSpeech, setAppTalking, setPauseForStage, onSarvamDown } from './lib/sarvamClient.js';
import { chime, createSiren, playClip, preloadClips, stopClips, clipLength } from './lib/audio.js';
import { readbackText, repeatText, whatsappText, isRoadAccident } from './lib/handover.js';
import Art from './components/Art.jsx';
import MicButton from './components/MicButton.jsx';
import DraftCard from './components/DraftCard.jsx';
import ErDashboard from './components/ErDashboard.jsx';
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
    label: 'Hinglish',
    text: 'Road accident NH-62, male 35, head injury, BP assi by pachaas, pulse 128, oxygen level 94, oxygen started, 8 minute mein pahunchenge',
  },
  {
    label: 'Hindi',
    text: 'सड़क दुर्घटना, पुरुष 35 साल, सिर में चोट, बीपी अस्सी बाय पचास, पल्स 128, ऑक्सीजन शुरू, 8 मिनट में पहुंचेंगे',
  },
  { label: 'Unclear', text: 'BP assi by ... pulse ek sau', confidence: 0.42 },
  { label: 'Fix BP', text: 'Nahi, BP 90 by 60' },
];

export const SAY_THIS = 'Road accident, male 35, head injury, BP assi by pachaas, pulse ek sau atthaais, oxygen chauraanve, oxygen start kiya, aath minute mein pahunchenge';
const START_MSG = 'Say: “BP assi by pachaas, pulse 128…” then “Haan”';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Which pre-recorded Sulafat clip matches what the app wants to say.
const DEMO_FIELDS = parse(SAMPLES[0].text).fields;
const DEMO_READBACK = readbackText(DEMO_FIELDS, Object.keys(DEMO_FIELDS), { short: false });
const FIX_READBACK = 'Blood pressure 90 by 60. Kya yeh sahi hai?';
function clipFor(spoken) {
  if (spoken === DEMO_READBACK) return 'readback_demo';
  if (spoken === FIX_READBACK) return 'readback_fix';
  if (/\d/.test(spoken)) return 'check'; // has the crew's own numbers: spoken live, e.g. "Blood pressure 90 by 7 suna…"
  if (/poori details|haan ya nahi|naya patient/i.test(spoken)) return 'check'; // spoken live (no recorded clip for these)
  if (/dobara|saaf nahi/i.test(spoken)) return 'repeat';
  if (/kaunsa/i.test(spoken)) return 'which';
  if (/bhej diya/i.test(spoken)) return 'sent';
  return 'check'; // any other numbers: "please check the numbers on screen"
}
/** Browser's own voice (free, works offline in Chrome/Edge). Resolves when finished. */
function speakBrowser(text) {
  return new Promise((resolve) => {
    const synth = typeof window !== 'undefined' && window.speechSynthesis;
    if (!synth || !text) return resolve();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    u.voice = voices.find((v) => /en-IN/i.test(v.lang)) || voices.find((v) => /hi-IN/i.test(v.lang)) || null;
    u.lang = u.voice?.lang || 'en-IN';
    u.rate = 1.1;
    u.onend = resolve;
    u.onerror = resolve;
    synth.speak(u);
    setTimeout(resolve, 20000); // never wait forever
  });
}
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
  const [demo, setDemo] = useState(null); // null or 'Step x of 4 · ...'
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
  // Sarvam AI (Indian speech models) when a key is set on the server; otherwise the browser's own speech.
  const [sarvamOn, setSarvamOn] = useState(false);
  const sarvamRef = useRef(false);
  sarvamRef.current = sarvamOn;
  useEffect(() => {
    sarvamAvailable().then(setSarvamOn);
    onSarvamDown(() => setSarvamOn(false)); // no credits / bad key: browser speech from now on
  }, []);
  const stateRef = useRef();
  const lastSentId = useRef(null); // the patient just sent to the hospital
  const updatingId = useRef(null); // set while the staff add a late detail (e.g. the time) to that patient
  stateRef.current = { card, stage, readKeys, log, events, lowConf, lang };

  // Read-back voice: pre-recorded natural voice clips, ON by default (can be muted).
  const [voiceOn, setVoiceOn] = useState(() => {
    try {
      return localStorage.getItem('sv-voice') !== 'off';
    } catch {
      return true;
    }
  });
  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;
  useEffect(() => preloadClips(), []);
  // Opening the link with #demo plays the guided demo straight away (handy for judges and for recording the video).
  useEffect(() => {
    if (window.location.hash === '#demo') setTimeout(() => runDemoRef.current?.(), 600);
  }, []);
  const runDemoRef = useRef(null);
  useEffect(() => setPauseForStage(stage), [stage]); // longer pause allowed while giving details
  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    if (!next) {
      stopClips();
      stopSarvamVoice();
    }
    try {
      localStorage.setItem('sv-voice', next ? 'on' : 'off');
    } catch {
      /* storage blocked: setting lasts for this visit only */
    }
  };

  const lastClip = useRef(Promise.resolve()); // the demo waits for the app's reply to finish
  const [speaking, setSpeaking] = useState(false); // the app's voice is playing
  const converseRef = useRef(null); // voice conversation loop (defined below)
  const say = useCallback((text, spoken) => {
    setMsg(text);
    if (!spoken || !voiceRef.current) {
      lastClip.current = Promise.resolve();
      return;
    }
    const clip = clipFor(spoken);
    // Pre-recorded clips for fixed sentences; Sarvam speaks the crew's own numbers live.
    // The mic stays closed while the app talks (setAppTalking); a recording in progress is dropped.
    const talk = setAppTalking(true);
    const p = clip === 'check' && sarvamRef.current
      ? (stopClips(), sarvamSay(spoken).then((ok) => (ok ? undefined : speakBrowser(spoken))))
      : clip === 'check'
        ? speakBrowser(spoken) // no Sarvam: the browser's own voice reads the numbers (correct words, plainer voice)
        : playClip(clip);
    setSpeaking(true);
    lastClip.current = p.finally(() => {
      setAppTalking(false, talk);
      setSpeaking(false);
    });
  }, []);

  const flashKeys = (keys) => {
    setFlash(keys);
    setTimeout(() => setFlash([]), 1800);
  };

  const readBack = useCallback(
    (cardNow, keys) => {
      const bad = Object.entries(cardNow).filter(([, f]) => f.status === 'check');
      if (bad.length) {
        const r = repeatText(cardNow);
        setStage('capture');
        setReadback('');
        say(r.text, r.spoken);
        return;
      }
      // Full read-back (after the staff finish speaking) = every value on the card, so nothing said earlier
      // is left out. A correction reads back only the changed value.
      const pending = keys ?? Object.keys(cardNow).filter((k) => cardNow[k].status !== 'confirmed' || !demoRef.current);
      const text = readbackText(cardNow, pending, { short: !demoRef.current, missing: !keys && !demoRef.current });
      setReadKeys(pending);
      setStage('readback');
      if (!text) {
        setReadback('');
        say('Nothing new to read back. Tap Haan to send, or speak more details.');
        return;
      }
      setReadback(text);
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
    const updating = updatingId.current;
    const h = {
      id: updating || Date.now(),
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
    setEr((prev) => (updating && prev.some((x) => x.id === updating) ? prev.map((x) => (x.id === updating ? { ...h, updated: true } : x)) : [h, ...prev]));
    lastSentId.current = h.id;
    updatingId.current = null;
    setCopied(false);
    chime();
    say(updating ? 'Updated at the hospital ✓' : 'Sent to the hospital ✓ Press “New patient” for the next one.', 'Hospital ko bhej diya');
    return undefined;
  }, [readBack, say]);

  const process = useCallback(
    (text) => {
      const { card: c, stage: st, readKeys: rk, log: l, events: ev } = stateRef.current;
      const p = parse(text);

      if (st === 'readback' || st === 'correction') {
        if (p.intent === 'confirm') return confirmAndSend();
        if (p.intent === 'denyAll') {
          // Everything was wrong: clear the card so the old numbers are not read back again.
          setCard({});
          setLog([]);
          setStage('capture');
          setReadback('');
          return say('OK. Say all the patient details again.', 'Theek hai. Poori details dobara boliye.');
        }
        if (p.intent === 'deny') {
          setStage('correction');
          return say('Which value is wrong? Say only that value, e.g. “BP 90 by 60”.', 'Kaunsa galat hai? Sirf woh boliye.');
        }
        if (p.intent === 'none') return say('Say “Haan” if it is correct, or “Nahi” and the right number.', 'Haan ya nahi boliye.');
        // One-field correction: values already read back (and not disputed) become confirmed.
        const base = {};
        for (const [k, f] of Object.entries(c)) {
          base[k] = f.status === 'pending' && rk.includes(k) && !p.fields[k] ? { ...f, status: 'confirmed' } : f;
        }
        const { next, changes } = mergeFields(base, p.fields);
        const added = Object.keys(p.fields).filter((k) => !c[k]); // something new, e.g. the time said later
        const upd = Object.keys(p.fields).map((k) => ({
          type: 'updated',
          at: Date.now(),
          text: `${c[k] ? 'Correction' : 'Added'} (crew): “${clip(text, 34)}” → ${FIELD_LABELS[k]} ${next[k].display}`,
        }));
        setCard(next);
        setLog([...l, ...changes]);
        setEvents([...ev, ...upd]);
        flashKeys(Object.keys(p.fields));
        // New details: read back the WHOLE updated report (nothing seems to disappear).
        // A pure correction ("Nahi, BP nabbe by saath"): read back only the corrected value.
        return added.length ? readBack(next) : readBack(next, Object.keys(p.fields));
      }

      let base = c;
      let baseLog = l;
      let baseEv = ev;
      if (st === 'sent') {
        // Said after "Haan" (a forgotten time, a new BP...): it UPDATES the same patient, all earlier details stay.
        // A new patient starts only with the "New patient" button or by saying "naya patient" / "new patient".
        const wantsNew = /naya\s*patient|nayaa\s*patient|new\s*patient|next\s*patient|agla\s*patient|dusra\s*patient|नया\s*(?:मरीज|पेशेंट)|अगला\s*(?:मरीज|पेशेंट)/i.test(text);
        if (wantsNew && !Object.keys(p.fields).length) {
          // "Naya patient" alone: clear the screen and wait for the new patient's details.
          lastSentId.current = null;
          updatingId.current = null;
          setCard({});
          setLog([]);
          setEvents([]);
          setStage('capture');
          setReadback('');
          return say('New patient. Say the details.', 'Naya patient. Details boliye.');
        }
        if (!wantsNew && lastSentId.current) {
          updatingId.current = lastSentId.current;
        } else {
          updatingId.current = null;
          base = {};
          baseLog = [];
          baseEv = [];
        }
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
      if (bad) {
        // Say back exactly what was heard, so the staff know which number to repeat.
        const r = repeatText(next);
        return say(r.text, r.spoken);
      }
      return say(`${n} field${n > 1 ? 's' : ''} filled. Keep speaking, or tap Haan to hear the read-back.`);
    },
    [confirmAndSend, readBack, say],
  );

  const handleUtterance = useCallback(
    (text, confidence, source) => {
      const fromMic = source === 'Mic' || source === 'Browser mic';
      // Echo guard: if the mic picked up the app's own read-back from the speakers, ignore it and listen again.
      if (fromMic && /^\W*sahi\s*hai\W*$|haan ya nahi boliye|poori details dobara|naya patient\W*details boliye|kya\s*(?:yeh|ye)\s*sahi|क्या\s*(?:यह|ये)\s*सही|bhej diya|भेज दिया|kaunsa|कौनसा|कौन सा|sirf (?:woh|vo)|dobara boliye|saaf nahi suna/i.test(text)) {
        setHeard({ text, confidence, source: 'ignored: app voice heard by the mic' });
        if (stateRef.current.stage !== 'sent') setTimeout(() => speechRef.current?.start(), 150); // 30 Nov: was 600 ms; reopen fast so the first "Haan" is heard
        return;
      }
      setEr((list) => list.filter((h) => !h.example));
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
      // Like the demo: after the crew speaks, the app answers by voice and (for the mic) listens again by itself.
      if (!/demo/i.test(source)) converseRef.current?.(source === 'Mic' || source === 'Browser mic');
    },
    [process, say],
  );

  const browserSpeech = useSpeech({ lang, onFinal: (t, c) => handleUtterance(t, c, 'Browser mic') });
  const sarvamSpeech = useSarvamSpeech({ onFinal: (t) => handleUtterance(t, null, 'Mic') });
  const speech = sarvamOn ? sarvamSpeech : browserSpeech;
  const speechRef = useRef(speech);
  speechRef.current = speech;

  // Hands-free: one tap turns it on; after that the mic re-opens by itself whenever the app is quiet.
  const [handsFree, setHandsFree] = useState(false);
  const tapMic = () => {
    // Tapping while the app is talking = "let me speak now": stop the voice and listen at once.
    if (speaking) {
      stopClips();
      stopSarvamVoice();
      window.speechSynthesis?.cancel();
      setAppTalking(false);
      setHandsFree(true);
      setTimeout(() => speechRef.current.start(), 150);
      return;
    }
    if (handsFree) {
      setHandsFree(false);
      speech.cancel?.();
    } else {
      setHandsFree(true);
      speech.start();
    }
  };
  useEffect(() => {
    if (!handsFree || demo || speech.listening || speech.interim || speaking) return undefined;
    if (speech.error && !/did not hear/i.test(speech.error)) return undefined; // mic blocked etc.: stop looping
    const t = setTimeout(() => speechRef.current.start(), 150); // 30 Nov: was 500 ms; the mic opens right after the read-back, so "Haan" is caught the first time
    return () => clearTimeout(t);
  }, [handsFree, demo, speech.listening, speech.interim, speech.error, speaking]);

  // Conversation loop: details -> app reads back -> mic opens for "Haan" / "Nahi + number" -> sent.
  const autoListens = useRef(0);
  converseRef.current = async (autoMic) => {
    await wait(150); // let the screen update first
    let st = stateRef.current;
    const needsRepeat = Object.values(st.card).some((f) => f.status === 'check');
    if (st.stage === 'capture' && Object.keys(st.card).length && !needsRepeat) readBack(st.card);
    await lastClip.current;
    await wait(500); // let the speaker go quiet so the mic does not hear the app's own voice
    st = stateRef.current;
    if (!autoMic || demoRef.current) return;
    const waitingForAnswer = st.stage === 'readback' || st.stage === 'correction' || (st.stage === 'capture' && needsRepeat);
    if (waitingForAnswer && autoListens.current < 6) {
      autoListens.current += 1;
      speechRef.current.start();
    } else autoListens.current = 0;
  };

  // ---- Guided demo: plays the whole story by itself (for judges and for the video) ----
  const demoRef = useRef(false);
  const [demoMic, setDemoMic] = useState(false); // mic shows "on" while the staff voice plays
  // Words appear on screen while they are being spoken (spread over the clip's length).
  const typeOut = async (text, ms) => {
    const steps = Math.max(1, Math.ceil(text.length / 3));
    for (let i = 1; i <= steps; i++) {
      setHeard({ text: text.slice(0, i * 3), confidence: null, source: 'Ambulance staff (demo)' });
      await wait(ms / steps);
    }
    setHeard({ text, confidence: null, source: 'Ambulance staff (demo)' });
  };
  // The ambulance staff member speaks (real recorded voice) with the mic on.
  const staffSays = async (clipName, text) => {
    setDemoMic(true);
    const secs = await clipLength(clipName);
    const voice = voiceRef.current ? playClip(clipName) : Promise.resolve();
    await typeOut(text, Math.max(600, secs * 1000 - 200));
    await voice;
    setDemoMic(false);
  };
  // The app's spoken reply (or a short pause if voice is muted).
  const appReply = async () => {
    await lastClip.current;
    await wait(voiceRef.current ? 500 : 2200);
  };
  runDemoRef.current = () => runDemo();
  const runDemo = async () => {
    if (demoRef.current) return;
    demoRef.current = true;
    speech.stop();
    reset();
    try {
      setDemo('Step 1 of 4 · 🎤 Mic on: ambulance staff speak the patient details');
      await wait(400);
      const s1 = SAMPLES[0].text;
      await staffSays('staff_1', s1);
      process(s1);
      await wait(900);
      setDemo('Step 2 of 4 · 🔊 The app reads every number back: “Kya yeh sahi hai?”');
      readBack(stateRef.current.card);
      await appReply();
      setDemo('Step 3 of 4 · 🎤 Staff fix one wrong number: “Nahi, BP 90 by 60”');
      const s2 = 'Nahi, BP 90 by 60';
      await staffSays('staff_2', s2);
      process(s2);
      await appReply();
      setDemo('Step 4 of 4 · 🎤 Staff say “Haan” → 🔊 the hospital is alerted');
      await staffSays('staff_3', 'Haan');
      confirmAndSend();
      await appReply();
      await wait(2500);
    } finally {
      setDemoMic(false);
      demoRef.current = false;
      setDemo(null);
    }
  };

  const onHaan = () => {
    speechRef.current?.cancel?.();
    if (lowConf) {
      const t = lowConf.text;
      setLowConf(null);
      process(t);
    } else if (stage === 'readback' || stage === 'correction') confirmAndSend();
    else if (Object.keys(card).length && stage !== 'sent') readBack(card);
  };
  const onNaa = async () => {
    speechRef.current?.cancel?.(); // stop the mic so it cannot hear the app's question
    if (lowConf) {
      setLowConf(null);
      say('Discarded. Please say it again.', 'Dobara boliye');
    } else if (stage === 'readback' || stage === 'correction') {
      setStage('correction');
      say('Which value is wrong? Say only that value, e.g. “BP 90 by 60”.', 'Kaunsa galat hai? Sirf woh boliye.');
    } else return;
    await lastClip.current;
    await wait(900);
    if (!demoRef.current) speechRef.current?.start(); // listen for the right number
  };
  const reset = () => {
    clearExample();
    lastSentId.current = null;
    updatingId.current = null;
    setCard({});
    setLog([]);
    setEvents([]);
    setStage('capture');
    setHeard(null);
    setLowConf(null);
    setReadback('');
    setMsg(START_MSG);
  };
  // On opening, show one complete EXAMPLE patient so everything is visible without clicking (clearly marked "Example").
  const loadExample = () => {
    const f = parse(SAMPLES[0].text).fields;
    const fixed = parse('BP 90 by 60').fields.bp;
    const now = Date.now();
    const fields = Object.fromEntries(Object.entries({ ...f, bp: fixed }).map(([k, v]) => [k, { ...v, status: 'confirmed' }]));
    const evs = [
      ...['bp', 'pulse', 'spo2'].map((k) => ({ type: 'captured', at: now - 60000, text: `Heard: “${f[k].heard}” → Parsed: ${FIELD_LABELS[k]} ${f[k].display}` })),
      { type: 'updated', at: now - 40000, text: `Correction (crew): “Nahi, BP 90 by 60” → Updated: ${FIELD_LABELS.bp} ${fixed.display}` },
      { type: 'confirmed', at: now - 30000, text: 'Confirmed (Haan) → Sent to hospital' },
    ];
    const lg = [{ key: 'bp', label: FIELD_LABELS.bp, from: f.bp.display, to: fixed.display, at: now - 40000 }];
    setCard(fields);
    setEvents(evs);
    setLog(lg);
    setStage('sent');
    setHeard({ text: 'Haan', confidence: null, source: 'Example' });
    setMsg('This is an example patient. Press ▶ Play 30-second demo, or tap the mic for a new patient.');
    setEr([{ id: now, sentAt: now - 30000, fields, log: lg, events: evs, road: true, ack: { seen: false, team: false, ready: false }, example: true }]);
  };
  const clearExample = () => setEr((list) => list.filter((h) => !h.example));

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

          <MicButton listening={speech.listening || demoMic || handsFree} hearing={speech.hearing || demoMic} disabled={!!demo} onToggle={tapMic} />
          {!demo && (
            <p className={`turn ${speech.listening ? 'mic' : speaking ? 'spk' : ''}`} aria-live="polite">
              {!handsFree && !speech.listening
                ? stage === 'sent'
                  ? '✅ Sent to the hospital. Tap the mic once for hands-free.'
                  : '🎤 Tap the mic once — then just talk, no more buttons'
                : speech.listening
                ? speech.hearing
                  ? '🎤 Listening… stop talking for a moment to finish'
                  : '🎤 Speak now'
                : speech.interim
                  ? `✍️ ${speech.interim}`
                  : speaking
                    ? '🔊 Reading back — tap the mic to speak now'
                    : stage === 'readback' || stage === 'correction'
                      ? '🎤 Now say “Haan” — or “Nahi” + the right number'
                      : stage === 'sent'
                        ? '✅ Sent to the hospital. Say the next patient’s details any time.'
                        : '🎤 Say the patient details'}
            </p>
          )}
          {speech.error && <p className="err">{speech.error}</p>}

          <div className="live-box">
            <Radio size={22} className="box-ic" />
            <div>
              <div className="box-label">
                What I heard {heard && !speech.listening && <small>&middot; {heard.source}</small>}                {speech.listening && (
                  <span className="pill good small">
                    <i className="dot-live" /> Live
                  </span>
                )}
                {confPct != null && !speech.listening && (
                  <span className={`pill small ${confPct < LOW_CONFIDENCE * 100 ? 'amber' : 'good'}`}>confidence {confPct}%</span>
                )}
              </div>
              {!speech.listening && heard?.text && <p className="heard-full">{heard.text}</p>}
              {speech.listening ? (
                <p>{speech.interim || '…'}</p>
              ) : (
                <input
                  className="heard-input"
                  value={typed}
                  disabled={!!demo}
                  aria-label="Speak with Wispr Flow or type the patient update"
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitTyped();
                    }
                  }}
                  placeholder={heard?.text || 'Click here, then speak with Wispr Flow (or type) and press Enter'}
                />
              )}
              <small className="wispr-hint">🎙️ Wispr Flow works here: click the box, hold your Wispr Flow key, speak, press Enter</small>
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
            <button type="button" className="hn-btn naa" onClick={onNaa} disabled={!lowConf && stage !== 'readback' && stage !== 'correction'}>
              <X size={30} strokeWidth={3} /> Naa <small>(Correct)</small>
            </button>
          </div>

          <DraftCard card={card} flash={flash} sent={stage === 'sent'} />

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
