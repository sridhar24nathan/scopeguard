// A1: message understanding. Everything here except the model call is plain code.
import { readFileSync } from 'node:fs';

const markers = JSON.parse(readFileSync(new URL('../config/markers.json', import.meta.url), 'utf8'));
export const MAX_ASKS = 8;
export const KINDS = ['new_feature', 'change_existing', 'bug_fix', 'question', 'approval'];
export const needsVerdict = (kind) => kind === 'new_feature' || kind === 'change_existing';

// NFC, single spaces, and letters stretched three or more times cut to one ("pleeease" → "please").
export const normalise = (s) =>
  s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/([a-z])\1{2,}/gi, '$1').trim();

export function scriptOf(s) {
  const found = [
    /[ऀ-ॿ]/.test(s) && 'devanagari',
    /[஀-௿]/.test(s) && 'tamil',
    /[A-Za-z]/.test(s) && 'roman',
  ].filter(Boolean);
  return found.length > 1 ? 'mixed' : found[0] ?? 'roman';
}

export function markersIn(s) {
  const text = ` ${s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')} `;
  return Object.values(markers).flat().filter((m, i, all) => text.includes(` ${m} `) && all.indexOf(m) === i);
}

// An ask is kept only if its quote really is in the message.
export function checkAsks(raw, normalised) {
  const seen = new Set();
  const kept = [];
  let dropped = 0;
  for (const ask of Array.isArray(raw) ? raw : []) {
    const quote = String(ask.quote ?? '');
    const key = `${quote}|${ask.gist}`;
    if (!quote.trim() || !normalised.includes(quote) || !KINDS.includes(ask.kind)) { dropped++; continue; }
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ quote, gist: String(ask.gist ?? '').slice(0, 300), kind: ask.kind });
  }
  return { asks: kept.slice(0, MAX_ASKS).map((a, i) => ({ askId: i + 1, ...a })), dropped, skipped: Math.max(kept.length - MAX_ASKS, 0) };
}
