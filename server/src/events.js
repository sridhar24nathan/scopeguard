// An append-only record per project. Each entry carries the hash of the one before it,
// so a later edit to any entry can be detected. This is not a legal certificate.
import crypto from 'node:crypto';
import { Event } from './models.js';

const digest = (prevHash, e) =>
  crypto.createHash('sha256').update([prevHash, e.seq, e.type, e.at.toISOString(), e.payload].join('|')).digest('hex');

export async function record(project, type, data = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const last = await Event.findOne({ project: project._id }).sort({ seq: -1 });
    const entry = { project: project._id, owner: project.owner, seq: (last?.seq ?? 0) + 1, type, at: new Date(), payload: JSON.stringify(data), prevHash: last?.hash ?? '' };
    entry.hash = digest(entry.prevHash, entry);
    try {
      return await Event.create(entry);
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
  throw new Error('Could not record the event');
}

export function verify(events) {
  let prev = '';
  return events.every((e, i) => {
    const ok = e.seq === i + 1 && e.prevHash === prev && e.hash === digest(prev, e);
    prev = e.hash;
    return ok;
  });
}
