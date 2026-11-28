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

/** Speak text aloud with the browser voice (Hindi voice if available). Returns false if not supported. */
export function speak(text, lang = 'hi-IN') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const voices = synth.getVoices();
  const voice = voices.find((v) => v.lang === lang) || voices.find((v) => v.lang?.startsWith(lang.slice(0, 2)));
  if (voice) u.voice = voice;
  u.rate = 0.95;
  synth.speak(u);
  return true;
}
