// Sarvam AI (Indian speech models) — called only from the server, so the API key is never sent to the browser.
// Docs: https://docs.sarvam.ai  (speech-to-text: saaras:v4, text-to-speech: bulbul)
// Without SARVAM_API_KEY the app still runs and uses the browser's own speech instead.

const BASE = 'https://api.sarvam.ai';
const key = () => (process.env.SARVAM_API_KEY || '').trim();
export const hasKey = () => key().length > 0;

const EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav' };

/** Speech -> text. mode "translit" returns Hinglish in Latin letters ("BP assi by pachaas"), which the parser reads best. */
export async function transcribe(buf, mime = 'audio/webm') {
  const type = mime.split(';')[0].trim() || 'audio/webm';
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type }), `speech.${EXT[type] || 'webm'}`);
  fd.append('model', process.env.SARVAM_STT_MODEL || 'saaras:v4');
  fd.append('mode', process.env.SARVAM_STT_MODE || 'translit');
  fd.append('language_code', process.env.SARVAM_STT_LANG || 'hi-IN');
  const r = await fetch(`${BASE}/speech-to-text`, { method: 'POST', headers: { 'api-subscription-key': key() }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || j?.message || `Sarvam speech-to-text error ${r.status}`);
  return { text: (j.transcript || '').trim(), language: j.language_code || null };
}

/** Text -> natural Indian voice (base64 WAV). */
export async function speak(text) {
  const body = {
    text,
    // en-IN: the voice says exactly what is on screen (hi-IN turned "80 by 50" into "assi by pachaas" and "Male" into "Mail").
    language_code: process.env.SARVAM_TTS_LANG || 'en-IN',
    model: process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
    pace: Number(process.env.SARVAM_TTS_PACE || 1.25),
    speech_sample_rate: 16000,
  };
  if (process.env.SARVAM_SPEAKER) body.speaker = process.env.SARVAM_SPEAKER;
  const r = await fetch(`${BASE}/text-to-speech`, {
    method: 'POST',
    headers: { 'api-subscription-key': key(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || j?.message || `Sarvam text-to-speech error ${r.status}`);
  const audio = j.audios?.[0];
  if (!audio) throw new Error('Sarvam returned no audio');
  return audio;
}
