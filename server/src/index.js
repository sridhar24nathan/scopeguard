import mongoose from 'mongoose';
import { createApp } from './app.js';
import { createGroqChecker, createGroqDrafter, createGroqSplitter } from './ai.js';

const { MONGODB_URI, GROQ_API_KEY, GROQ_MODEL = 'openai/gpt-oss-120b', PORT = 4000, TRUST_PROXY = 0, NODE_ENV, AGREEMENT_FILTER = 'on', BASE_URL } = process.env;
if (!MONGODB_URI) throw new Error('MONGODB_URI is not set');

if (!BASE_URL && NODE_ENV === 'production') throw new Error('BASE_URL is not set');
// The smaller model takes over when the main one is rate-limited.
const ai = { apiKey: GROQ_API_KEY, model: GROQ_MODEL, fallbackModel: 'openai/gpt-oss-20b' };
await mongoose.connect(MONGODB_URI);
const app = createApp({
  checker: createGroqChecker({ ...ai, filter: AGREEMENT_FILTER !== 'off' }),
  splitter: createGroqSplitter(ai),
  drafter: createGroqDrafter(ai),
  secureCookies: NODE_ENV === 'production',
  trustProxy: Number(TRUST_PROXY),
  baseUrl: BASE_URL || 'http://localhost:5173',
  aiVersion: `${GROQ_MODEL}|filter:${AGREEMENT_FILTER}`,
});
app.listen(PORT, () => console.log(`ScopeGuard API on port ${PORT}`));
