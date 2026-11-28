// Speech round-trip check (needs SARVAM_API_KEY; not part of `npm test`):
// every corpus sentence is SPOKEN by a voice (Sarvam Bulbul), HEARD by the same speech-to-text the app uses
// (Sarvam Saaras, translit), then READ by the app's parser and compared with what it must understand.
// Run:  node --env-file=.env tests/speech-roundtrip.mjs [outFile.json]
import { writeFileSync } from 'node:fs';
import { CORPUS } from './corpus.js';
import { check } from './check.js';
import { parse } from '../src/parser/parse.js';
import { transcribe } from '../server/sarvam.js';

const key = process.env.SARVAM_API_KEY;
if (!key) { console.error('SARVAM_API_KEY not set'); process.exit(1); }

// Hindi/Hinglish sentences are spoken with the Hindi voice (Indian pronunciation of "assi", "pachaas"...),
// plain English ones with the Indian-English voice.
const HINDI = /[ऀ-ॿ]|\b(?:hai|hain|mein|kiya|diya|saal|ka|ki|ke|nahi|haan|ji|aur|hum|humne|sau|assi|pachaas|nabbe|saath|saat|atthaais|athaees|chauraanve|chauranve|paintis|aath|nau|das|pandrah|minute mein|gir|chot|khoon|sadak|durghatna|behosh|taklif|lagaya|laga|lagayi|toot|galat|sahi|theek|ladka|mahila|aurat|purush|umar|varsh|nabz|chaalis|sattar|baanve|pachpan|pachchaasi|chhiyaasi|upon|bhej|abhi|zarurat|mil|rahi|wale|walon|keh|dena|aadmi|bees|lagbhag)\b/i;

async function speak(text, lang) {
  const r = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language_code: lang, model: 'bulbul:v3', pace: 1.0, speech_sample_rate: 16000 }),
  });
  const j = await r.json();
  if (!r.ok || !j.audios?.[0]) throw new Error(`tts ${r.status} ${JSON.stringify(j).slice(0, 120)}`);
  return Buffer.from(j.audios[0], 'base64');
}

const results = [];
let i = 0;
async function worker() {
  while (i < CORPUS.length) {
    const item = CORPUS[i++];
    const lang = HINDI.test(item.s) ? 'hi-IN' : 'en-IN';
    let heard = '', problems = [], error = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const audio = await speak(item.s, lang);
        heard = (await transcribe(audio, 'audio/wav')).text;
        problems = check(item, parse(heard));
        error = null;
        break;
      } catch (e) {
        error = String(e.message || e);
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    results.push({ said: item.s, voice: lang, heard, problems, error });
    process.stdout.write(error ? 'E' : problems.length ? 'x' : '.');
  }
}
await Promise.all([worker(), worker(), worker()]);
console.log();
const out = process.argv[2] || 'speech-roundtrip-results.json';
writeFileSync(out, JSON.stringify(results, null, 2));
const ok = results.filter((r) => !r.error && !r.problems.length).length;
const errs = results.filter((r) => r.error).length;
console.log(`SPEECH TEST: PASS ${ok} of ${results.length}  (service errors: ${errs})  -> ${out}`);
for (const r of results.filter((x) => x.error || x.problems.length)) {
  console.log(`\nSAID : ${r.said}\nHEARD: ${r.heard || '(nothing)'}\n  ->  ${r.error || r.problems.join(' | ')}`);
}
