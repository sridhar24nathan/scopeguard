// Payment dates under the MSMED Act, 2006: sections 2(b), 15 and 16. An estimate, not legal advice.
const DAY = 864e5;
export const addDays = (date, n) => new Date(new Date(date).getTime() + n * DAY);
const dayStart = (d) => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };
export const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / DAY);

// The Act's protection needs a micro or small enterprise already registered when the work was agreed.
export function covered(supplier, project) {
  if (!supplier?.udyamNumber || !supplier?.udyamDate) return false;
  return dayStart(supplier.udyamDate) <= dayStart(project.createdAt);
}

export function paymentStatus({ project, orders, supplier, now = new Date() }) {
  const paise = (list) => list.reduce((s, x) => s + Math.round(x.amount * 100), 0);
  const totalPaise = Math.round(project.price * 100) + paise(orders.filter((o) => o.status === 'accepted'));
  const paidPaise = paise(project.payments ?? []);
  const total = totalPaise / 100;
  const paid = paidPaise / 100;
  const outstanding = Math.max(totalPaise - paidPaise, 0) / 100;
  const isCovered = covered(supplier, project);
  const base = { total, paid, outstanding, covered: isCovered, dueDate: null, daysOverdue: 0, basis: '' };

  const delivery = project.delivery;
  if (!delivery?.deliveredAt) return { ...base, state: 'not_delivered' };
  // Section 2(b): only a written objection made within 15 days of delivery postpones acceptance.
  if (delivery.status === 'objected' && daysBetween(delivery.deliveredAt, delivery.decidedAt) <= 15) return { ...base, state: 'objected' };

  // With no written objection in time, acceptance is the day of delivery.
  // After a timely objection, the provider records a new delivery on the day it is resolved.
  const acceptance = delivery.deliveredAt;
  const written = project.agreement?.status === 'confirmed' && project.creditDays > 0;
  const days = written ? Math.min(project.creditDays, 45) : 15;
  const dueDate = addDays(acceptance, days);
  const basis = written
    ? `Agreed in writing: ${days} days from acceptance${project.creditDays > 45 ? ' (the Act caps this at 45)' : ''}`
    : 'No confirmed written payment term: 15 days from acceptance';
  const daysOverdue = Math.max(daysBetween(dueDate, now), 0);
  const state = outstanding === 0 ? 'paid' : daysOverdue > 0 ? 'overdue' : 'due';
  return { ...base, state, dueDate, basis, daysOverdue: state === 'overdue' ? daysOverdue : 0 };
}

// Section 16: compound interest, monthly rests, three times the RBI bank rate (the user supplies the rate).
export function interest(principal, bankRatePercent, daysOverdue) {
  const monthly = (3 * bankRatePercent) / 100 / 12;
  const months = Math.floor(daysOverdue / 30);
  const rest = daysOverdue - months * 30;
  const amount = principal * (1 + monthly) ** months * (1 + (monthly * rest) / 30);
  return Math.round(amount - principal);
}
