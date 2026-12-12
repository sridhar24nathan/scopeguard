// Every agreement as numbered lines, and the choice of which lines the model sees.
export const SEND_ALL_LIMIT = 60;
const TOP_K = 8;
const RRF_K = 60;

export function buildLines({ scope = [], exclusions = [], price, hourlyRate, revisionLimit, creditDays }) {
  const numbered = (letter, type, texts) => texts.map((text, i) => ({ id: `${letter}${i + 1}`, type, text }));
  // Term IDs are fixed, so T3 always means the revision limit.
  const terms = [
    ['T1', `Fixed price: ₹${price}`],
    ['T2', `Extra work: ₹${hourlyRate} an hour`],
    revisionLimit != null && ['T3', `Revisions included: ${revisionLimit}`],
    creditDays > 0 && ['T4', `Payment due ${creditDays} days after delivery`],
  ].filter(Boolean).map(([id, text]) => ({ id, type: 'term', text }));
  return [...numbered('S', 'included', [...scope]), ...numbered('E', 'excluded', [...exclusions]), ...terms];
}

// Projects saved before lines were stored get them built from the same fields.
export const linesOf = (project) =>
  project.lines?.length ? project.lines.map(({ id, type, text }) => ({ id, type, text })) : buildLines(project);

const words = (s) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

// BM25 over one project's lines. Returns matching lines, best first.
export function bm25(lines, query, k1 = 1.5, b = 0.75) {
  const docs = lines.map((l) => words(l.text));
  const average = docs.reduce((s, d) => s + d.length, 0) / (docs.length || 1);
  const scores = new Array(lines.length).fill(0);
  for (const term of new Set(words(query))) {
    const containing = docs.filter((d) => d.includes(term)).length;
    if (!containing) continue;
    const idf = Math.log(1 + (docs.length - containing + 0.5) / (containing + 0.5));
    docs.forEach((d, i) => {
      const tf = d.filter((w) => w === term).length;
      scores[i] += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.length) / average));
    });
  }
  return lines.map((line, i) => [line, scores[i]]).filter(([, s]) => s > 0).sort((x, y) => y[1] - x[1]).map(([line]) => line);
}

// Common words that say nothing about the job itself.
const FILLER = new Set(('the and for with from into this that our your you we us can also please need want make add change '
  + 'create build new one more some all any its are was will should would could just like page site website project client').split(' '));
export const keyWords = (s) => [...new Set(words(s).filter((w) => w.length > 2 && !FILLER.has(w)))];

// A past job counts as similar only if it shares at least this share of the request's key words.
export const MIN_SHARED = 0.3;
export function similarJobs(jobs, query) {
  const wanted = keyWords(query);
  if (!wanted.length) return [];
  return bm25(jobs, query).filter((job) => {
    const has = new Set(keyWords(job.text));
    return wanted.filter((w) => has.has(w)).length / wanted.length >= MIN_SHARED;
  });
}

// Reciprocal Rank Fusion: score(line) = sum over the lists of 1 / (60 + rank).
export function rrf(rankings) {
  const scores = new Map();
  for (const ranking of rankings) {
    ranking.forEach((line, i) => scores.set(line, (scores.get(line) ?? 0) + 1 / (RRF_K + i + 1)));
  }
  return [...scores].sort((x, y) => y[1] - x[1]).map(([line]) => line);
}

// Only keyword search is built. An embedding ranking can be added to the list given to rrf().
export function selectLines(lines, query) {
  if (lines.length <= SEND_ALL_LIMIT) return { lines, retrieval: 'all' };
  const top = new Set(rrf([bm25(lines, query)]).slice(0, TOP_K));
  // With no keyword match at all (common for non-English messages), a guess would be unsafe: send everything.
  if (!top.size) return { lines, retrieval: 'all' };
  return { lines: lines.filter((l) => l.type !== 'included' || top.has(l)), retrieval: 'keyword' };
}
