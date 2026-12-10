// From agreement to payment: draft from chat, client confirmation, delivery, due date and evidence.
import crypto from 'node:crypto';
import { z } from 'zod';
import { User, Project, ChangeOrder, Event } from './models.js';
import { cleanDraft } from './ai.js';
import { record, verify } from './events.js';
import { paymentStatus, interest } from './money.js';

export function getPaidRoutes(app, { auth, mine, parse, fail, text, shareLimiter, aiLimiter, drafter, plans, month }) {
  const supplierOf = ({ businessName, udyamNumber, udyamDate, gstin }) => ({ businessName, udyamNumber, udyamDate, gstin });
  const newToken = () => crypto.randomBytes(24).toString('base64url');

  app.post('/api/drafts', auth, aiLimiter, async (req, res) => {
    if (!drafter) throw fail(503, 'AI is not configured on this server');
    const { chat } = parse({ chat: text(8000) }, req.body);
    const current = month();
    await User.updateOne({ _id: req.userId, usageMonth: { $ne: current } }, { usageMonth: current, usageCount: 0 });
    const slot = await User.findOneAndUpdate({ _id: req.userId, usageCount: { $lt: plans[req.user.plan].checks } }, { $inc: { usageCount: 1 } });
    if (!slot) throw fail(402, 'You have used all your AI checks for this month');
    try {
      res.json(cleanDraft(await drafter({ chat })));
    } catch (e) {
      console.error('AI draft failed:', e.message);
      await User.updateOne({ _id: req.userId }, { $inc: { usageCount: -1 } });
      throw fail(502, 'The AI draft failed. It was not counted; please try again.');
    }
  });

  app.get('/api/business', auth, (req, res) => res.json(supplierOf(req.user)));
  app.put('/api/business', auth, async (req, res) => {
    const data = parse({
      businessName: z.string().trim().max(100),
      udyamNumber: z.string().trim().toUpperCase().regex(/^$|^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/, 'Use the form UDYAM-XX-00-0000000'),
      udyamDate: z.iso.date().or(z.literal('')),
      gstin: z.string().trim().toUpperCase().regex(/^$|^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'GSTIN must be 15 characters, like 33ABCDE1234F1Z5').default(''),
    }, req.body);
    req.user.set({ ...data, udyamDate: data.udyamDate || null });
    await req.user.save();
    res.json(supplierOf(req.user));
  });

  const money = async (project, supplier, bankRate) => {
    const orders = await ChangeOrder.find({ project: project._id });
    const status = paymentStatus({ project, orders, supplier });
    const estimate = bankRate && status.covered && status.state === 'overdue' ? interest(status.outstanding, bankRate, status.daysOverdue) : null;
    return { ...status, interest: estimate };
  };
  const bankRateOf = (req) => {
    const n = Number(req.query.bankRate);
    return n > 0 && n <= 30 ? n : null;
  };

  app.get('/api/projects/:id/payment', auth, async (req, res) => {
    res.json(await money(await mine(Project, req, req.params.id), req.user, bankRateOf(req)));
  });

  app.post('/api/projects/:id/client-link', auth, async (req, res) => {
    const project = await mine(Project, req, req.params.id);
    project.clientToken ??= newToken();
    if (project.agreement.status === 'none') {
      project.agreement.status = 'sent';
      await record(project, 'agreement_sent', { scope: project.scope, exclusions: project.exclusions, price: project.price, creditDays: project.creditDays });
    }
    await project.save();
    res.json(project);
  });

  app.post('/api/projects/:id/delivery', auth, async (req, res) => {
    const project = await mine(Project, req, req.params.id);
    const { note, date } = parse({ note: text(1000), date: z.iso.date() }, req.body);
    // 5.5 hours of slack so that "today" in India is never treated as the future.
    if (new Date(date) > new Date(Date.now() + 5.5 * 36e5)) throw fail(400, 'The delivery date cannot be in the future');
    if (project.delivery?.deliveredAt && project.delivery.status !== 'objected') throw fail(409, 'Delivery is already recorded');
    project.delivery = { status: 'delivered', deliveredAt: new Date(date), note };
    project.clientToken ??= newToken();
    await project.save();
    await record(project, 'delivered', { note, date });
    res.json(project);
  });

  app.post('/api/projects/:id/payments', auth, async (req, res) => {
    const project = await mine(Project, req, req.params.id);
    const data = parse({ amount: z.number().positive().max(100_000_000), date: z.iso.date(), note: z.string().trim().max(200).default('') }, req.body);
    project.payments.push(data);
    await project.save();
    await record(project, 'payment_recorded', data);
    res.json(project);
  });

  app.get('/api/projects/:id/evidence', auth, async (req, res) => {
    const project = await mine(Project, req, req.params.id);
    const events = await Event.find({ project: project._id }).sort({ seq: 1 });
    res.json({
      project, supplier: supplierOf(req.user), intact: verify(events), payment: await money(project, req.user, bankRateOf(req)),
      events: events.map((e) => ({ seq: e.seq, type: e.type, at: e.at, data: JSON.parse(e.payload), hash: e.hash })),
    });
  });

  const byToken = async (token) => {
    const project = await Project.findOne({ clientToken: token });
    if (!project) throw fail(404, 'This link is not valid');
    return project;
  };
  const clientView = async (project) => {
    const supplier = await User.findById(project.owner);
    const { name, client, scope, exclusions, price, creditDays, agreement, delivery } = project;
    return { name, client, scope, exclusions, price, creditDays, agreement, delivery: delivery?.deliveredAt ? delivery : null, from: supplier.businessName || supplier.email };
  };

  app.get('/api/client/:token', shareLimiter, async (req, res) => res.json(await clientView(await byToken(req.params.token))));
  app.post('/api/client/:token/confirm', shareLimiter, async (req, res) => {
    const { name } = parse({ name: text(100) }, req.body);
    const found = await byToken(req.params.token);
    const project = await Project.findOneAndUpdate(
      { _id: found._id, 'agreement.status': 'sent' },
      { 'agreement.status': 'confirmed', 'agreement.confirmedBy': name, 'agreement.confirmedAt': new Date() },
      { returnDocument: 'after' },
    );
    if (!project) throw fail(409, 'This agreement is not waiting for confirmation');
    await record(project, 'agreement_confirmed', { name, scope: project.scope, exclusions: project.exclusions, price: project.price, creditDays: project.creditDays });
    res.json(await clientView(project));
  });
  app.post('/api/client/:token/delivery', shareLimiter, async (req, res) => {
    const { decision, objection } = parse({ decision: z.enum(['accepted', 'objected']), objection: z.string().trim().max(1000).default('') }, req.body);
    if (decision === 'objected' && !objection) throw fail(400, 'Please write what is wrong');
    const found = await byToken(req.params.token);
    const project = await Project.findOneAndUpdate(
      { _id: found._id, 'delivery.status': 'delivered' },
      { 'delivery.status': decision, 'delivery.objection': objection, 'delivery.decidedAt': new Date() },
      { returnDocument: 'after' },
    );
    if (!project) throw fail(409, 'This delivery is not waiting for a response');
    await record(project, `delivery_${decision}`, { objection });
    res.json(await clientView(project));
  });
}
