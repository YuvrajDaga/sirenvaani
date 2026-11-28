import { useCallback, useEffect, useRef, useState } from 'react';

// Browser side of the Sarvam AI integration. The key lives on the server (/api/*); the browser only sends audio/text.

export async function sarvamAvailable() {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    if (!r.ok) return false;
    return !!(await r.json()).sarvam;
  } catch {
    return false;
  }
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
        .then((r) => (r.ok ? r.json() : null))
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
  const token = ++sayToken;
  const parts = text.split(/(?<=[.?!])\s+/).filter(Boolean);
  const pending = parts.map(fetchVoice);
  for (const p of pending) {
    const url = await p;
    if (token !== sayToken) return; // a newer message started (or voice was stopped)
    if (!url) continue;
    const a = new Audio(url);
    current = a;
    await new Promise((resolve) => {
      a.onended = resolve;
      a.onerror = resolve;
      a.onpause = resolve;
      a.play().catch(resolve);
    });
    if (token !== sayToken) return;
  }
}

// ---- Microphone -> Sarvam speech-to-text (Saaras) ----
const SPEECH_LEVEL = 0.02; // loudness that counts as speaking
const SILENCE_MS = 1200; // stop after this much quiet once speech started
const NO_SPEECH_MS = 9000;
const MAX_MS = 25000; // Sarvam REST accepts up to 30 s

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

  const start = useCallback(async () => {
    if (run.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser cannot record audio. Use Chrome or Edge, or the typing box.');
      return;
    }
    setError('');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError('Microphone is blocked. Click the lock icon in the address bar, allow the microphone, then tap again.');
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
    let raf = 0;
    let done = false;
    let discard = false;

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      if (rec.state !== 'inactive') rec.stop();
    };
    const tick = () => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      const level = Math.sqrt(sum / data.length);
      const now = Date.now();
      if (level > SPEECH_LEVEL) {
        lastLoud = now;
        if (!spoke) {
          spoke = true;
          setHearing(true);
        }
      }
      if ((spoke && now - lastLoud > SILENCE_MS) || (!spoke && now - t0 > NO_SPEECH_MS) || now - t0 > MAX_MS) return finish();
      raf = requestAnimationFrame(tick);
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
        if (!r.ok) return setError(j.error || 'Speech service error. Try again, or use the typing box.');
        // Empty result = only noise was recorded (a beep, a door, the app's own voice fading out).
        // Stay quiet instead of showing an error; hands-free simply listens again.
        if (!j.text) return undefined;
        onFinalRef.current?.(j.text, null);
      } catch {
        setInterim('');
        setError('No internet connection to the speech service. Use the typing box.');
      }
    };

    run.current = { finish, cancel: () => { discard = true; finish(); } };
    rec.start(250);
    setListening(true);
    setInterim('');
    raf = requestAnimationFrame(tick);
  }, []);

  const toggle = useCallback(() => (run.current ? stop() : start()), [start, stop]);
  useEffect(() => () => run.current?.finish(), []);

  return { supported: true, listening, hearing, interim, error, start, stop, cancel, toggle, setError };
}
