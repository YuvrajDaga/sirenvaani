// Shared by the corpus test and the speech round-trip check.
/** Compare what the parser found with what a careful listener would write down. Returns a list of problems. */
export function check(item, p) {
  const f = p.fields;
  const bad = [];
  const e = item.e || {};
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
  if ('bp' in e) eq('bp', f.bp ? [f.bp.value.sys, f.bp.value.dia] : null, e.bp);
  for (const [k, key] of [['pulse', 'pulse'], ['spo2', 'spo2'], ['age', 'age'], ['eta', 'eta'], ['sex', 'sex'], ['loc', 'location'], ['inc', 'incident']]) {
    if (k in e) eq(k, f[key]?.value ?? null, e[k]);
  }
  if ('tx' in e) for (const t of e.tx) if (!(f.treatment?.value || []).includes(t)) bad.push(`first aid: missing "${t}" (got ${JSON.stringify(f.treatment?.value || [])})`);
  if ('inj' in e) for (const t of e.inj) if (!(f.injury?.value || []).includes(t)) bad.push(`injury: missing "${t}"`);
  if ('intent' in e) eq('intent', p.intent, e.intent);
  for (const k of item.no || []) if (f[k]) bad.push(`must NOT find ${k}, but found ${JSON.stringify(f[k].display)}`);
  return bad;
}
