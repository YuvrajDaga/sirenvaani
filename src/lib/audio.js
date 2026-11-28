// Small sounds made with the Web Audio API (no audio files, no licences needed) + spoken read-back.

let ctx;
function audio() {
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Short two-tone ER chime when a confirmed handover arrives. */
export function chime() {
  try {
    const c = audio();
    const t = c.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const s = t + i * 0.18;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.25, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.35);
      o.connect(g).connect(c.destination);
      o.start(s);
      o.stop(s + 0.4);
    });
  } catch {
    /* audio not available */
  }
}

/** A synthetic wailing siren so anyone can try speaking over noise ("try it yourself"). */
export function createSiren() {
  let osc;
  let lfo;
  let gain;
  return {
    start() {
      const c = audio();
      osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 900;
      lfo = c.createOscillator();
      lfo.frequency.value = 0.45;
      const depth = c.createGain();
      depth.gain.value = 320;
      lfo.connect(depth).connect(osc.frequency);
      gain = c.createGain();
      gain.gain.value = 0.06;
      osc.connect(gain).connect(c.destination);
      osc.start();
      lfo.start();
    },
    stop() {
      try {
        osc?.stop();
        lfo?.stop();
      } catch {
        /* already stopped */
      }
      osc = lfo = gain = null;
    },
  };
}

// ---- Read-back voice ----
// Chrome loads its voice list a moment after the page opens. If we speak before that, the browser falls back to
// the default system voice (often an English Windows voice reading Hindi words, which sounds very bad).
// So we keep the list updated and always pick the most natural Hindi / Indian-English voice available.
const hasSynth = typeof window !== 'undefined' && 'speechSynthesis' in window;
let voices = [];
const listeners = new Set();
function loadVoices() {
  voices = window.speechSynthesis.getVoices();
  listeners.forEach((fn) => fn());
}
if (hasSynth) {
  loadVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}
export const onVoicesChanged = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function score(v) {
  const name = v.name.toLowerCase();
  const lang = (v.lang || '').toLowerCase().replace('_', '-');
  let s;
  if (lang.startsWith('hi')) s = 50;
  else if (lang === 'en-in') s = 35;
  else return -1; // never read Hindi words with a US/UK voice
  if (name.includes('natural')) s += 40; // Edge: Microsoft Swara / Madhur / Neerja (Natural)
  if (name.includes('google')) s += 30; // Chrome: Google हिन्दी
  if (name.includes('online')) s += 10;
  if (/kalpana|hemant|heera|ravi/.test(name)) s -= 25; // old robotic Windows voices: last resort only
  return s;
}

/** The best Hindi / Indian-English voice in this browser, or null. */
export function bestVoice() {
  let best = null;
  let top = 0;
  for (const v of voices) {
    const s = score(v);
    if (s > top) {
      top = s;
      best = v;
    }
  }
  return best;
}

/** Speak text aloud with the best available voice. Returns false if there is no suitable voice. */
export function speak(text) {
  if (!hasSynth || !text) return false;
  const voice = bestVoice();
  if (!voice) return false; // better silent than an English voice mangling Hindi
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = /natural|google/i.test(voice.name) ? 1 : 0.9;
  u.pitch = 1;
  synth.speak(u);
  return true;
}

export function stopSpeaking() {
  if (hasSynth) window.speechSynthesis.cancel();
}

// ---- Pre-recorded read-back clips (Gemini "Sulafat" voice, recorded once, shipped in /public/voice) ----
// They play instantly, need no key and no network call to a speech service.
export const CLIPS = ['readback_demo', 'readback_fix', 'sent', 'which', 'repeat', 'check', 'staff_1', 'staff_2', 'staff_3'];
const clips = {};
const clip = (name) => {
  if (!clips[name]) {
    clips[name] = new Audio(`/voice/${name}.wav`);
    clips[name].preload = 'auto';
  }
  return clips[name];
};
export function preloadClips() {
  if (typeof Audio !== 'undefined') CLIPS.forEach(clip);
}
export function stopClips() {
  Object.values(clips).forEach((a) => {
    a.pause();
    a.currentTime = 0;
  });
}
/** Length of a clip in seconds (waits for the file's metadata; falls back to 3 s). */
export function clipLength(name) {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined') return resolve(3);
    const a = clip(name);
    if (a.readyState >= 1 && Number.isFinite(a.duration)) return resolve(a.duration);
    const t = setTimeout(() => resolve(3), 3000);
    a.addEventListener('loadedmetadata', () => { clearTimeout(t); resolve(a.duration); }, { once: true });
    a.load();
  });
}

/** Play one clip. Returns a promise that resolves when it ends (or is stopped / fails). */
export function playClip(name) {
  if (typeof Audio === 'undefined' || !CLIPS.includes(name)) return Promise.resolve();
  stopSpeaking();
  stopClips();
  const a = clip(name);
  a.currentTime = 0;
  return new Promise((resolve) => {
    const limit = ((Number.isFinite(a.duration) ? a.duration : 15) + 1.5) * 1000;
    const done = () => {
      clearTimeout(t);
      ['ended', 'error', 'pause'].forEach((ev) => a.removeEventListener(ev, done));
      resolve();
    };
    const t = setTimeout(done, limit);
    ['ended', 'error', 'pause'].forEach((ev) => a.addEventListener(ev, done));
    a.play().catch(done);
  });
}
