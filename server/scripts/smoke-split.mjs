// The worked example through the real splitter and verdict calls. node --env-file=.env scripts/smoke-split.mjs
import { createGroqChecker, createGroqSplitter, ground } from '../src/ai.js';
import { buildLines } from '../src/lines.js';
import { normalise, markersIn, checkAsks, needsVerdict } from '../src/split.js';

const options = { apiKey: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL };
const lines = buildLines({ scope: ['5 page website'], exclusions: ['Online payments'], price: 15000, hourlyRate: 500 });
const message = normalise('Site super ah iruku! Payment-ku UPI add pannunga, appuram footer la Insta link podunga');
const { asks, dropped } = checkAsks(await createGroqSplitter(options)({ message, markers: markersIn(message) }), message);
console.log(`${asks.length} asks, ${dropped} dropped`);
for (const ask of asks) {
  if (!needsVerdict(ask.kind)) { console.log(`${ask.askId}. ${ask.kind}: "${ask.quote}"`); continue; }
  const facts = { kind: ask.kind, revisionsUsed: 0 };
  const r = ground(await createGroqChecker(options)({ lines, message: ask.quote, gist: ask.gist, facts }), lines, facts);
  console.log(`${ask.askId}. ${r.verdict} [${r.cited.map((l) => l.id)}] ${r.hours}h "${ask.quote}"\n   reply: ${r.reply}`);
}
