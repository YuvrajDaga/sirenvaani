import { useCallback, useEffect, useRef, useState } from 'react';

// Browser side of the Sarvam AI integration. The key lives on the server (/api/*); the browser only sends audio/text.

export async function sarvamAvailable() {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    if (!r.ok) return false;
    const j = await r.json();
    voiceDown = j.voice === false;
    return !!j.sarvam;
  } catch {
    return false;
  }
}

// When Sarvam cannot be used (no credits, bad key) the app switches to the browser's own free speech by itself.
let downHandler = null;
export function onSarvamDown(fn) {
  downHandler = fn;
}
const reportDown = () => downHandler?.();
let voiceDown = false;
export function setVoiceDown(v) {
  voiceDown = v;
}

// ---- Read-back voice (Sarvam Bulbul): speaks ANY text, e.g. the numbers the crew just said ----
const ttsCache = new Map();
let sayToken = 0;
let current = null;
export function stopSarvamVoice() {
  sayToken += 1;
  if (current) {
    current.pause();
    current = null;
  }
}
function fetchVoice(text) {
  if (!ttsCache.has(text)) {
    ttsCache.set(
      text,
      fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
        .then((r) => {
          if (r.status === 402 || r.status === 503) {
            ttsCache.delete(text);
            voiceDown = true; // browser voice from now on (listening is not affected)
          }
          return r.ok ? r.json() : null;
        })
        .then((j) => (j?.audio ? `data:audio/wav;base64,${j.audio}` : null))
        .catch(() => null),
    );
  }
  return ttsCache.get(text);
}
/** Speak text in a natural Indian voice, sentence by sentence (all requested at once, so it starts in ~0.5 s).
 *  Resolves when finished (or on any error, so the app never gets stuck). */
export async function sarvamSay(text) {
  stopSarvamVoice();
  if (voiceDown) return false; // no Sarvam voice: the caller uses the browser voice at once
  const token = ++sayToken;
  // Small parts of 2 sentences, all requested at once: each is ready in under ~1 s, so the voice
  // never stops in the middle (one long part took 2.5 s and left a silent gap after the first word).
  const all = text.split(/(?<=[.?!])\s+/).filter(Boolean);
  const parts = [];
  if (all.length) parts.push(all[0]); // first sentence alone: the voice starts in ~0.6 s
  for (let k = 1; k < all.length; k += 2) parts.push(all.slice(k, k + 2).join(' '));
  const pending = parts.map(fetchVoice);
  let played = 0;
  for (const p of pending) {
    const url = await p;
    if (token !== sayToken) return true; // a newer message started (or voice was stopped)
    if (!url) continue;
    played += 1;
    const a = new Audio(url);
    current = a;
    await new Promise((resolve) => {
      a.onended = resolve;
      a.onerror = resolve;
      a.onpause = resolve;
      a.play().catch(resolve);
    });
    if (token !== sayToken) return true;
  }
  return played > 0; // false = no Sarvam voice: the caller speaks it with the browser voice instead
}

// ---- Microphone -> Sarvam speech-to-text (Saaras) ----
const SPEECH_LEVEL = 0.02; // lowest loudness that can count as speaking (raised automatically in a noisy room)
const SPEECH_RUN_MS = 100; // a sound counts as speech after 100 ms (every spoken syllable is longer; a click is not).
// Fixed level 0.02, the same that heard Yuvraj's voice before. (An "auto room-noise" level was tried on 28 Nov and
// REMOVED: it measured the first 0.3 s, and people start talking at once, so it took their voice as noise.)
// How long a pause ends a turn (30 Nov 2026: shortened for speed, every second counts in an ambulance).
// Giving details: 1.0 s (still enough for "BP assi by pachaas... pulse..."). Answering "Haan": 0.7 s.
// A correction ("Nahi, BP nabbe by saath"): 0.9 s, because it is a full sentence. The app sets this for each stage.
let silenceMs = 1000;
export function setPauseForStage(stage) {
  silenceMs = stage === 'readback' ? 700 : stage === 'correction' ? 900 : 1000;
}
const NO_SPEECH_MS = 9000;
const MAX_MS = 20000; // hard stop well under Sarvam's 30 s limit (a timer, so it also works in a background tab)
const MAX_EMPTY = 3; // after 3 noise-only recordings in a row, stop hands-free instead of looping

// While the app itself is speaking, the mic must stay closed (otherwise it hears its own read-back).
let appTalking = false;
let talkId = 0;
/** on=true returns an id; pass that id back with on=false. Only the newest message can reopen the mic. */
export function setAppTalking(on, id) {
  if (on) {
    appTalking = true;
    talkId += 1;
    return talkId;
  }
  if (id === undefined || id === talkId) appTalking = false;
  return talkId;
}
let emptyInRow = 0;

/** Short, friendly messages instead of raw service errors (judges and staff see these). */
function friendly(msg) {
  if (/duration|30 seconds|too long/i.test(msg || '')) return 'That was too long. Please speak in short parts (under 20 seconds).';
  if (/rate|limit|429|busy/i.test(msg || '')) return 'Speech service is busy. Wait a moment, or use the typing box.';
  return 'Could not reach the speech service. Please say it again, or use the typing box.';
}

/** Same interface as the browser-speech hook: tap to start, stops by itself after a pause. */
export function useSarvamSpeech({ onFinal }) {
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const run = useRef(null);
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');

  const stop = useCallback(() => run.current?.finish(), []);
  const cancel = useCallback(() => run.current?.cancel(), []);

  const starting = useRef(false); // set at once, so two quick start() calls cannot open two recordings
  const start = useCallback(async () => {
    if (run.current || starting.current || appTalking) return;
    starting.current = true;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser cannot record audio. Use Chrome or Edge, or the typing box.');
      starting.current = false;
      return;
    }
    setError('');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError('Microphone is blocked. Click the lock icon in the address bar, allow the microphone, then tap again.');
      starting.current = false;
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    const t0 = Date.now();
    let spoke = false;
    let lastLoud = 0;
    let runStart = 0; // when the current unbroken loud stretch began
    let timer = 0;
    let hardStop = 0;
    let done = false;
    let discard = false;

    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(timer);
      clearTimeout(hardStop);
      if (rec.state !== 'inactive') rec.stop();
    };
    const tick = () => {
      if (appTalking) { discard = true; return finish(); } // the app started speaking: drop this recording
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      const level = Math.sqrt(sum / data.length);
      const now = Date.now();
      if (level > SPEECH_LEVEL) {
        if (!runStart || now - lastLoud > 150) runStart = now; // a gap of more than 150 ms starts a new stretch
        lastLoud = now;
        if (!spoke && now - runStart >= SPEECH_RUN_MS) {
          spoke = true;
          setHearing(true);
        }
      }
      if ((spoke && now - lastLoud > silenceMs) || (!spoke && now - t0 > NO_SPEECH_MS)) finish();
    };

    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
      run.current = null;
      setListening(false);
      setHearing(false);
      if (discard) {
        setInterim('');
        return;
      }
      if (!spoke) {
        setInterim('');
        return; // nothing said: the app simply listens again
      }
      setInterim('Writing what you said…');
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const r = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
        const j = await r.json().catch(() => ({}));
        setInterim('');
        if (r.status === 402 || r.status === 503) {
          reportDown();
          return setError('Switched to the browser speech. Please say it again.');
        }
        if (!r.ok) return setError(friendly(j.error));
        // Empty result = only noise was recorded (a beep, a door, the app's own voice fading out).
        // Stay quiet instead of showing an error; hands-free simply listens again.
        if (!j.text) {
          emptyInRow += 1;
          if (emptyInRow >= MAX_EMPTY) {
            emptyInRow = 0;
            return setError('Too much background noise. Tap the mic and speak close to it.');
          }
          return undefined;
        }
        emptyInRow = 0;
        onFinalRef.current?.(j.text, null);
      } catch {
        setInterim('');
        setError('No internet connection to the speech service. Use the typing box.');
      }
    };

    run.current = { finish, cancel: () => { discard = true; finish(); } };
    starting.current = false;
    rec.start(250);
    setListening(true);
    setInterim('');
    timer = setInterval(tick, 50);
    hardStop = setTimeout(finish, MAX_MS);
  }, []);

  const toggle = useCallback(() => (run.current ? stop() : start()), [start, stop]);
  useEffect(() => () => run.current?.finish(), []);

  return { supported: true, listening, hearing, interim, error, start, stop, cancel, toggle, setError };
}
