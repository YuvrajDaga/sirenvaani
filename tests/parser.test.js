import { describe, it, expect } from 'vitest';
import { toNumber } from '../src/parser/numbers.js';
import { parse } from '../src/parser/parse.js';
import { reviewFlags } from '../src/parser/vitals.js';

const v = (text, key) => parse(text).fields[key]?.value;

describe('Hindi / Hinglish numbers', () => {
  it('reads single Hinglish words', () => {
    expect(toNumber('assi')).toBe(80);
    expect(toNumber('pachaas')).toBe(50);
    expect(toNumber('pachas')).toBe(50);
    expect(toNumber('nabbe')).toBe(90);
  });
  it('reads "sau" compounds', () => {
    expect(toNumber('sau')).toBe(100);
    expect(toNumber('ek sau bees')).toBe(120);
    expect(toNumber('ek sau aur das')).toBe(110);
    expect(toNumber('do sau')).toBe(200);
  });
  it('reads Devanagari words and digits', () => {
    expect(toNumber('अस्सी')).toBe(80);
    expect(toNumber('एक सौ बीस')).toBe(120);
    expect(v('बीपी ८० बाय ५०', 'bp')).toEqual({ sys: 80, dia: 50 });
  });
});

describe('Vitals', () => {
  it('BP in Hinglish: "BP assi by pachaas" -> 80/50', () => {
    expect(v('BP assi by pachaas', 'bp')).toEqual({ sys: 80, dia: 50 });
  });
  it('BP in digits and other separators', () => {
    expect(v('BP 120/80', 'bp')).toEqual({ sys: 120, dia: 80 });
    expect(v('blood pressure 90 over 60', 'bp')).toEqual({ sys: 90, dia: 60 });
    expect(v('B.P. ek sau bees by assi', 'bp')).toEqual({ sys: 120, dia: 80 });
  });
  it('pulse in Hindi words', () => {
    expect(v('pulse ek sau bees', 'pulse')).toBe(120);
    expect(v('pulse rate is 96', 'pulse')).toBe(96);
  });
  it('SpO2 from "SpO2 94 percent" and "oxygen 92"', () => {
    expect(v('SpO2 94 percent', 'spo2')).toBe(94);
    expect(v('S P O 2 is 91', 'spo2')).toBe(91);
    expect(v('oxygen 92', 'spo2')).toBe(92);
  });
  it('"oxygen started" is a treatment, not an SpO2 reading', () => {
    const p = parse('oxygen started');
    expect(p.fields.spo2).toBeUndefined();
    expect(p.fields.treatment.value).toContain('Oxygen started');
  });
  it('"oxygen 2 litre" is not read as SpO2', () => {
    expect(parse('oxygen 2 litre').fields.spo2).toBeUndefined();
  });
  it('"oxygen ke saath" (with oxygen) is not read as SpO2 60', () => {
    expect(parse('patient oxygen ke saath hai').fields.spo2).toBeUndefined();
  });
});

describe('Situation and ETA', () => {
  it('sex + age from "male 35" and "female 28"', () => {
    expect(v('male 35', 'sex')).toBe('M');
    expect(v('male 35', 'age')).toBe(35);
    expect(v('female 28', 'sex')).toBe('F');
  });
  it('age from "35 saal"', () => {
    expect(v('aadmi, 35 saal ka', 'age')).toBe(35);
  });
  it('ETA from "8 minute ETA" and "aath minute mein"', () => {
    expect(v('8 minute ETA', 'eta')).toBe(8);
    expect(v('aath minute mein pahunchenge', 'eta')).toBe(8);
  });
  it('incident, highway and injury', () => {
    const f = parse('Road accident NH-62, head injury').fields;
    expect(f.incident.value).toBe('Road accident');
    expect(f.location.value).toBe('NH-62');
    expect(f.injury.value).toContain('Head injury');
  });
});

describe('Full updates', () => {
  it('Hinglish demo sentence fills every field', () => {
    const f = parse(
      'Road accident NH-62, male 35, head injury, BP assi by pachaas, pulse 128, SpO2 94, oxygen started, 8 minute ETA',
    ).fields;
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.spo2.value).toBe(94);
    expect(f.age.value).toBe(35);
    expect(f.sex.value).toBe('M');
    expect(f.eta.value).toBe(8);
    expect(f.treatment.value).toContain('Oxygen started');
  });
  it('Devanagari (Chrome hi-IN) sentence fills the vitals', () => {
    const f = parse('सड़क दुर्घटना, पुरुष 35 साल, सिर में चोट, बीपी अस्सी बाय पचास, पल्स 128, ऑक्सीजन शुरू, 8 मिनट में पहुंचेंगे').fields;
    expect(f.incident.value).toBe('Road accident');
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.eta.value).toBe(8);
    expect(f.injury.value).toContain('Head injury');
    expect(f.treatment.value).toContain('Oxygen started');
  });
});

describe('Chrome Hindi mode (English words written in Devanagari)', () => {
  it('fills the card from "रोड एक्सीडेंट, मेल 35, बीपी अस्सी बाय पचास, पल्स 128, ऑक्सीजन स्टार्टेड, 8 मिनट ईटीए"', () => {
    const f = parse('रोड एक्सीडेंट, मेल 35, हेड इंजरी, बीपी अस्सी बाय पचास, पल्स 128, ऑक्सीजन स्टार्टेड, 8 मिनट ईटीए').fields;
    expect(f.incident.value).toBe('Road accident');
    expect(f.sex.value).toBe('M');
    expect(f.age.value).toBe(35);
    expect(f.injury.value).toContain('Head injury');
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.treatment.value).toContain('Oxygen started');
    expect(f.eta.value).toBe(8);
  });
  it('"नहीं, बीपी 90 बाय 60" is a one-field correction', () => {
    const p = parse('नहीं, बीपी 90 बाय 60');
    expect(p.intent).toBe('correction');
    expect(p.fields.bp.value).toEqual({ sys: 90, dia: 60 });
  });
});

describe('Spelling variants from speech engines (Sarvam / Chrome)', () => {
  it('real Sarvam output: "pulse ek sau athaees" -> 128, "chauranve" -> 94, "paintis" -> 35', () => {
    const f = parse(
      'Road accident, male paintis saal, head injury, BP assi by pachaas, pulse ek sau athaees, oxygen chauranve, oxygen start kiya, aath minute pahunchenge.',
    ).fields;
    expect(f.pulse.value).toBe(128);
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.spo2.value).toBe(94);
    expect(f.age.value).toBe(35);
    expect(f.eta.value).toBe(8);
    expect(f.treatment.value).toContain('Oxygen started');
  });
  it('other variants: "nabbe/nabbay", "saath/sath", "pachas", "athattar"', () => {
    expect(parse('BP nabbay by sath').fields.bp.value).toEqual({ sys: 90, dia: 60 });
    expect(parse('pulse athhattar').fields.pulse.value).toBe(78);
  });
});

describe('Real mic transcripts', () => {
  it('"BP assi par pachaas" (Sarvam wrote par instead of by) -> 80/50', () => {
    const f = parse('Road accident male paintis, head injury BP assi par pachaas, pulse ek sau athaees').fields;
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.age.value).toBe(35);
  });
});

describe('English number words from the speech engine', () => {
  it('his real mic sentence: "NH thirty BP eighty by pachaas pulse ek sau athaees oxygen chauranve"', () => {
    const f = parse('Road accident main pachees side NH thirty BP eighty by pachaas pulse ek sau athaees oxygen chauranve oxygen start kiya hai aath minute mein pahunchenge').fields;
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.location.value).toBe('NH-30');
    expect(f.pulse.value).toBe(128);
    expect(f.spo2.value).toBe(94);
    expect(f.eta.value).toBe(8);
    expect(f.treatment.value).toContain('Oxygen started');
  });
  it('"one hundred twenty eight", "ninety-four", "ninety by sixty"', () => {
    expect(parse('pulse one hundred twenty eight').fields.pulse.value).toBe(128);
    expect(parse('oxygen ninety-four').fields.spo2.value).toBe(94);
    expect(parse('Nahi, BP ninety by sixty').fields.bp.value).toEqual({ sys: 90, dia: 60 });
  });
});

describe('His mic test 3 (28 Nov)', () => {
  it('"Road accident mein paintis haid injured … oxygen mein start kiya"', () => {
    const f = parse('Road accident mein paintis haid injured, BP eighty by pachas, pulse ek sau atthais, oxygen chauranve, oxygen mein start kiya, aath minute mein pahunchenge.').fields;
    expect(f.sex.value).toBe('M');
    expect(f.age.value).toBe(35);
    expect(f.injury.value).toContain('Head injury');
    expect(f.treatment.value).toContain('Oxygen started');
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.spo2.value).toBe(94);
    expect(f.eta.value).toBe(8);
  });
  it('"aath minute mein pahunchenge" is NOT read as male / age', () => {
    expect(parse('aath minute mein pahunchenge').fields.sex).toBeUndefined();
  });
});

describe('Never confirm by mistake', () => {
  it('the app\'s own read-back heard by the mic is NOT a Haan', () => {
    expect(parse('sahi hai').intent).not.toBe('confirm'); // bare 'sahi hai' = echo of the app's own read-back (28 Nov)
    expect(parse('Kya yeh sahi hai?').intent).not.toBe('confirm');
    expect(parse('sahi hai ki nahi ye wala patient ka number').intent).not.toBe('confirm');
    expect(parse('ok').intent).not.toBe('confirm');
    expect(parse('Ha.').intent).toBe('confirm'); // Google writes a quick "Haan" as "Ha." (29 Nov)
    expect(parse('Haan').intent).toBe('confirm');
    expect(parse('Yes, bhej do').intent).toBe('confirm');
  });
});

describe('Confirm and correct', () => {
  it('"Nahi, BP 90 by 60" is a correction that changes only BP', () => {
    const p = parse('Nahi, BP 90 by 60');
    expect(p.intent).toBe('correction');
    expect(Object.keys(p.fields)).toEqual(['bp']);
    expect(p.fields.bp.value).toEqual({ sys: 90, dia: 60 });
  });
  it('"haan sahi hai" confirms, "nahi" denies', () => {
    expect(parse('haan sahi hai').intent).toBe('confirm');
    expect(parse('हाँ सही है').intent).toBe('confirm');
    expect(parse('nahi').intent).toBe('deny');
  });
});

describe('Safety checks', () => {
  it('an impossible BP is marked invalid, never silently accepted', () => {
    const bp = parse('BP 900 by 60').fields.bp;
    expect(bp.valid).toBe(false); // the app shows "please repeat" instead of using it
  });
  it('a BP where the lower number is higher is invalid', () => {
    expect(parse('BP 60 by 90').fields.bp.valid).toBe(false);
  });
  it('review flags use demo ranges (not a diagnosis)', () => {
    const flags = reviewFlags({ bp: { sys: 80, dia: 50 }, pulse: 128, spo2: 96 });
    expect(flags.map((f) => f.key)).toEqual(['bp', 'pulse']);
    expect(reviewFlags({ bp: { sys: 120, dia: 80 }, pulse: 80, spo2: 98 })).toEqual([]);
  });
});

// 28 Nov 2026: cases from Yuvraj's own mic screenshots
import { repeatText } from '../src/lib/handover.js';
describe('his real mic sentences (28 Nov)', () => {
  it('"nabbe by saat" (mic wrote saat = 7 for saath = 60) -> 90/60', () => {
    const bp = parse('Blood pressure nabbe by saat.').fields.bp;
    expect(bp.value).toEqual({ sys: 90, dia: 60 });
    expect(bp.valid).toBe(true);
  });
  it('"A P nabbe by saath" -> 90/60', () => {
    expect(parse('A P nabbe by saath.').fields.bp.value).toEqual({ sys: 90, dia: 60 });
  });
  it('"eighty fifty" is two numbers, never 130', () => {
    expect(parse('BP eighty fifty pulse 128').fields.bp.value).toEqual({ sys: 80, dia: 50 });
  });
  it('"BP 80 50" without "by" -> 80/50', () => {
    expect(parse('BP 80 50').fields.bp.value).toEqual({ sys: 80, dia: 50 });
  });
  it('English numbers still join correctly', () => {
    expect(parse('pulse one hundred twenty eight').fields.pulse.value).toBe(128);
    expect(parse('oxygen ninety four').fields.spo2.value).toBe(94);
  });
  it('only one BP number heard -> kept and marked "please repeat", never dropped', () => {
    const p = parse('Road accident male patient head injury BP eighty five pulse ek sau atthais oxygen chauranve oxygen start kiya aath minute mein pahunchenge.');
    expect(p.fields.bp.value).toEqual({ sys: 85, dia: null });
    expect(p.fields.bp.valid).toBe(false);
    expect(p.fields.bp.display).toBe('85/?');
    expect(p.fields.pulse.value).toBe(128);
    expect(p.fields.spo2.value).toBe(94);
  });
  it('the app says back exactly what it heard', () => {
    const one = repeatText({ bp: { value: { sys: 85, dia: null }, display: '85/?', status: 'check' } });
    expect(one.spoken).toBe('Blood pressure sirf 85 suna. Poora BP boliye, jaise assi by pachaas.');
    const odd = repeatText({ bp: { value: { sys: 90, dia: 7 }, display: '90/7', status: 'check' } });
    expect(odd.spoken).toBe('Blood pressure 90 by 7 suna, yeh sahi nahi lagta. Dobara boliye.');
  });
});

// 28 Nov 2026 (evening): from Yuvraj's live tries
import { readbackText } from '../src/lib/handover.js';
describe('wrong-words anywhere, and a read-back that never hides a reading', () => {
  it('"saare number galat hai" = everything is wrong, start again', () => {
    expect(parse('saare number galat hai').intent).toBe('denyAll');
    expect(parse('sab galat hai').intent).toBe('denyAll');
  });
  it('"galat hai" / "yeh sahi nahi hai" = wrong (not "please repeat")', () => {
    expect(parse('galat hai').intent).toBe('deny');
    expect(parse('yeh sahi nahi hai').intent).toBe('deny');
    expect(parse('Haan').intent).toBe('confirm');
  });
  it('full read-back reads every number and says which reading was not heard', () => {
    const card = { sex: { value: 'M' }, age: { value: 35 }, spo2: { value: 94 }, eta: { value: 8 } };
    expect(readbackText(card, Object.keys(card), { missing: true }))
      .toBe('Male 35. Oxygen 94, BP, pulse nahi suna. 8 minute mein. Kya yeh sahi hai?');
  });
});
describe('highway said in full (28 Nov)', () => {
  it('"National Highway fifty four" -> NH-54, and his full sentence is read completely', () => {
    const f = parse('Road accident, male paintis, head injury, BP assi by pachaas, pulse ek sau athaees, oxygen chauranve, oxygen start kiya hai, aath minute mein pahunchenge, National Highway fifty four.').fields;
    expect(f.location.value).toBe('NH-54');
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.spo2.value).toBe(94);
    expect(f.age.value).toBe(35);
    expect(f.eta.value).toBe(8);
    expect(f.treatment.value).toEqual(['Oxygen started']);
  });
});
describe('first aid said naturally (28 Nov, his live sentence)', () => {
  const tr = (s) => parse(s).fields.treatment?.value || [];
  it('his exact words are all caught', () => {
    const f = parse('National Highway fifty four road accident male paintis head injury BP assi by pachaas pulse ek sau athaees oxygen chauranve oxygen humne start kar diya hai aur hum aath minute mein pahunchne wale hain.').fields;
    expect(f.location.value).toBe('NH-54');
    expect(f.treatment.value).toEqual(['Oxygen started']);
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.spo2.value).toBe(94);
    expect(f.eta.value).toBe(8);
  });
  it('other natural ways', () => {
    expect(tr('humne oxygen laga diya')).toEqual(['Oxygen started']);
    expect(tr('oxygen de diya hai')).toEqual(['Oxygen started']);
    expect(tr('oxygen start kiya')).toEqual(['Oxygen started']);
    expect(tr('O2 chalu kar diya')).toEqual(['Oxygen started']);
  });
  it('"not given" is never recorded as given', () => {
    expect(tr('oxygen nahi diya')).toEqual([]);
    expect(tr('oxygen abhi nahi lagaya')).toEqual([]);
    expect(tr('oxygen chauranve')).toEqual([]);
  });
  it('read-back says the highway and the first aid too', () => {
    const p = parse('National Highway fifty four road accident male paintis head injury BP assi by pachaas pulse ek sau athaees oxygen chauranve oxygen humne start kar diya hai aur hum aath minute mein pahunchne wale hain.');
    const card = Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k, { ...v, status: 'pending' }]));
    expect(readbackText(card, Object.keys(card), { missing: true }))
      .toBe('Road accident, NH 54, male 35, head injury. BP 80 by 50, pulse 128, oxygen 94. Oxygen started, 8 minute mein. Kya yeh sahi hai?');
  });
});
describe('BP said in many ways, and never a false BP (28 Nov night)', () => {
  const good = ['BP eighty, fifty', 'BP 80, 50', 'BP assi, pachaas', 'BP assy by pachaas', 'BP 80-50', 'BP aisi by pachaas',
    'BP assi upar pachaas', 'BP assi aur pachaas', 'BP 80 x 50', 'BP assi ba pachaas', 'BP assi ko pachaas', 'BP 80 on 50', 'BP assi baye pachas'];
  for (const s of good) it(`"${s}" -> 80/50`, () => expect(parse(s).fields.bp.value).toEqual({ sys: 80, dia: 50 }));
  const never = ['age 35 aur 8 minute mein pahunchenge', 'male 35 on NH 54', 'oxygen 94 aur 8 minute', 'NH 54 aur 8 minute', 'pulse 128 ko oxygen 94'];
  for (const s of never) it(`"${s}" is never a BP`, () => expect(parse(s).fields.bp).toBeUndefined());
  it('his 28 Nov 9 pm sentence (nau minute) is read fully', () => {
    const f = parse('Road accident male paintis, head injury, BP assi by pachaas, pulse ek sau atthais, oxygen chauranve hai and like oxygen humne start kar diya hai aur hospital walon ko keh dena hum nau minute mein pahunchne wale hain.').fields;
    expect(f.bp.value).toEqual({ sys: 80, dia: 50 });
    expect(f.pulse.value).toBe(128);
    expect(f.spo2.value).toBe(94);
    expect(f.treatment.value).toEqual(['Oxygen started']);
    expect(f.eta.value).toBe(9);
    expect(f.age.value).toBe(35);
  });
});

describe('full short read-back wording (28 Nov night)', () => {
  const rb = (s) => { const f = parse(s).fields; const c = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { ...v, status: 'pending' }])); return readbackText(c, Object.keys(c), { missing: true }); };
  it('reads everything said, short form', () => {
    expect(rb('female 60 saal, gir gayi hai, sir mein chot, haddi toot gayi, BP ek sau saath by nabbe, pulse sau, oxygen baanve, IV start kiya, oxygen de diya, pandrah minute'))
      .toBe('Fall, female 60, head injury, fracture. BP 160 by 90, pulse 100, oxygen 92. Oxygen started, IV fluids started, 15 minute mein. Kya yeh sahi hai?');
  });
  it('says what was not heard', () => {
    expect(rb('Road accident male 35 head injury BP assi by pachaas')).toBe('Road accident, male 35, head injury. BP 80 by 50, pulse, oxygen, time nahi suna. Kya yeh sahi hai?');
  });
});
