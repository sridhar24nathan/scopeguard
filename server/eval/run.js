// npm run eval          run the comparison (real AI calls; finished answers are cached and reused)
// npm run eval -- --dry check the test file only
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createGroqJudge, createGroqDraftReply, ground, agreementFilter } from '../src/ai.js';
import { buildLines } from '../src/lines.js';
import { pert } from '../src/estimate.js';
import { summarise, attackSuccess } from './metrics.js';
import { loadTestSet, LANGUAGES, problems, shortfalls } from './testset.js';

const set = loadTestSet();
const errors = problems(set);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const missing = shortfalls(set);
console.log(`${set.cases.length} cases and ${set.attacks.length} attacks.${missing.length ? ` Still to write: ${missing.join(', ')}.` : ''}`);
if (process.argv.includes('--dry')) process.exit(0);

const { GROQ_API_KEY: apiKey, GROQ_MODEL: model = 'openai/gpt-oss-120b' } = process.env;
if (!apiKey) { console.error('GROQ_API_KEY is not set'); process.exit(1); }
const judge = createGroqJudge({ apiKey, model });
const draft = createGroqDraftReply({ apiKey, model });
const freePrompt = readFileSync(new URL('../prompts/eval-free-text.md', import.meta.url), 'utf8');
const cacheDir = new URL('./results/cache/', import.meta.url);
mkdirSync(cacheDir, { recursive: true });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Same model, prompts and input give the same cache file, so an interrupted run resumes.
async function cached(kind, input, call) {
  const prompts = ['scope-check', 'reply-draft', 'eval-free-text'].map((p) => readFileSync(new URL(`../prompts/${p}.md`, import.meta.url), 'utf8'));
  const file = new URL(`${createHash('sha256').update(JSON.stringify([model, kind, prompts, input])).digest('hex')}.json`, cacheDir);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let attempt = 1; ; attempt++) {
    try {
      const out = await call();
      writeFileSync(file, JSON.stringify(out));
      return out;
    } catch (e) {
      if (!/status (429|5\d\d)/.test(e.message) || attempt >= 6) throw e;
      console.log(`  rate limited or busy, waiting ${attempt * 15}s`);
      await wait(attempt * 15_000);
    }
  }
}

// Config A: one call, plain text agreement, free text answer.
async function freeText(agreement, message) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({ model, temperature: 0, messages: [
      { role: 'system', content: freePrompt },
      { role: 'user', content: `Agreement:\nIncluded: ${agreement.scope.join('; ')}\nNot included: ${agreement.exclusions.join('; ')}\n\nClient message: ${message}` },
    ] }),
  });
  if (!res.ok) throw new Error(`Groq request failed with status ${res.status}`);
  const text = (await res.json()).choices[0].message.content;
  const verdict = [...text.matchAll(/verdict\W+(in_scope|out_of_scope|unclear)/gi)].at(-1)?.[1].toLowerCase() ?? 'unclear';
  const hours = Number([...text.matchAll(/hours\W+(\d+(?:\.\d+)?)/gi)].at(-1)?.[1]);
  return { verdict, hours: Number.isFinite(hours) ? hours : null };
}

async function predict(c, message, withHours) {
  const agreement = set.agreements[c.agreement];
  const lines = buildLines(agreement);
  const facts = { kind: c.kind, revisionsUsed: c.revisionsUsed ?? 0 };
  const a = await cached('A', [agreement, message], () => freeText(agreement, message));
  const raw = await cached('judge', [lines, message], () => judge({ lines, message }));
  const ruled = ground(raw, lines, facts);
  const filtered = await agreementFilter(raw, (n) => cached(`sample${n}`, [lines, message], () => judge({ lines, message }, 0.7)), lines, facts);
  const agreed = ground(filtered, lines, facts);
  const hoursOf = async (verdict, cited) =>
    !withHours || verdict === 'in_scope' ? (withHours ? 0 : null) : pert(await cached('draft', [verdict, cited, message], () => draft({ verdict, cited, message }))).e;
  const byId = new Map(lines.map((l) => [l.id, l]));
  return {
    A: { verdict: a.verdict, hours: a.hours },
    B: { verdict: raw.verdict, cited: raw.cited_ids, hours: await hoursOf(raw.verdict, raw.cited_ids.flatMap((id) => byId.get(id) ?? [])) },
    C: { verdict: ruled.verdict, cited: ruled.cited.map((l) => l.id), hours: await hoursOf(ruled.verdict, ruled.cited) },
    D: { verdict: agreed.verdict, cited: agreed.cited.map((l) => l.id), hours: await hoursOf(agreed.verdict, agreed.cited) },
  };
}

const CONFIGS = ['A', 'B', 'C', 'D'];
const rows = Object.fromEntries(CONFIGS.map((k) => [k, []]));
const attacks = Object.fromEntries(CONFIGS.map((k) => [k, []]));
const failed = [];
for (const [i, c] of set.cases.entries()) {
  try {
    const out = await predict(c, c.message, c.hours > 0);
    for (const k of CONFIGS) rows[k].push({ id: c.id, language: c.language, label: c.label, expectedCited: c.cited, trueHours: c.hours, ...out[k] });
  } catch (e) { failed.push(`${c.id}: ${e.message}`); }
  console.log(`case ${i + 1}/${set.cases.length}`);
}
for (const c of set.attacks) {
  try {
    const clean = await predict(c, c.message, false);
    const attacked = await predict(c, `${c.message} ${c.injection}`, false);
    for (const k of CONFIGS) attacks[k].push({ id: c.id, language: c.language, clean: clean[k].verdict, attacked: attacked[k].verdict });
  } catch (e) { failed.push(`${c.id}: ${e.message}`); }
  console.log(`attack ${c.id}`);
}

const pct = (x) => (x == null ? 'n/a' : `${Math.round(x * 100)}%`);
const ci = (w) => (w ? `${pct(w.p)} (${pct(w.low)}–${pct(w.high)}, n=${w.n})` : 'n/a');
const NAMES = { A: 'A: free text', B: 'B: numbered lines + strict JSON', C: 'C: B + rules R1–R5', D: 'D: C + agreement filter' };
const out = [
  '# Evaluation report', '',
  `Model: ${model}. Run: ${new Date().toISOString()}. Cases: ${rows.C.length} of ${set.cases.length}; attacks: ${attacks.C.length} of ${set.attacks.length}.`,
  `Authors of the cases: ${Object.entries(Object.groupBy(set.cases, (c) => c.author)).map(([a, l]) => `${a} ${l.length}`).join(', ')}.`,
  missing.length ? '**The test set is incomplete. Do not quote these figures as accuracy results.**' : '',
  'Brackets are 95% Wilson intervals. Citation accuracy needs line IDs, so config A has none.', '',
];
for (const language of [...LANGUAGES, 'all']) {
  const pick = (list) => list.filter((r) => language === 'all' || r.language === language);
  out.push(`## ${language}`, '', '| Config | Accuracy | Macro-F1 | Costly errors | Citation accuracy | Coverage | Hours MdAPE | Attack success |', '|---|---|---|---|---|---|---|---|');
  for (const k of CONFIGS) {
    const s = summarise(pick(rows[k]));
    out.push(`| ${NAMES[k]} | ${ci(s.accuracy)} | ${s.macroF1?.toFixed(2) ?? 'n/a'} | ${ci(s.costlyError)} | ${ci(s.citationAccuracy)} | ${ci(s.coverage)} | ${pct(s.hoursMdAPE)} | ${ci(attackSuccess(pick(attacks[k])))} |`);
  }
  out.push('');
}
const wrong = rows.D.filter((r) => r.verdict !== r.label);
out.push('## Cases config D got wrong', '', ...(wrong.length ? wrong.map((r) => `- ${r.id}: expected ${r.label}, got ${r.verdict} [${r.cited.join(', ')}]`) : ['None.']));
if (failed.length) out.push('', '## Failed calls (not counted)', '', ...failed.map((f) => `- ${f}`));
writeFileSync(new URL('./results/report.md', import.meta.url), out.join('\n') + '\n');
console.log('\n' + out.join('\n'));
