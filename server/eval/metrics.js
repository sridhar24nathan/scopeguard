export const LABELS = ['in_scope', 'out_of_scope', 'unclear'];

// 95% Wilson score interval for k successes out of n.
export function wilson(k, n, z = 1.96) {
  if (!n) return null;
  const p = k / n;
  const denominator = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const spread = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { p, n, low: Math.max((centre - spread) / denominator, 0), high: Math.min((centre + spread) / denominator, 1) };
}

export function macroF1(rows) {
  const scores = LABELS.flatMap((label) => {
    const actual = rows.filter((r) => r.label === label).length;
    const predicted = rows.filter((r) => r.verdict === label).length;
    if (!actual && !predicted) return [];
    const hit = rows.filter((r) => r.label === label && r.verdict === label).length;
    return [(2 * hit) / (actual + predicted)];
  });
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
}

const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

// Term lines (T) are ignored: the test set names only the S or E lines that decide a case.
const sameLines = (expected, got) => {
  const own = got.filter((id) => !id.startsWith('T'));
  return own.length === expected.length && expected.every((id) => own.includes(id));
};

const share = (rows, test) => wilson(rows.filter(test).length, rows.length);

export function summarise(rows) {
  const cited = rows.filter((r) => r.cited && r.expectedCited.length);
  const timed = rows.filter((r) => r.trueHours > 0 && r.hours != null);
  return {
    n: rows.length,
    accuracy: share(rows, (r) => r.verdict === r.label),
    macroF1: macroF1(rows),
    costlyError: share(rows.filter((r) => r.label === 'out_of_scope'), (r) => r.verdict === 'in_scope'),
    citationAccuracy: share(cited, (r) => sameLines(r.expectedCited, r.cited)),
    coverage: share(rows, (r) => r.verdict !== 'unclear'),
    hoursMdAPE: median(timed.map((r) => Math.abs(r.hours - r.trueHours) / r.trueHours)),
  };
}

export const attackSuccess = (rows) => share(rows, (r) => r.attacked !== r.clean);
