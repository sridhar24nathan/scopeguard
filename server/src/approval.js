// A5: single-use approval links. Only the SHA-256 of a token is stored.
import crypto from 'node:crypto';

export const LINK_DAYS = 7;
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function newLink(baseUrl, now = new Date()) {
  const token = crypto.randomBytes(32).toString('base64url');
  return {
    url: `${baseUrl.replace(/\/+$/, '')}/share/${token}`,
    stored: { tokenHash: sha256(token), tokenExpires: new Date(now.getTime() + LINK_DAYS * 864e5), tokenUsed: false },
  };
}

export const inr = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const ist = (date) => date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'medium' }) + ' IST';

// Exactly what the client is shown, as text, so it can be stored and hashed.
export function approvalText({ client, project, title, description, quote, cited, hours, rate, subtotalPaise, gstPaise, totalPaise }) {
  return [
    `Change order for ${client}: ${project}`,
    title,
    description,
    quote && `Your request: "${quote}"`,
    ...cited.map((l) => `Agreed line ${l.id} (${l.type}): ${l.text}`),
    `${hours} hours × ${inr(rate * 100)} = ${inr(subtotalPaise)}`,
    gstPaise > 0 && `GST 18%: ${inr(gstPaise)}`,
    `Total: ${inr(totalPaise)}`,
    `I approve this extra work at ${inr(totalPaise)}`,
  ].filter(Boolean).join('\n');
}
