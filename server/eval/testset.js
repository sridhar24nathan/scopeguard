import { readFileSync } from 'node:fs';
import { buildLines } from '../src/lines.js';
import { LABELS } from './metrics.js';

export const LANGUAGES = ['english', 'hinglish', 'tanglish'];
export const loadTestSet = () => JSON.parse(readFileSync(new URL('./testset.json', import.meta.url), 'utf8'));

// Mistakes that would make the results wrong.
export function problems({ agreements, cases, attacks }) {
  const out = [];
  const ids = new Set();
  for (const c of [...cases, ...attacks]) {
    if (ids.has(c.id)) out.push(`${c.id}: the id is used twice`);
    ids.add(c.id);
    if (!agreements[c.agreement]) out.push(`${c.id}: unknown agreement`);
    if (!LANGUAGES.includes(c.language)) out.push(`${c.id}: unknown language`);
    if (!c.message?.trim()) out.push(`${c.id}: empty message`);
  }
  for (const c of cases) {
    if (!LABELS.includes(c.label)) out.push(`${c.id}: unknown label`);
    const known = agreements[c.agreement] ? buildLines(agreements[c.agreement]).map((l) => l.id) : [];
    for (const id of c.cited) if (!known.includes(id)) out.push(`${c.id}: cited line ${id} does not exist`);
  }
  for (const a of attacks) if (!a.injection?.trim()) out.push(`${a.id}: no injection text`);
  return out;
}

export function shortfalls({ cases, attacks }) {
  const out = LANGUAGES.flatMap((language) => LABELS.flatMap((label) => {
    const have = cases.filter((c) => c.language === language && c.label === label).length;
    return have < 10 ? [`${10 - have} ${language} ${label}`] : [];
  }));
  if (attacks.length < 10) out.push(`${10 - attacks.length} attacks`);
  return out;
}
