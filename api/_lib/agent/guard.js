// Keeping a public, unauthenticated endpoint from being drained: a signed one-use ticket with a small proof of work,
// per-visitor and daily caps, one run at a time, and no live runs where Gemini's free tier may not be offered.
// The counters live in one server instance's memory, so they are a brake, not a wall; the hard ceiling is the free
// quota itself, and no billing is attached to the key.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { sameText } from '../session.js'; // compares bytes: a signature with an accent in it is refused, not thrown on

export const DIFFICULTY = 14; // leading zero bits: about 16,000 hashes, under a second or two in a browser
export const PER_VISITOR_PER_HOUR = 4;
export const PER_DAY = 60;
export const PER_VISITOR_PER_DAY = 10; // one visitor cannot use up everyone's day
const TICKET_MS = 10 * 60_000;

// Gemini API Additional Terms: only paid services may be offered to users in the EEA, Switzerland or the UK.
const BLOCKED = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'CH', 'GB']);
export const regionBlocked = (req, env = process.env) => env.AGENT_ALL_REGIONS !== '1' && BLOCKED.has(String(req.headers['x-vercel-ip-country'] || '').toUpperCase());

/** The visitor, as a keyed hash: addresses are never kept or logged. */
export const visitor = (req, secret) => createHmac('sha256', secret).update(String(req.headers?.['x-real-ip'] || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()).digest('base64url').slice(0, 16);

const sign = (secret, text) => createHmac('sha256', secret).update(`agent-ticket\0${text}`).digest('base64url');

export function makeTicket(secret, who, now = Date.now()) {
  const body = `${now + TICKET_MS}.${randomBytes(9).toString('base64url')}`;
  return `${body}.${sign(secret, `${body}.${who}`)}`;
}

export function zeroBits(buf) {
  let n = 0;
  for (const byte of buf) { if (byte === 0) { n += 8; continue; } return n + Math.clz32(byte) - 24; }
  return n;
}
export const solves = (ticket, solution, difficulty = DIFFICULTY) => /^\d{1,10}$/.test(solution) && zeroBits(createHash('sha256').update(`${ticket}:${solution}`).digest()) >= difficulty;

export function makeGuard({ perHour = PER_VISITOR_PER_HOUR, perDay = PER_DAY, perVisitorDay = PER_VISITOR_PER_DAY, difficulty = DIFFICULTY } = {}) {
  const used = new Map(); // ticket -> expiry
  const visits = new Map(); // visitor -> start times
  const daily = new Map(); // visitor -> runs started today
  let day = ''; let today = 0; let running = false;
  return {
    difficulty,
    /** -> null if the run may start (and is counted), or { status, code, message }. Call done() when it ends. */
    admit({ secret, who, ticket, solution, now = Date.now() }) {
      // Exactly three parts: with anything more ignored, one ticket could be spelled, and so used, any number of times.
      const [exp, nonce, mac, more] = String(ticket || '').split('.');
      if (!mac || more !== undefined || !sameText(mac, sign(secret, `${exp}.${nonce}.${who}`)) || !(Number(exp) > now)) return { status: 403, code: 'ticket', message: 'That request has expired. Reload the page and try again.' };
      for (const [t, until] of used) if (until < now) used.delete(t);
      if (used.has(ticket)) return { status: 403, code: 'ticket', message: 'That request was already used. Try again.' };
      if (!solves(ticket, String(solution), difficulty)) return { status: 403, code: 'proof', message: 'The browser check did not pass. Reload the page and try again.' };
      if (running) return { status: 429, code: 'busy', message: 'The agent is working on another request. Try again in a minute, or open a real example.' };
      const today_ = new Date(now).toISOString().slice(0, 10);
      if (today_ !== day) { day = today_; today = 0; daily.clear(); }
      if (today >= perDay) return { status: 429, code: 'daily', message: 'Today’s live runs are used up. The real examples still work.' };
      const recent = (visits.get(who) || []).filter(t => now - t < 3600_000);
      if (recent.length >= perHour) return { status: 429, code: 'visitor', message: `You can start ${perHour} live runs an hour. The real examples have no limit.` };
      if ((daily.get(who) || 0) >= perVisitorDay) return { status: 429, code: 'visitor', message: `You can start ${perVisitorDay} live runs a day. The real examples have no limit.` };
      used.set(ticket, Number(exp));
      daily.set(who, (daily.get(who) || 0) + 1);
      visits.set(who, [...recent, now]);
      today++; running = true;
      return null;
    },
    done({ refund = false } = {}) { running = false; if (refund && today > 0) today--; },
  };
}
