# SirenVaani: voice-first ambulance handover

**Ambulance staff speak. The hospital gets ready.**

Build for Bharat 2026 (Scaler × Wispr Flow), Round 2 prototype.
**Theme:** Healthcare access.

- **Demo video (1:37):** https://youtu.be/P36HZmOBBNM
- **Live link:** https://sirenvaani.vercel.app
- **Start locally:** `docker compose up --build`, then open http://localhost:3000. **No keys needed.**

---

## The problem

In an Indian ambulance, the staff member treating the patient has both hands busy. Today the hospital usually learns about the patient only when the ambulance arrives, or from a rushed phone call that nobody writes down. Typing a form on a phone in a moving ambulance is not realistic. So the emergency team cannot prepare in advance (bed, oxygen, doctor, blood), and minutes are lost.

## The solution

SirenVaani turns **spoken Hindi, English or Hinglish** into a **checked patient card** that reaches the hospital before the ambulance does.

1. **Speak.** The staff member says the details the way they normally talk:
   *"Road accident, male 35, head injury, BP assi by pachaas, pulse ek sau atthaais, oxygen chauraanve, oxygen start kiya, aath minute mein pahunchenge."*
2. **Check.** The app fills the card and **reads every number back aloud**: *"Blood pressure 80 by 50. Pulse 128. … Kya yeh sahi hai?"*
3. **Correct by voice.** If one number is wrong: *"Nahi, BP nabbe by saath."* Only that number changes, and it is read back again.
4. **Send.** The staff member says *"Haan"*. The hospital dashboard shows the patient, the readings, the first aid given and an arrival countdown.

**Hands-free:** one tap turns the mic on. After that the app listens, answers by voice and listens again by itself, with no more buttons.

**Safety rules built in:**
- Nothing reaches the hospital until a human says "Haan".
- A number that is impossible or only half heard (e.g. "BP 90 by 7", or only "BP 85") is **never silently dropped or guessed**. The app says back exactly what it heard and asks for it again.
- The app only writes down what the staff say. It gives **no medical advice**, and readings outside the normal range are marked "please check (not a diagnosis)".
- It is meant for the person treating the patient, **not the driver**.

## Try it in 30 seconds (no mic needed)

Open the app and press **"Play 30-second demo"**. It plays the whole flow with recorded voices: a male voice for the ambulance staff and a female voice for the app. The flow goes from speech, to read-back, to a voice correction, to "Haan", to the patient appearing on the hospital dashboard.

## Run it

### With Docker (recommended, one command)

```bash
git clone https://github.com/YuvrajDaga/sirenvaani.git
cd sirenvaani
docker compose up --build
```

Open **http://localhost:3000**. The main screen appears without any keys or `.env` file.

### Without Docker

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # parser tests
```

### Optional keys (better Indian speech)

The app **starts and works with no keys**. It then uses the browser's built-in speech recognition (Chrome / Edge).

For more accurate Hindi/Hinglish speech, add keys in `.env`:

```bash
cp .env.example .env
# SARVAM_API_KEY=...   Sarvam AI: speech-to-text + natural Indian read-back voice (first choice)
# GEMINI_API_KEY=...   Google Gemini speech-to-text: used automatically only if Sarvam has no key or no credits
```

Order used: **Sarvam first → Google Gemini backup → free browser speech**. Both keys stay on the server (`/api/stt`, `/api/tts`) and are never sent to the browser.

Measured on 30 Nov 2026 (server in Mumbai): Sarvam speech-to-text answered in **0.56 s**; the full read-back voice in about 2 s.

## What it depends on, and what happens if a service gets costly or stops

| Part | Used for | If it gets costly or stops |
|---|---|---|
| Sarvam AI (`saaras:v4` speech-to-text, `bulbul:v3` voice), **optional** | accurate Hinglish speech + natural read-back | The app automatically uses Google Gemini (if its key is set), then the browser's free speech recognition and pre-recorded voice clips. **Tested 30 Nov 2026: a fresh copy from GitHub starts and shows the app with no key (the same start command as the Docker image).** |
| Google Gemini (`gemini-flash-lite-latest`), **optional backup** | speech-to-text when Sarvam has no key or no credits | Switches on by itself; if it also stops, the app falls back to free browser speech. |
| Browser Web Speech API | free speech-to-text fallback | The typing box always works (Wispr Flow or a keyboard can type into it). |
| Our own rule-based parser (`src/parser/`) | turns words into numbers and fields | No AI model and no internet needed. It runs in the browser, so it costs nothing and is predictable: it never invents a value. |

There is no paid AI model in the core flow. The parts that understand the patient details are our own code.

## How it works (code map)

```
src/
  App.jsx                 conversation loop: speak → read back → Haan / correction → send
  parser/numbers.js       Hindi number words (Latin + Devanagari, many spellings) and English number words → digits
  parser/parse.js         spoken sentence → fields (BP, pulse, oxygen, age, sex, injury, first aid, arrival time)
  parser/vitals.js        plausibility checks, labels, what the voice reads back
  lib/handover.js         read-back text, "say it again" text, WhatsApp/SMS handover text
  lib/sarvamClient.js     mic recording with silence detection → /api/stt; voice read-back via /api/tts
  lib/useSpeech.js        browser speech recognition (no-key fallback)
  components/             mic button, patient card, hospital dashboard
server/                   small API (/api/status, /api/stt, /api/tts) with a per-IP rate limit
server.js                 Node server used by Docker (serves the app + API on port 3000)
api/                      the same API as Vercel functions (live link)
tests/parser.test.js      parser tests, including real sentences from live mic tests
tests/corpus.js           200 real ways staff speak (Hindi / Hinglish / English) + sentences that must NOT be read as numbers
tests/corpus.test.js      runs all of them (npm test: 265 tests)
tests/speech-roundtrip.mjs each sentence spoken by a voice, heard by the same speech-to-text, read by the parser (needs a key)
```

Measured on 28 Nov 2026 with the speech round-trip test: **184 of 198 spoken sentences (93%) understood exactly**. The rest were mis-heard by the speech engine itself (for example "ek sau adtees" for "ek sau atthaais"); that is why every number is read back and nothing is sent without "Haan".

Examples the parser handles: "BP assi by pachaas" → 80/50 · "ek sau atthaais" → 128 · "chauranve / chauraanve" → 94 · "BP eighty fifty" → 80/50 · "nabbe by saat" (mic wrote *saat* for *saath*) → 90/60 · "बीपी ८० बाय ५०" → 80/50.

## Who it is for

- **Users:** ambulance staff (EMTs and paramedics) on India's emergency ambulance services (108 / 102 and private ambulances).
- **Receivers:** hospital emergency teams who need to prepare before the patient arrives.

## Launch plan

1. **Pilot with one district ambulance service and one partner hospital.** No hospital IT is needed at first: the confirmed handover can be shared as a WhatsApp/SMS message ("Copy for WhatsApp" is already built).
2. **Measure:** time from call to handover, and how many numbers had to be corrected.
3. **Grow** through state ambulance operators and hospital chains, adding more Indian languages.

## Privacy

The prototype keeps patient details in the browser's memory only. There is no database, and nothing is stored after the page is closed. Audio is sent to the speech service (Sarvam AI, or Google Gemini as backup) only when a key is set, and only to turn it into text.

## Built with

React 18, Vite, Node.js, Docker, lucide-react icons. Optional: Sarvam AI speech.

Built during the hackathon by **Yuvraj Daga** (IIT Jodhpur).
