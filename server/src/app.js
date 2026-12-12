import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User, Project, Check, ChangeOrder, Session } from './models.js';
import { hashPassword, checkPassword } from './security.js';
import { ground } from './ai.js';
import { buildLines, linesOf, selectLines } from './lines.js';
import { nearestLines } from './rules.js';
import { normalise, scriptOf, markersIn, checkAsks, needsVerdict } from './split.js';
import { record } from './events.js';
import { newLink, sha256, ist, approvalText } from './approval.js';
import { blend, biasRatio, price, roundUpHalf } from './estimate.js';
import { similarJobs } from './lines.js';
import { getPaidRoutes } from './getpaid.js';
import { readdirSync, readFileSync } from 'node:fs';

// A change to any prompt must not reuse verdicts cached under the old one.
const promptsDir = new URL('../prompts/', import.meta.url);
export const PROMPT_VERSION = sha256(readdirSync(promptsDir).sort().map((f) => `${f}\n${readFileSync(new URL(f, promptsDir), 'utf8')}`).join('\n'));

export const PLANS = { free: { projects: 1, checks: 10 }, pro: { projects: 15, checks: 300 } };

const fail = (status, message) => Object.assign(new Error(message), { status });
const parse = (shape, body) => {
  const r = z.object(shape).safeParse(body ?? {});
  if (!r.success) throw fail(400, `${r.error.issues[0].path.join('.')}: ${r.error.issues[0].message}`);
  return r.data;
};
const id = (value) => {
  if (!mongoose.isValidObjectId(value)) throw fail(404, 'Not found');
  return value;
};
const text = (max) => z.string().trim().min(1).max(max);
const lines = z.array(text(300)).max(40);
const money = z.number().positive().max(100_000_000);
const projectShape = {
  name: text(100), client: text(100), scope: lines.min(1), exclusions: lines, price: money, hourlyRate: money,
  creditDays: z.number().int().min(0).max(365).default(0),
  revisionLimit: z.number().int().min(0).max(50).nullable().default(null),
  clientInIndia: z.boolean().default(true),
};
const month = () => new Date().toISOString().slice(0, 7);

export function createApp({ checker, splitter, drafter, secureCookies = false, trustProxy = 0, authLimit = 20, baseUrl = 'http://localhost:5173', aiVersion = '' }) {
  const app = express();
  app.set('trust proxy', trustProxy);
  app.use(helmet());
  app.use(express.json({ limit: '30kb' }));
  app.use(cookieParser());

  // Cross-site forms cannot send this content type, which blocks CSRF alongside SameSite=Lax.
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) && !req.is('application/json')) return next(fail(415, 'Send JSON'));
    next();
  });

  const limiter = (windowMs, limit, extra = {}) =>
    rateLimit({ windowMs, limit, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Try again shortly.' }, ...extra });
  const authLimiter = limiter(15 * 60_000, authLimit);
  const shareLimiter = limiter(15 * 60_000, 60);
  const aiLimiter = limiter(60_000, 8, { keyGenerator: (req) => req.userId });
  // Per user or link as well as per IP.
  const aiIpLimiter = limiter(60_000, 24, { keyGenerator: (req) => ipKeyGenerator(req.ip) });
  // Only failed logins count, so someone guessing cannot lock out the owner's correct login.
  const emailLimiter = limiter(15 * 60_000, 10, { skipSuccessfulRequests: true, keyGenerator: (req) => String(req.body?.email ?? '').trim().toLowerCase() || ipKeyGenerator(req.ip) });
  const linkLimiter = limiter(15 * 60_000, 30, { keyGenerator: (req) => sha256(req.params.token) });

  const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };
  // A new session ID at every login; the old one is deleted.
  const signIn = async (req, res, user) => {
    if (req.cookies.sg) await Session.deleteOne({ tokenHash: sha256(req.cookies.sg) });
    const token = crypto.randomBytes(32).toString('base64url');
    await Session.create({ tokenHash: sha256(token), user: user._id, expiresAt: new Date(Date.now() + 7 * 864e5) });
    res.cookie('sg', token, { ...cookie, maxAge: 7 * 864e5 });
  };
  const profile = (user) => ({
    email: user.email,
    plan: user.plan,
    limits: PLANS[user.plan],
    checksUsed: user.usageMonth === month() ? user.usageCount : 0,
    projectsUsed: user.projectCount,
    waitlisted: Boolean(user.waitlistedAt),
  });
  const auth = async (req, res, next) => {
    // A value that is not a session token is refused without asking the database.
    const token = req.cookies.sg;
    if (!/^[\w-]{43}$/.test(token ?? '')) return next(fail(401, 'Please log in'));
    const session = await Session.findOne({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
    req.user = session && (await User.findById(session.user));
    if (!req.user) return next(fail(401, 'Please log in'));
    req.userId = req.user.id;
    next();
  };
  const mine = async (Model, req, value) => {
    const doc = await Model.findOne({ _id: id(value), owner: req.userId });
    if (!doc) throw fail(404, 'Not found');
    return doc;
  };

  app.get('/api/health', (req, res) => res.json({ ok: true, database: mongoose.connection.readyState === 1, ai: Boolean(checker) }));

  const credentials = { email: z.string().trim().toLowerCase().pipe(z.email()), password: z.string().min(8).max(200) };
  app.post('/api/auth/signup', authLimiter, async (req, res) => {
    const { email, password } = parse(credentials, req.body);
    const passwordHash = await hashPassword(password);
    const user = await User.create({ email, passwordHash }).catch((e) => {
      throw e.code === 11000 ? fail(409, 'That email already has an account') : e;
    });
    await signIn(req, res, user);
    res.status(201).json(profile(user));
  });
  app.post('/api/auth/login', authLimiter, emailLimiter, async (req, res) => {
    const { email, password } = parse(credentials, req.body);
    const user = await User.findOne({ email });
    if (!user || !(await checkPassword(password, user.passwordHash))) throw fail(401, 'Wrong email or password');
    if (!user.passwordHash.startsWith('argon2id$')) {
      user.passwordHash = await hashPassword(password);
      await user.save();
    }
    await signIn(req, res, user);
    res.json(profile(user));
  });
  app.post('/api/auth/logout', async (req, res) => {
    if (req.cookies.sg) await Session.deleteOne({ tokenHash: sha256(req.cookies.sg) });
    res.clearCookie('sg', cookie).json({ ok: true });
  });
  app.get('/api/me', auth, (req, res) => res.json(profile(req.user)));
  app.post('/api/waitlist', auth, async (req, res) => {
    req.user.waitlistedAt ??= new Date();
    await req.user.save();
    res.json(profile(req.user));
  });

  app.get('/api/projects', auth, async (req, res) => res.json(await Project.find({ owner: req.userId }).sort({ createdAt: -1 })));
  app.post('/api/projects', auth, async (req, res) => {
    const data = parse(projectShape, req.body);
    const slot = await User.findOneAndUpdate(
      { _id: req.userId, projectCount: { $lt: PLANS[req.user.plan].projects } },
      { $inc: { projectCount: 1 } },
    );
    if (!slot) throw fail(402, 'Your plan’s project limit is reached');
    const project = await Project.create({ ...data, lines: buildLines(data), owner: req.userId });
    await record(project, 'project_created', data);
    res.status(201).json(project);
  });
  app.get('/api/projects/:id', auth, async (req, res) => {
    const project = await mine(Project, req, req.params.id);
    const [checks, orders] = await Promise.all([
      Check.find({ project: project.id }).sort({ createdAt: -1, askId: 1 }).limit(100),
      ChangeOrder.find({ project: project.id }).select('-tokenHash'),
    ]);
    const acceptedTotal = orders.filter((o) => o.status === 'accepted').reduce((sum, o) => sum + o.amount, 0);
    const revisionsUsed = await countRevisions(project);
    res.json({ project: { ...project.toObject(), lines: linesOf(project) }, checks, orders, acceptedTotal, revisionsUsed });
  });
  app.put('/api/projects/:id', auth, async (req, res) => {
    const project = await mine(Project, req, req.params.id);
    if (project.agreement?.status === 'confirmed') throw fail(409, 'The client has confirmed this agreement. Use a change order.');
    const data = parse(projectShape, req.body);
    project.set({ ...data, lines: buildLines(data), 'agreement.status': 'none' });
    await project.save();
    await record(project, 'agreement_edited', data);
    res.json(project);
  });

  const countRevisions = (project) => Check.countDocuments({ owner: project.owner, project: project._id, revisionUsedAt: { $ne: null } });

  app.post('/api/checks/:id/revision', auth, async (req, res) => {
    const { used } = parse({ used: z.boolean() }, req.body);
    const check = await mine(Check, req, req.params.id);
    const project = await mine(Project, req, check.project);
    if (used) {
      if (project.revisionLimit == null) throw fail(409, 'This project has no revision limit');
      if (check.revisionUsedAt) throw fail(409, 'This request is already counted');
      if ((await countRevisions(project)) >= project.revisionLimit) throw fail(409, 'All included revisions are used');
    } else if (!check.revisionUsedAt) throw fail(409, 'This request is not counted');
    check.revisionUsedAt = used ? new Date() : null;
    await check.save();
    await record(project, used ? 'revision_counted' : 'revision_removed', { message: check.message });
    res.json(check);
  });

  app.post('/api/projects/:id/checks', aiIpLimiter, auth, aiLimiter, async (req, res) => {
    if (!checker || !splitter) throw fail(503, 'AI is not configured on this server');
    // Not trimmed or changed: the original is kept for quoting.
    const { message } = parse({ message: z.string().max(3000).refine((m) => m.trim(), 'Paste a message') }, req.body);
    const project = await mine(Project, req, req.params.id);
    const clean = normalise(message);
    const revisionsUsed = await countRevisions(project);
    const accepted = await ChangeOrder.find({ owner: req.userId, status: 'accepted' }).sort({ decidedAt: -1 }).limit(200);
    // The same message about the same facts, prompts and model gets the same stored answer, and is not charged again.
    const cacheKey = sha256(JSON.stringify([PROMPT_VERSION, aiVersion, clean,linesOf(project), revisionsUsed, accepted.map((o) => [o.id, o.actualHours ?? null])]));
    const previous = await Check.findOne({ owner: req.userId, project: project._id, cacheKey }).sort({ createdAt: -1 });
    if (previous) {
      const checks = await Check.find({ owner: req.userId, project: project._id, batch: previous.batch }).sort({ askId: 1 });
      return res.json({ checks, dropped: 0, skipped: 0, cached: true });
    }
    const current = month();
    await User.updateOne({ _id: req.userId, usageMonth: { $ne: current } }, { usageMonth: current, usageCount: 0 });
    const slot = await User.findOneAndUpdate(
      { _id: req.userId, usageCount: { $lt: PLANS[req.user.plan].checks } },
      { $inc: { usageCount: 1 } },
    );
    if (!slot) throw fail(402, 'You have used all your checks for this month');
    const found = markersIn(clean);
    const shared = { message, owner: req.userId, project: project._id, batch: crypto.randomUUID(), cacheKey, script: scriptOf(clean), markers: found };
    const results = [];
    let split;
    try {
      split = checkAsks(await splitter({ message: clean, markers: found }), clean);
      if (!split.asks.length && split.dropped) throw new Error('No ask had a quote from the message');
      const bias = biasRatio(accepted.filter((o) => o.actualHours).map((o) => ({ actual: o.actualHours, estimated: o.estimatedHours ?? o.hours })));
      const history = accepted.map((o) => ({ id: o.id, type: 'included', text: `${o.title}. ${o.description}`, title: o.title, hours: o.actualHours ?? o.hours }));
      // One after another, to stay within the model's rate limit.
      for (const ask of split.asks) {
        if (!needsVerdict(ask.kind)) {
          results.push({ ...ask, verdict: 'not_a_request', cited: [], rules: [], reason: '', hours: 0, reply: '' });
          continue;
        }
        const query = `${ask.gist} ${ask.quote}`;
        const { lines: shown, retrieval } = selectLines(linesOf(project), query);
        const facts = { kind: ask.kind, revisionsUsed };
        // Citations are checked against the lines the model was shown.
        // The most similar finished jobs: shown to the model, and blended into its estimate.
        const similar = similarJobs(history, ask.gist).slice(0, 5);
        const raw = await checker({ lines: shown, message: ask.quote, gist: ask.gist, facts, past: similar.map(({ title, hours }) => ({ title, hours })) });
        const result = { ...ask, ...ground(raw, shown, facts), retrieval };
        if (result.verdict !== 'in_scope') {
          const mixed = blend(result.estimate.e, similar.slice(0, 3).map((j) => j.hours));
          const unbiased = mixed.hours;
          result.estimate = { ...result.estimate, n: mixed.n, analog: mixed.analog, bias, hours: unbiased };
          result.hours = roundUpHalf(unbiased * bias);
        }
        if (result.notListed) result.nearest = nearestLines(linesOf(project), query);
        results.push(result);
      }
    } catch (e) {
      console.error('AI check failed:', e.message);
      // Refunded only in the month it was charged, and never below zero.
      await User.updateOne({ _id: req.userId, usageMonth: current, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 } });
      throw fail(502, 'The AI check failed. It was not counted; please try again.');
    }
    const checks = await Check.insertMany(results.map((r) => ({ ...shared, ...r })));
    for (const c of checks) {
      await record(project, 'scope_check', { message, quote: c.quote, kind: c.kind, verdict: c.verdict, cited: c.cited.map((l) => `${l.id}: ${l.text}`), hours: c.hours, rules: [...c.rules] });
    }
    res.status(201).json({ checks, dropped: split.dropped, skipped: split.skipped });
  });

  const orderShape = { title: text(150), description: text(1500), hours: z.number().positive().max(500) };
  // Pricing runs on the server only (A4.5).
  const priced = (hours, rate, user, project) => {
    const p = price({ hours, rate, gstin: user.gstin, clientInIndia: project.clientInIndia });
    return { ...p, amount: p.totalPaise / 100 };
  };

  app.post('/api/checks/:id/change-order', auth, async (req, res) => {
    const check = await mine(Check, req, req.params.id);
    if (check.verdict === 'not_a_request') throw fail(409, 'This is not a request for new work');
    const data = parse(orderShape, req.body);
    const project = await mine(Project, req, check.project);
    const order = await ChangeOrder.create({
      title: data.title,
      description: data.description,
      ...priced(data.hours, project.hourlyRate, req.user, project),
      estimatedHours: check.estimate?.hours || check.hours || data.hours,
      owner: req.userId,
      project: project.id,
      check: check.id,
    }).catch((e) => {
      throw e.code === 11000 ? fail(409, 'A change order already exists for this check') : e;
    });
    res.status(201).json(order);
  });
  app.put('/api/change-orders/:id', auth, async (req, res) => {
    const order = await mine(ChangeOrder, req, req.params.id);
    if (order.status !== 'draft') throw fail(409, 'Only drafts can be edited');
    const data = parse(orderShape, req.body);
    const project = await mine(Project, req, order.project);
    order.set({ title: data.title, description: data.description, ...priced(data.hours, order.rate ?? project.hourlyRate, req.user, project) });
    res.json(await order.save());
  });
  // A4.4: what the job really took, used to correct later estimates.
  app.post('/api/change-orders/:id/actual-hours', auth, async (req, res) => {
    const { hours } = parse({ hours: z.number().positive().max(2000) }, req.body);
    const order = await mine(ChangeOrder, req, req.params.id);
    if (order.status !== 'accepted') throw fail(409, 'Only accepted work can be finished');
    order.actualHours = hours;
    res.json(await order.save());
  });
  // Creating a link again replaces the old one. The address comes from BASE_URL, never the request.
  app.post('/api/change-orders/:id/send', auth, async (req, res) => {
    const order = await mine(ChangeOrder, req, req.params.id);
    if (!['draft', 'sent'].includes(order.status)) throw fail(409, 'This change order is already decided and locked');
    const project = await mine(Project, req, order.project);
    // Orders saved before prices were kept in paise are priced again here, so the client never sees a missing total.
    if (!Number.isInteger(order.totalPaise)) order.set(priced(order.hours, order.rate ?? project.hourlyRate, req.user, project));
    const { url, stored } = newLink(baseUrl);
    const resent = order.status === 'sent';
    order.set({ status: 'sent', ...stored });
    await order.save();
    await record(project, resent ? 'change_order_resent' : 'change_order_sent', { title: order.title, hours: order.hours, amount: order.amount });
    res.json({ ...order.toObject(), tokenHash: undefined, url });
  });

  const byLink = async (token) => {
    const order = await ChangeOrder.findOne({ tokenHash: sha256(token) });
    if (!order) throw fail(404, 'This link is not valid. Ask for a new one.');
    if (order.status === 'sent' && order.tokenExpires < new Date()) throw fail(410, 'This link has expired. Ask for a new one.');
    return order;
  };
  const publicView = async (order) => {
    const project = await Project.findById(order.project);
    const check = await Check.findById(order.check);
    const { title, description, hours, rate, subtotalPaise, gstPaise, totalPaise, status, decidedAt } = order;
    const view = {
      title, description, hours, rate, subtotalPaise, gstPaise, totalPaise, status, decidedAt,
      project: project.name, client: project.client,
      quote: check?.quote || check?.message || '',
      cited: (check?.cited ?? []).map(({ id, type, text }) => ({ id, type, text })),
    };
    // After acceptance, the client sees exactly the text they accepted, not one rebuilt from later edits.
    if (order.acceptance?.text) return { ...view, text: order.acceptance.text, textHash: order.acceptance.textHash };
    return { ...view, text: approvalText(view), textHash: sha256(approvalText(view)) };
  };
  app.get('/api/share/:token', shareLimiter, linkLimiter, async (req, res) => {
    res.set('Referrer-Policy', 'no-referrer');
    const order = await byLink(req.params.token);
    const view = await publicView(order);
    await record(await Project.findById(order.project), 'link_opened', { title: order.title });
    res.json(view);
  });
  app.post('/api/share/:token', shareLimiter, linkLimiter, async (req, res) => {
    const { decision, approved, textHash } = parse({ decision: z.enum(['accepted', 'declined']), approved: z.boolean().default(false), textHash: z.string().default('') }, req.body);
    const found = await byLink(req.params.token);
    if (found.tokenUsed || found.status !== 'sent') throw fail(409, 'This link has already been used. The decision cannot be changed.');
    const shown = (await publicView(found)).text;
    if (decision === 'accepted') {
      if (!approved) throw fail(400, 'Tick the approval box first');
      if (textHash !== sha256(shown)) throw fail(409, 'This change order has changed. Reload the page and read it again.');
    }
    const now = new Date();
    const acceptance = decision === 'accepted'
      ? { text: shown, textHash: sha256(shown), atUtc: now.toISOString(), atIst: ist(now), ip: req.ip, userAgent: String(req.get('user-agent') ?? '').slice(0, 300) }
      : undefined;
    // The filter makes the link single use even if two requests arrive together.
    const order = await ChangeOrder.findOneAndUpdate(
      { _id: found._id, status: 'sent', tokenHash: found.tokenHash, tokenUsed: { $ne: true } },
      { status: decision, tokenUsed: true, decidedAt: now, acceptance },
      { returnDocument: 'after' },
    );
    if (!order) throw fail(409, 'This link has already been used. The decision cannot be changed.');
    await record(await Project.findById(order.project), `change_order_${decision}`, { title: order.title, amount: order.amount, ...acceptance });
    res.json(await publicView(order));
  });

  getPaidRoutes(app, { auth, mine, parse, fail, text, shareLimiter, aiLimiter, drafter, plans: PLANS, month, profile });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, req, res, next) => {
    const status = err.status ?? 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : err.message });
  });
  return app;
}
