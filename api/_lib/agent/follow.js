// Follow-up questions on a finished brief. The questions are fixed: a visitor cannot type text that would reach the
// model or Sentry. What the follow-up needs to know about the first turn travels through the browser in a signed
// token, so the server keeps nothing and accepts nothing it did not write itself.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const FOLLOW_UPS = {
  breaks: 'If someone changes this code without them, what breaks first, and which files lean on it?',
  fixed: 'What has had to be put right in this code before, and what should nobody undo?',
  first_week: 'For whoever takes over: what should they read first, and why?',
};
const MAX_AGE_MS = 24 * 3600_000;

const mac = (secret, text) => createHmac('sha256', secret).update(`agent-follow\0${text}`).digest('base64url');

/** run: a finished brief. -> what a follow-up is allowed to start from. */
export function signFollow(secret, run, personId, now = Date.now()) {
  const claims = [...run.brief.at_risk, ...run.brief.how_it_works].slice(0, 12).map(c => String(c.claim).slice(0, 200));
  const body = Buffer.from(JSON.stringify({ r: run.repo, p: personId, h: run.head, c: run.conversationId, t: now + MAX_AGE_MS, s: claims })).toString('base64url');
  return `${body}.${mac(secret, body)}`;
}

/** -> { repo, personId, head, conversationId, claims }, or null for anything not signed here or too old. */
export function openFollow(secret, token, now = Date.now()) {
  const [body, sig, more] = String(token ?? '').split('.');
  const good = body && sig && more === undefined ? mac(secret, body) : null;
  if (!good || good.length !== sig.length || !timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  const x = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  return x.t > now ? { repo: x.r, personId: x.p, head: x.h, conversationId: x.c, claims: x.s } : null;
}
