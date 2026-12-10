// A4: hours and pricing. Plain code; money is counted in whole paise.
export const GST_RATE = 0.18;
export const GST_NOTE = 'GST shown for convenience; check with your accountant.';

// E = (O + 4M + P) / 6 and sigma = (P − O) / 6.
export function pert({ optimistic, likely, pessimistic }) {
  const [o, m, p] = [optimistic, likely, pessimistic].map((h) => Math.min(Math.max(Number(h) || 0, 0), 500)).sort((a, b) => a - b);
  return { o, m, p, e: (o + 4 * m + p) / 6, sigma: (p - o) / 6, wide: o > 0 && p > 3 * o };
}

export const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

// H = w × H_analog + (1 − w) × E, with w = n / (n + 3).
export function blend(e, analogHours) {
  const found = analogHours.slice(0, 3);
  const n = found.length;
  const w = n / (n + 3);
  return { n, analog: median(found), hours: n ? w * median(found) + (1 - w) * e : e };
}

// Median of actual/estimated over the last 10 finished jobs, kept between 0.5 and 2.
export function biasRatio(jobs) {
  const ratios = jobs.slice(0, 10).filter((j) => j.estimated > 0 && j.actual > 0).map((j) => j.actual / j.estimated);
  return ratios.length ? Math.min(Math.max(median(ratios), 0.5), 2) : 1;
}

export const roundUpHalf = (hours) => Math.ceil(hours * 2 - 1e-9) / 2;

export function price({ hours, rate, gstin, clientInIndia }) {
  const billed = roundUpHalf(hours);
  const subtotalPaise = Math.round(billed * Math.round(rate * 100));
  const gstPaise = gstin && clientInIndia ? Math.round(subtotalPaise * GST_RATE) : 0;
  return { hours: billed, rate, subtotalPaise, gstPaise, totalPaise: subtotalPaise + gstPaise };
}
