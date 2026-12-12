// Full flow against a real MongoDB. Use a throwaway database: it is dropped afterwards.
// TEST_MONGODB_URI=... npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User, Project, Check, ChangeOrder, Event, Session } from '../src/models.js';

const uri = process.env.TEST_MONGODB_URI;

// Stand-in for the language model, used by tests only.
const checker = async () => ({ verdict: 'out_of_scope', cited_ids: ['E1'], reason: 'Payments are excluded.', optimistic: 4, likely: 4, pessimistic: 4, reply: 'Sure, I will send a change order.', changeTitle: 'Online payments', changeDescription: 'Add online payments.' });

// Stand-in splitter: one request quoting the whole message, plus one invented quote that must be dropped.
const splitter = async ({ message }) => [
  { ask_id: 1, quote: message, gist: 'A change', kind: message.includes('change') ? 'change_existing' : 'new_feature' },
  { ask_id: 2, quote: 'words that are not there', gist: 'Invented', kind: 'new_feature' },
];

test('signup to accepted change order', { skip: !uri && 'set TEST_MONGODB_URI to run' }, async (t) => {
  await mongoose.connect(uri, { dbName: `scopeguard_test_${Date.now()}` });
  await Promise.all([User, Project, Check, ChangeOrder, Event, Session].map((m) => m.init()));
  const server = createApp({ checker, splitter }).listen(0);
  t.after(async () => { server.closeAllConnections(); server.close(); for (const m of [User, Project, Check, ChangeOrder, Event, Session]) await m.collection.drop(); await mongoose.disconnect(); });
  const base = `http://localhost:${server.address().port}/api`;
  const client = () => {
    let cookie = '';
    const call = async (path, method = 'GET', body) => {
      const res = await fetch(base + path, { method, headers: { Cookie: cookie, ...(method !== 'GET' && { 'Content-Type': 'application/json' }) }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return { status: res.status, data: await res.json() };
    };
    call.cookie = () => cookie;
    return call;
  };
  const alice = client(), bob = client(), guest = client();
  const password = 'test-password-1';
  assert.equal((await alice('/auth/signup', 'POST', { email: 'alice@example.test', password })).status, 201);
  assert.equal((await bob('/auth/signup', 'POST', { email: 'bob@example.test', password })).status, 201);

  const body = { name: 'Site', client: 'Test client', scope: ['5 pages'], exclusions: ['Online payments'], price: 20000, hourlyRate: 500 };
  const project = await alice('/projects', 'POST', body);
  assert.equal(project.status, 201);
  assert.equal((await alice('/projects', 'POST', body)).status, 402, 'free plan allows one project');
  assert.equal((await bob(`/projects/${project.data._id}`)).status, 404, 'other users cannot read it');

  const check = await alice(`/projects/${project.data._id}/checks`, 'POST', { message: 'payment bhi add kar do' });
  assert.equal(check.data.dropped, 1);
  assert.equal(check.data.checks.length, 1);
  check.data = check.data.checks[0];
  assert.deepEqual(check.data.cited, [{ id: 'E1', type: 'excluded', text: 'Online payments' }]);
  assert.deepEqual((await alice(`/projects/${project.data._id}`)).data.project.lines.map((l) => l.id), ['S1', 'E1', 'T1', 'T2']);
  const order = await alice(`/checks/${check.data._id}/change-order`, 'POST', { title: 'Payments', description: 'Add payments', hours: 4 });
  assert.equal(order.data.amount, 2000);
  // An order saved before paise pricing is priced again when sent.
  await ChangeOrder.collection.updateOne({ _id: new mongoose.Types.ObjectId(order.data._id) }, { $unset: { subtotalPaise: 1, gstPaise: 1, totalPaise: 1 } });
  const sent = await alice(`/change-orders/${order.data._id}/send`, 'POST');
  assert.equal(sent.data.totalPaise, 200000);
  // Approval link: single use, replaced on resend, tick box and unchanged text required.
  const tokenOf = (r) => r.data.url.split('/share/')[1];
  assert.equal(sent.data.tokenHash, undefined);
  const stale = tokenOf(sent);
  const token1 = tokenOf(await alice(`/change-orders/${order.data._id}/send`, 'POST'));
  assert.equal((await guest(`/share/${stale}`)).status, 404, 'the old link stops working');
  const view = (await guest(`/share/${token1}`)).data;
  assert.match(view.text, /I approve this extra work at ₹2,000/);
  assert.equal((await guest(`/share/${token1}`, 'POST', { decision: 'accepted', textHash: view.textHash })).status, 400);
  assert.equal((await guest(`/share/${token1}`, 'POST', { decision: 'accepted', approved: true, textHash: 'old' })).status, 409);
  assert.equal((await guest(`/share/${token1}`, 'POST', { decision: 'accepted', approved: true, textHash: view.textHash })).data.status, 'accepted');
  const again = await guest(`/share/${token1}`, 'POST', { decision: 'declined' });
  assert.equal(again.status, 409, 'one decision only');
  assert.match(again.data.error, /already been used/);
  assert.equal((await alice(`/change-orders/${order.data._id}/send`, 'POST')).status, 409, 'locked after acceptance');
  assert.equal((await alice(`/change-orders/${order.data._id}`, 'PUT', { title: 'x', description: 'y', hours: 1 })).status, 409);
  const saved = await ChangeOrder.findById(order.data._id);
  assert.equal(saved.acceptance.textHash, view.textHash);
  assert.match(saved.acceptance.atIst, /IST$/);
  assert.equal((await alice(`/projects/${project.data._id}`)).data.acceptedTotal, 2000);
  // A later rename does not change what the client sees as accepted.
  assert.equal((await alice(`/projects/${project.data._id}`, 'PUT', { ...body, name: 'Renamed site' })).status, 200);
  const after = (await guest(`/share/${token1}`)).data;
  assert.equal(after.textHash, view.textHash);
  assert.doesNotMatch(after.text, /Renamed site/);

  // Every route that takes an ID refuses another user's.
  const pidOfAlice = project.data._id;
  const today0 = new Date().toISOString().slice(0, 10);
  const foreign = [
    [`/projects/${pidOfAlice}`], [`/projects/${pidOfAlice}`, 'PUT', body], [`/projects/${pidOfAlice}/payment`], [`/projects/${pidOfAlice}/evidence`],
    [`/projects/${pidOfAlice}/checks`, 'POST', { message: 'hello' }], [`/projects/${pidOfAlice}/client-link`, 'POST'],
    [`/projects/${pidOfAlice}/delivery`, 'POST', { note: 'x', date: today0 }], [`/projects/${pidOfAlice}/payments`, 'POST', { amount: 1, date: today0 }],
    [`/checks/${check.data._id}/revision`, 'POST', { used: true }], [`/checks/${check.data._id}/change-order`, 'POST', { title: 'x', description: 'y', hours: 1 }],
    [`/change-orders/${order.data._id}`, 'PUT', { title: 'x', description: 'y', hours: 1 }], [`/change-orders/${order.data._id}/send`, 'POST'],
    [`/change-orders/${order.data._id}/actual-hours`, 'POST', { hours: 1 }],
  ];
  for (const [path, method, send] of foreign) assert.equal((await bob(path, method, send)).status, 404, `${method ?? 'GET'} ${path}`);

  // Same message and same facts: stored answer, not charged again.
  const usedBefore = (await alice('/me')).data.checksUsed;
  const repeat = await alice(`/projects/${pidOfAlice}/checks`, 'POST', { message: 'one more thing' });
  const repeated = await alice(`/projects/${pidOfAlice}/checks`, 'POST', { message: 'one more thing' });
  assert.equal(repeated.data.cached, true);
  assert.equal(repeated.data.checks[0]._id, repeat.data.checks[0]._id);
  assert.equal((await alice('/me')).data.checksUsed, usedBefore + 1);
  // A different model or filter setting does not reuse that answer.
  const other = createApp({ checker, splitter, aiVersion: 'another-model|filter:off' }).listen(0);
  t.after(() => { other.closeAllConnections(); other.close(); });
  const fresh = await fetch(`http://localhost:${other.address().port}/api/projects/${pidOfAlice}/checks`, {
    method: 'POST', headers: { Cookie: alice.cookie(), 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'one more thing' }),
  }).then((r) => r.json());
  assert.equal(fresh.cached, undefined);
  assert.notEqual(fresh.checks[0]._id, repeat.data.checks[0]._id);

  // Revisions: only the owner counts them, and never past the limit.
  const rev = await bob('/projects', 'POST', { ...body, revisionLimit: 1 });
  const first = (await bob(`/projects/${rev.data._id}/checks`, 'POST', { message: 'change the header' })).data.checks[0];
  const second = (await bob(`/projects/${rev.data._id}/checks`, 'POST', { message: 'change it again' })).data.checks[0];
  assert.equal((await alice(`/checks/${first._id}/revision`, 'POST', { used: true })).status, 404, 'other users cannot count it');
  assert.equal((await bob(`/checks/${first._id}/revision`, 'POST', { used: true })).status, 200);
  assert.equal((await bob(`/checks/${second._id}/revision`, 'POST', { used: true })).status, 409, 'limit reached');
  assert.equal((await bob(`/projects/${rev.data._id}`)).data.revisionsUsed, 1);
  const over = (await bob(`/projects/${rev.data._id}/checks`, 'POST', { message: 'change the footer' })).data.checks[0];
  assert.equal(over.verdict, 'out_of_scope');
  assert.ok(over.rules.includes('R4') && over.cited.some((l) => l.id === 'T3'), 'R4 uses the stored count');
  assert.equal((await bob(`/checks/${first._id}/revision`, 'POST', { used: false })).status, 200);
  assert.equal((await bob(`/projects/${rev.data._id}`)).data.revisionsUsed, 0);
  assert.equal((await alice(`/checks/${check.data._id}/revision`, 'POST', { used: true })).status, 409, 'no limit saved');

  assert.equal((await alice(`/change-orders/${order.data._id}/actual-hours`, 'POST', { hours: 5 })).data.actualHours, 5);
  assert.equal((await bob(`/change-orders/${order.data._id}/actual-hours`, 'POST', { hours: 5 })).status, 404);

  const pid = project.data._id;
  assert.equal((await Session.countDocuments()), 2);
  assert.match((await User.findOne({ email: 'alice@example.test' })).passwordHash, /^argon2id\$/);
  const linked = await alice(`/projects/${pid}/client-link`, 'POST');
  const token = linked.data.clientToken;
  assert.equal((await guest(`/client/${token}/confirm`, 'POST', { name: 'Test client' })).data.agreement.status, 'confirmed');
  assert.equal((await alice(`/projects/${pid}`, 'PUT', body)).status, 409, 'confirmed scope is locked');
  const today = new Date().toISOString().slice(0, 10);
  assert.equal((await alice(`/projects/${pid}/delivery`, 'POST', { note: 'Site live', date: today })).status, 200);
  assert.equal((await guest(`/client/${token}/delivery`, 'POST', { decision: 'accepted' })).status, 200);
  await alice(`/projects/${pid}/payments`, 'POST', { amount: 2000, date: today });
  assert.equal((await alice(`/projects/${pid}/payment`)).data.outstanding, 20000);
  assert.equal((await bob(`/projects/${pid}/evidence`)).status, 404, 'other users cannot read the proof file');
  const proof = await alice(`/projects/${pid}/evidence`);
  assert.equal(proof.data.intact, true);
  assert.ok(proof.data.events.length >= 8);
  await Event.updateOne({ project: pid, seq: 2 }, { payload: '{"edited":true}' });
  assert.equal((await alice(`/projects/${pid}/evidence`)).data.intact, false, 'an edited record is detected');
});
