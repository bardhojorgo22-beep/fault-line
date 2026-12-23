// POST /api/scan { repo, names } - scan one public GitHub repository and stream what is happening as JSON lines. The page
// posts, so that the name is not in the request address, where hosts log it: a signed-out visitor who opens a private
// repository's link would otherwise leave its name there. GET ?repo=owner/name[&names=1] still works for scripts.
// No sign-in, no token (cookies are not read), no git binary, no shell. Nothing is stored.
// Anyone can call it and a scan can run for most of a minute, so each visitor gets so many an hour.
import { randomBytes } from 'node:crypto';
import { parseRepo } from '../scan/repo-url.js';
import { refuse, readJson } from './_lib/http.js';
import { streamScan } from './_lib/stream.js';
import { visitor } from './_lib/agent/guard.js';

export const SCANS_PER_HOUR = 60; // far more than a person trying repositories gets through
const HOUR = 3600_000;
const secret = randomBytes(32).toString('hex'); // addresses are kept only as hashes under this, and only in memory
const visits = new Map(); // visitor -> when their scans started; one server instance's memory, so a brake, not a wall

/** -> null if this visitor may scan now (and the scan is counted), or { status, code, message }. */
export function admitScan(who, now = Date.now()) {
  const recent = (visits.get(who) || []).filter(t => now - t < HOUR);
  if (recent.length >= SCANS_PER_HOUR) {
    const minutes = Math.max(1, Math.ceil((recent[0] + HOUR - now) / 60000));
    return { status: 429, code: 'rate_limited', message: `You have scanned ${SCANS_PER_HOUR} repositories in the last hour, which is the most this free site allows one visitor. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}. The examples open without a scan.` };
  }
  visits.set(who, [...recent, now]);
  if (visits.size > 5000) for (const [key, times] of visits) if (now - times.at(-1) >= HOUR) visits.delete(key);
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return refuse(res, 405, 'method', 'Use POST.');
  // Another site's picture or script must not make its visitors' browsers scan. A link someone clicks still opens.
  if (req.headers?.['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-dest'] !== 'document') return refuse(res, 403, 'origin', 'Scan from the Fault Line page.');
  let asked;
  if (req.method === 'POST') {
    try { const body = await readJson(req); asked = { repo: body?.repo, names: body?.names === true }; }
    catch { return refuse(res, 400, 'bad_input', 'Send the repository as JSON.'); }
  } else {
    const url = new URL(req.url, 'http://localhost');
    asked = { repo: url.searchParams.get('repo'), names: url.searchParams.get('names') === '1' };
  }
  const ref = parseRepo(asked.repo);
  if (!ref) return refuse(res, 400, 'bad_input', 'Enter a public GitHub repository as owner/name, or paste its github.com address.');
  return streamScan(res, ref, { names: asked.names, admit: () => admitScan(visitor(req, secret)) });
}
