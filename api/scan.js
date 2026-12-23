// POST /api/scan { repo, names } - scan one public GitHub repository and stream what is happening as JSON lines. The page
// posts, so that the name is not in the request address, where hosts log it: a signed-out visitor who opens a private
// repository's link would otherwise leave its name there. GET ?repo=owner/name[&names=1] still works for scripts.
// No sign-in, no token (cookies are not read), no git binary, no shell. Nothing is stored.
import { parseRepo } from '../scan/repo-url.js';
import { refuse, readJson } from './_lib/http.js';
import { streamScan } from './_lib/stream.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return refuse(res, 405, 'method', 'Use POST.');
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
  return streamScan(res, ref, { names: asked.names });
}
