// GET /api/scan?repo=owner/name[&names=1] - scan one public GitHub repository and stream what is happening as JSON
// lines: {type:'progress'} ..., then {type:'result'} or {type:'error'}. No token, no git binary, no shell. Nothing is
// stored, and nothing about contributors is logged.
import { analyzeRepo } from '../scan/analyze.js';
import { parseRepo, ScanError } from '../scan/gitclient.js';

const DEADLINE_MS = 52000; // inside the function's 60 s limit, so the visitor gets a real message
const MAX_BYTES = 60e6; // history download
const MAX_CONCURRENT = 2; // per server instance; a large history takes several hundred MB of memory
let running = 0;

function refuse(res, status, code, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ code, message }));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.');
  const url = new URL(req.url, 'http://localhost');
  const ref = parseRepo(url.searchParams.get('repo'));
  if (!ref) return refuse(res, 400, 'bad_input', 'Enter a public GitHub repository as owner/name, or paste its github.com address.');
  if (running >= MAX_CONCURRENT) return refuse(res, 429, 'busy', 'The scanner is busy with other repositories. Try again in a minute, or open an example.');

  running++;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(new ScanError('timeout', 'This repository takes too long for the live scan. Try a smaller one, or an example.')), DEADLINE_MS);
  res.on('close', () => abort.abort());

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const send = message => res.write(`${JSON.stringify(message)}\n`);
  try {
    const result = await analyzeRepo(ref, {
      names: url.searchParams.get('names') === '1', signal: abort.signal, maxBytes: MAX_BYTES,
      onProgress: progress => send({ type: 'progress', ...progress }),
    });
    send({ type: 'result', result });
  } catch (e) {
    const known = e instanceof ScanError;
    // Only the error's kind and place are logged: a message could quote repository content.
    if (!known) console.error('scan failed:', e?.name, e?.stack?.split('\n')[1]?.trim());
    send({ type: 'error', code: known ? e.code : 'server', message: known ? e.message : 'The scan failed on our side. Try another repository, or an example.' });
  } finally {
    clearTimeout(timer);
    running--;
    res.end();
  }
}
