import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { applyRules } from './rules.js';
import { mark, unmark, scrub } from './security.js';
import { pert, roundUpHalf } from './estimate.js';
import { KINDS } from './split.js';

const prompt = (name) => readFileSync(new URL(`../prompts/${name}.md`, import.meta.url), 'utf8').trim();
const system = prompt('scope-check');
const replySystem = prompt('reply-draft');
const splitSystem = prompt('split-requests');
const agreementSystem = prompt('agreement-draft');

const str = { type: 'string' };
const list = { type: 'array', items: str };
const object = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

// A3a: the verdict schema, exactly as specified.
export const verdictSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'cited_ids', 'reason', 'clarifying_question'],
  properties: {
    verdict: { type: 'string', enum: ['in_scope', 'out_of_scope', 'unclear'] },
    cited_ids: list,
    reason: str,
    clarifying_question: { type: ['string', 'null'] },
  },
};
const num = { type: 'number' };
const replySchema = object({ optimistic: num, likely: num, pessimistic: num, reply: str, changeTitle: str, changeDescription: str });
const agreementSchema = object({ client: str, projectName: str, scope: list, exclusions: list, price: { type: 'number' }, creditDays: { type: 'integer' }, unclear: list });

// The same shapes, checked again on the server.
const texts = z.array(z.string());
const splitSchema = object({ asks: { type: 'array', items: object({ ask_id: { type: 'integer' }, quote: str, gist: str, kind: { type: 'string', enum: KINDS } }) } });
const splitShape = z.strictObject({ asks: z.array(z.strictObject({ ask_id: z.number().int(), quote: z.string(), gist: z.string(), kind: z.enum(KINDS) })) });
const verdictShape = z.strictObject({ verdict: z.enum(['in_scope', 'out_of_scope', 'unclear']), cited_ids: texts, reason: z.string(), clarifying_question: z.string().nullable() });
const replyShape = z.strictObject({ optimistic: z.number(), likely: z.number(), pessimistic: z.number(), reply: z.string(), changeTitle: z.string(), changeDescription: z.string() });
const agreementShape = z.strictObject({ client: z.string(), projectName: z.string(), scope: texts, exclusions: texts, price: z.number(), creditDays: z.number().int(), unclear: texts });

class BadOutput extends Error {}

async function ask({ apiKey, model, fetchImpl, name, system, input, schema, shape, temperature }) {
  const res = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(30_000),
    // Structured outputs do not support streaming, so none is requested.
    body: JSON.stringify({
      model,
      temperature,
      messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(input) }],
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
    }),
  });
  if (!res.ok) {
    // Groq's strict mode can intermittently fail its own validation; that is worth one more try.
    const code = (await res.json().catch(() => null))?.error?.code;
    const message = `Groq request failed with status ${res.status}`;
    throw code === 'json_validate_failed' ? new BadOutput(message) : Object.assign(new Error(message), { status: res.status });
  }
  try {
    return shape.parse(JSON.parse((await res.json()).choices[0].message.content));
  } catch {
    throw new BadOutput('The model returned invalid JSON');
  }
}

// One retry, only for output that failed to parse or match the schema.
async function retryBad(options) {
  try {
    return await ask(options);
  } catch (e) {
    if (!(e instanceof BadOutput)) throw e;
    return ask(options);
  }
}

// If the main model is rate-limited, use the smaller one.
async function askTwice({ fallbackModel, ...options }) {
  try {
    return await retryBad(options);
  } catch (e) {
    if (e.status !== 429 || !fallbackModel || fallbackModel === options.model) throw e;
    return retryBad({ ...options, model: fallbackModel });
  }
}

// The verdict call on its own, used by the app and by the evaluation.
export function createGroqJudge({ apiKey, model, fallbackModel, fetchImpl = fetch }) {
  if (!apiKey) return null;
  return ({ lines, message, gist }, temperature = 0) => askTwice({
    apiKey, model, fallbackModel, fetchImpl, name: 'scope_check', system, schema: verdictSchema, shape: verdictShape, temperature,
    input: { agreement: lines.map(({ id, text }) => ({ id, text })), clientMessage: mark(message), englishGist: gist && mark(gist) },
  });
}

export function createGroqDraftReply({ apiKey, model, fallbackModel, fetchImpl = fetch }) {
  if (!apiKey) return null;
  return ({ verdict, cited, message, past = [] }) => askTwice({
    apiKey, model, fallbackModel, fetchImpl, name: 'reply_draft', system: replySystem, schema: replySchema, shape: replyShape, temperature: 0.2,
    input: { verdict, citedLines: cited.map((l) => l.text), clientMessage: mark(message), pastJobs: past },
  });
}

// A3c: a firm verdict must survive two more samples at temperature 0.7, or it becomes "unclear".
export async function agreementFilter(first, sample, lines, facts) {
  const { verdict, rules } = ground(first, lines, facts);
  // R4 is counted by code, so sampling the model again cannot change it.
  if (verdict === 'unclear' || rules.includes('R4')) return first;
  const others = await Promise.all([1, 2].map((n) => sample(n)));
  if (others.every((o) => ground(o, lines, facts).verdict === verdict)) return first;
  return {
    ...first,
    verdict: 'unclear',
    disagreed: true,
    reason: 'The AI gave different answers when asked three times, so this needs a question to the client.',
    clarifying_question: others.find((o) => o.verdict === 'unclear')?.clarifying_question ?? null,
  };
}

export function createGroqChecker(options) {
  if (!options.apiKey) return null;
  const judge = createGroqJudge(options);
  const draft = createGroqDraftReply(options);
  return async ({ lines, message, gist, facts, past }) => {
    let judged = await judge({ lines, message, gist });
    if (options.filter !== false) judged = await agreementFilter(judged, () => judge({ lines, message, gist }, 0.7), lines, facts);
    // The reply is written for the verdict the server accepts, not the one the model proposed.
    const { verdict, cited } = ground(judged, lines, facts);
    return { ...judged, ...(await draft({ verdict, cited, message, past })) };
  };
}

// The model only returns line IDs; the text shown to users always comes from the database.
export function ground(raw, lines, facts) {
  const { verdict, cited, rules, notListed } = applyRules({ verdict: raw.verdict, citedIds: raw.cited_ids }, lines, facts);
  const estimate = pert(raw);
  const clarifyingQuestion = verdict === 'unclear' ? scrub(unmark(raw.clarifying_question ?? '')).trim().slice(0, 500) : '';
  return {
    verdict,
    cited,
    rules: raw.disagreed ? [...rules, 'AF'] : rules,
    notListed,
    clarifyingQuestion,
    reason: scrub(unmark(raw.reason ?? '')).slice(0, 1000),
    estimate,
    hours: verdict === 'in_scope' ? 0 : roundUpHalf(estimate.e),
    reply: clarifyingQuestion || scrub(unmark(raw.reply ?? '')).slice(0, 1500),
    changeTitle: scrub(unmark(raw.changeTitle ?? '')).slice(0, 150),
    changeDescription: scrub(unmark(raw.changeDescription ?? '')).slice(0, 1500),
  };
}

export function createGroqSplitter({ apiKey, model, fallbackModel, fetchImpl = fetch }) {
  if (!apiKey) return null;
  return async ({ message, markers }) =>
    (await askTwice({ apiKey, model, fallbackModel, fetchImpl, name: 'split_requests', system: splitSystem, input: { message: mark(message), markers }, schema: splitSchema, shape: splitShape, temperature: 0 }))
      .asks.map((a) => ({ ...a, quote: unmark(a.quote), gist: unmark(a.gist) }));
}

export function createGroqDrafter({ apiKey, model, fallbackModel, fetchImpl = fetch }) {
  if (!apiKey) return null;
  return ({ chat }) => askTwice({ apiKey, model, fallbackModel, fetchImpl, name: 'agreement_draft', system: agreementSystem, input: { chat: mark(chat) }, schema: agreementSchema, shape: agreementShape, temperature: 0.1 });
}

export function cleanDraft(raw) {
  const lines = (a) => (Array.isArray(a) ? a : []).map((l) => String(l).trim().slice(0, 300)).filter(Boolean).slice(0, 40);
  return {
    client: String(raw.client ?? '').slice(0, 100),
    name: String(raw.projectName ?? '').slice(0, 100),
    scope: lines(raw.scope),
    exclusions: lines(raw.exclusions),
    price: Math.max(Number(raw.price) || 0, 0),
    creditDays: Math.min(Math.max(Math.round(Number(raw.creditDays) || 0), 0), 365),
    unclear: lines(raw.unclear).slice(0, 8),
  };
}
