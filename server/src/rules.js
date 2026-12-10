// A3b: rules applied in order after every model answer. Plain code, no AI.
import { bm25, rrf } from './lines.js';

export function applyRules({ verdict, citedIds }, lines, { kind, revisionsUsed } = {}) {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const ids = [...new Set(Array.isArray(citedIds) ? citedIds : [])];
  const rules = [];
  let result = ['in_scope', 'out_of_scope', 'unclear'].includes(verdict) ? verdict : 'unclear';

  // R1 Unknown IDs are removed.
  let cited = ids.map((id) => byId.get(id)).filter(Boolean);
  if (cited.length < ids.length) rules.push('R1');
  const cites = (type) => cited.some((l) => l.type === type);

  // R2 Exclusion wins: both lines stay cited so the user can see the clash.
  if (result === 'in_scope' && cites('excluded')) { result = 'unclear'; rules.push('R2'); }
  // R3 No proof.
  if (result === 'in_scope' && !cites('included')) { result = 'unclear'; rules.push('R3'); }

  // R4 Revision counter: this request would be revision number revisionsUsed + 1.
  const limit = byId.get('T3');
  const allowed = limit ? Number(limit.text.match(/\d+$/)?.[0]) : NaN;
  if (kind === 'change_existing' && Number.isInteger(allowed) && revisionsUsed >= allowed) {
    result = 'out_of_scope';
    if (!cited.includes(limit)) cited = [...cited, limit];
    rules.push('R4');
  }

  // R5 Not listed: out of scope with no exclusion behind it. Not for R4, which has its own line.
  const notListed = result === 'out_of_scope' && !cites('excluded') && !rules.includes('R4');
  if (notListed) rules.push('R5');
  return { verdict: result, cited, rules, notListed };
}

const trigrams = (s) => {
  const t = ` ${s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
  return new Set(Array.from({ length: Math.max(t.length - 2, 0) }, (_, i) => t.slice(i, i + 3)));
};

// The 3 lines closest in wording (keyword and letter-group overlap), not in meaning.
export function nearestLines(lines, query, count = 3) {
  const candidates = lines.filter((l) => l.type !== 'term');
  const wanted = trigrams(query);
  const similarity = (l) => {
    const own = trigrams(l.text);
    return [...own].filter((g) => wanted.has(g)).length / (Math.sqrt(own.size * wanted.size) || 1);
  };
  const byLetters = [...candidates].sort((a, b) => similarity(b) - similarity(a));
  return rrf([bm25(candidates, query), byLetters]).slice(0, count);
}
