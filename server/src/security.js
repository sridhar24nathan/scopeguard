// Security helpers (security items 1–4 and 8).
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';

// Datamarking: client text reaches the model with ^ for spaces, so it reads as data.
export const mark = (s) => String(s).replace(/ /g, '^');
export const unmark = (s) => String(s).replace(/\^/g, ' ');

// Prices, links and email addresses come from code, never from the model.
export const scrub = (s) =>
  String(s)
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link removed]')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@,;.]+/g, '[email removed]')
    .replace(/(?:₹|\bRs\.?|\bINR)\s?\d[\d,]*(?:\.\d+)?/gi, '[amount removed]');

const argon2 = promisify(crypto.argon2);
const ARGON = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 }; // memory in KiB = 19 MiB

export async function hashPassword(password) {
  const nonce = crypto.randomBytes(16);
  const key = await argon2('argon2id', { message: password, nonce, ...ARGON });
  return `argon2id$${ARGON.memory}$${ARGON.passes}$${ARGON.parallelism}$${nonce.toString('base64')}$${key.toString('base64')}`;
}

export async function checkPassword(password, stored) {
  // Accounts made before Argon2id have bcrypt hashes; they are upgraded at the next login.
  if (!stored.startsWith('argon2id$')) return bcrypt.compare(password, stored);
  const [, memory, passes, parallelism, nonce, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await argon2('argon2id', { message: password, nonce: Buffer.from(nonce, 'base64'), memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism), tagLength: expected.length });
  return crypto.timingSafeEqual(actual, expected);
}
