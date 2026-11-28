// Google Gemini speech-to-text, used automatically when Sarvam cannot be used (no credits / no key).
// Called only from the server, so GEMINI_API_KEY never reaches the browser.
// Measured 29 Nov 2026: gemini-flash-lite-latest wrote "Road accident male 35 head injury BP 80/50 pulse 128 ..." in 1.3-1.9 s,
// and accepts the app's own recording format (audio/webm).

const key = () => (process.env.GEMINI_API_KEY || '').trim();
export const hasGemini = () => key().length > 0;

const MODEL = process.env.GEMINI_STT_MODEL || 'gemini-flash-lite-latest';
const PROMPT =
  'Transcribe exactly what is spoken. The speaker is an Indian ambulance worker speaking Hindi, Hinglish or English. ' +
  'Write every word in Latin letters as spoken (Hindi words stay Hindi words, e.g. "assi by pachaas", "ek sau atthaais"). ' +
  'Do not translate, do not correct, do not add anything. Output only the spoken words. If nothing is spoken, output nothing.';

export async function transcribeGemini(buf, mime = 'audio/webm') {
  const type = (mime.split(';')[0] || 'audio/webm').trim();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key()}`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: type, data: Buffer.from(buf).toString('base64') } }, { text: PROMPT }] }],
        generationConfig: { temperature: 0 },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `Gemini speech-to-text error ${r.status}`);
    const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(' ').trim();
    return { text, language: null, engine: 'gemini' };
  } finally {
    clearTimeout(timer);
  }
}
