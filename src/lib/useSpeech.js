import { useCallback, useEffect, useRef, useState } from 'react';

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const speechSupported = !!SR;

const SILENCE_MS = 2200; // stop automatically after this much quiet once speech was heard
const MAX_MS = 25000; // hard stop

const ERRORS = {
  'not-allowed': 'Microphone is blocked. Click the mic / lock icon in the address bar, choose "Allow", then tap the mic again.',
  'service-not-allowed': 'This browser blocked its speech service. Use Google Chrome or Microsoft Edge, or the samples / typing box.',
  'audio-capture': 'No microphone found. Plug in or enable a mic, or use the samples / typing box.',
  network: 'Speech service needs internet (Chrome sends audio to its speech service). Check the connection, or use the typing box.',
  'no-speech': 'I did not hear anything. Speak a little louder and closer, then tap the mic again.',
  'language-not-supported': 'This language is not supported by this browser. Try English, or use the typing box.',
};

/**
 * Tap-to-talk speech recognition (browser Web Speech API, no keys).
 * start() begins listening; it stops by itself after a pause, or on stop().
 * onFinal(text, confidence|null) fires once per listening session.
 */
export function useSpeech({ lang, onFinal }) {
  const recRef = useRef(null);
  const bufRef = useRef({ text: '', conf: [], interim: '' });
  const timers = useRef({ silence: 0, max: 0 });
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');

  const clearTimers = () => {
    clearTimeout(timers.current.silence);
    clearTimeout(timers.current.max);
  };

  const stop = useCallback(() => {
    clearTimers();
    recRef.current?.stop();
  }, []);
  const cancel = useCallback(() => {
    clearTimers();
    bufRef.current = { text: '', conf: [], interim: '' };
    recRef.current?.abort();
  }, []);

  const start = useCallback(() => {
    if (!SR) {
      setError('Voice input needs Google Chrome or Microsoft Edge on a computer or Android phone. Use the samples or typing box here.');
      return;
    }
    if (recRef.current) return;
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    bufRef.current = { text: '', conf: [], interim: '' };
    setError('');
    let cancelled = false;
    rec.abortSafe = () => { cancelled = true; };
    setInterim('');

    rec.onstart = () => {
      setListening(true);
      timers.current.max = setTimeout(() => rec.stop(), MAX_MS);
    };
    rec.onspeechstart = () => setHearing(true);
    rec.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          bufRef.current.text += ' ' + r[0].transcript;
          if (r[0].confidence > 0) bufRef.current.conf.push(r[0].confidence);
        } else live += r[0].transcript;
      }
      bufRef.current.interim = live;
      setInterim((bufRef.current.text + ' ' + live).trim());
      clearTimeout(timers.current.silence);
      timers.current.silence = setTimeout(() => rec.stop(), SILENCE_MS);
    };
    rec.onerror = (e) => {
      if (e.error !== 'aborted') setError(ERRORS[e.error] || `Speech error: ${e.error}. Use the samples or typing box.`);
    };
    rec.onend = () => {
      clearTimers();
      recRef.current = null;
      setListening(false);
      setHearing(false);
      setInterim('');
      const { text, conf, interim: leftover } = bufRef.current;
      const finalText = text.trim() || leftover.trim();
      const confidence = conf.length ? conf.reduce((a, b) => a + b, 0) / conf.length : null;
      if (finalText && !cancelled && bufRef.current.text !== undefined) onFinalRef.current?.(finalText, confidence);
    };

    try {
      recRef.current = rec;
      rec.start();
    } catch (err) {
      recRef.current = null;
      setError(String(err?.message || err));
    }
  }, [lang]);

  const toggle = useCallback(() => (recRef.current ? stop() : start()), [start, stop]);

  useEffect(
    () => () => {
      clearTimers();
      recRef.current?.abort();
    },
    [],
  );

  return { supported: speechSupported, listening, hearing, interim, error, start, stop, cancel, toggle, setError };
}
