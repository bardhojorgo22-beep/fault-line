// GET /api/scan?repo=owner/name[&names=1] - scan one public GitHub repository and stream what is happening as JSON
// lines. No sign-in, no token (cookies are not read), no git binary, no shell. Nothing is stored.
import { parseRepo } from '../scan/repo-url.js';
import { refuse } from './_lib/http.js';
import { streamScan } from './_lib/stream.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.');
  const url = new URL(req.url, 'http://localhost');
  const ref = parseRepo(url.searchParams.get('repo'));
  if (!ref) return refuse(res, 400, 'bad_input', 'Enter a public GitHub repository as owner/name, or paste its github.com address.');
  return streamScan(res, ref, { names: url.searchParams.get('names') === '1' });
}
