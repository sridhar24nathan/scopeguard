import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentStatus, interest, addDays } from '../src/money.js';

const d = (s) => new Date(s);
const project = (extra = {}) => ({ price: 10000, createdAt: d('2026-01-01'), payments: [], agreement: { status: 'confirmed' }, creditDays: 60, delivery: { status: 'delivered', deliveredAt: d('2026-02-01') }, ...extra });
const run = (p, supplier, now = d('2026-02-10')) => paymentStatus({ project: p, orders: [], supplier, now });
const day = (x) => x.toISOString().slice(0, 10);

test('a written term is capped at 45 days', () => assert.equal(day(run(project()).dueDate), day(addDays(d('2026-02-01'), 45))));
test('without a confirmed written term it is 15 days', () => assert.equal(day(run(project({ agreement: { status: 'sent' } })).dueDate), '2026-02-16'));
test('a timely objection stops the clock, a late one does not', () => {
  const objected = (on) => project({ delivery: { status: 'objected', deliveredAt: d('2026-02-01'), decidedAt: d(on) } });
  assert.equal(run(objected('2026-02-05')).state, 'objected');
  assert.notEqual(run(objected('2026-03-01')).state, 'objected');
});
test('statutory cover needs registration before the work was agreed', () => {
  const number = 'UDYAM-TN-00-0000000';
  assert.equal(run(project(), { udyamNumber: number, udyamDate: d('2025-12-01') }).covered, true);
  assert.equal(run(project(), { udyamNumber: number, udyamDate: d('2026-01-15') }).covered, false);
});
test('payments reduce what is owed', () => assert.equal(run(project({ payments: [{ amount: 10000 }] })).state, 'paid'));
test('interest compounds monthly at three times the bank rate', () => assert.equal(interest(10000, 5, 60), 252));
