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
