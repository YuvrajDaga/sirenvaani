// Small API used by the app: /api/status, /api/stt (speech -> text), /api/tts (text -> voice).
// Same code runs in three places: Vite dev server, the Docker Node server (server.js) and Vercel functions (api/*.js).
import { hasKey, transcribe, speak } from './sarvam.js';

const MAX_AUDIO = 4 * 1024 * 1024; // ~30 s of compressed speech
const MAX_TEXT = 600;
const hits = new Map(); // simple per-IP limit so a public demo link cannot burn credits

function limited(req) {
  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'x').toString().split(',')[0].trim();
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 120; // a read-back is 2 voice requests; 120/min leaves room for real use, still blocks abuse
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

async function readBody(req, max) {
  if (req.body && Buffer.isBuffer(req.body)) return req.body;
  if (req.body && typeof req.body === 'object') return Buffer.from(JSON.stringify(req.body));
  if (typeof req.body === 'string') return Buffer.from(req.body);
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) throw Object.assign(new Error('Too large'), { code: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

export async function handleApi(req, res) {
  const path = new URL(req.url, 'http://local').pathname.replace(/\/+$/, '');
  try {
    if (path === '/api/status') return send(res, 200, { sarvam: hasKey() });
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
    if (!hasKey()) return send(res, 503, { error: 'Sarvam key not set — using the browser speech instead' });
    if (limited(req)) return send(res, 429, { error: 'Too many requests, wait a minute' });

    if (path === '/api/stt') {
      const buf = await readBody(req, MAX_AUDIO);
      if (buf.length < 1000) return send(res, 400, { error: 'No audio received' });
      const out = await transcribe(buf, req.headers['content-type'] || 'audio/webm');
      return send(res, 200, out);
    }
    if (path === '/api/tts') {
      const { text } = JSON.parse((await readBody(req, 8000)).toString() || '{}');
      const clean = String(text || '').slice(0, MAX_TEXT).trim();
      if (!clean) return send(res, 400, { error: 'No text' });
      return send(res, 200, { audio: await speak(clean) });
    }
    return send(res, 404, { error: 'Not found' });
  } catch (err) {
    const msg = String(err.message || err).slice(0, 200);
    // No credits / bad or expired key: tell the app, so it switches to the browser's free speech by itself.
    if (/credit|quota|insufficient|unauthori[sz]ed|invalid.*key|subscription|forbidden/i.test(msg)) return send(res, 402, { error: msg, unavailable: true });
    return send(res, err.code === 413 ? 413 : 502, { error: msg });
  }
}
