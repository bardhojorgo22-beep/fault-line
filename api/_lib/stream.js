// Run one scan and stream it as JSON lines: {type:'progress'} ..., then {type:'result'} or {type:'error'}.
// Shared by the public and the signed-in endpoints. Nothing is stored, and nothing about contributors is logged.
import { analyzeRepo } from '../../scan/analyze.js';
import { ScanError } from '../../scan/gitclient.js';
import { refuse } from './http.js';

const DEADLINE_MS = 52000; // inside the function's 60 s limit, so the visitor gets a real message
const MAX_BYTES = 60e6; // history download
const MAX_CONCURRENT = 2; // per server instance; a large history takes several hundred MB of memory
let running = 0;

/**
 * chooseToken(signal): for a signed-in scan, resolves to the token the repository needs, or null if it needs none.
 * admit(): asked once the scan can start, so that "busy" costs nothing; null, or the refusal to send.
 */
export async function streamScan(res, ref, { names = false, chooseToken = null, admit = null } = {}) {
  if (running >= MAX_CONCURRENT) return refuse(res, 429, 'busy', 'The scanner is busy with other repositories. Try again in a minute, or open an example.');
  const no = admit?.();
  if (no) return refuse(res, no.status, no.code, no.message);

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
    const auth = chooseToken ? await chooseToken(abort.signal) : null;
    const result = await analyzeRepo(ref, {
      names, auth, signal: abort.signal, maxBytes: MAX_BYTES,
      onProgress: progress => send({ type: 'progress', ...progress }),
    });
    if (auth) result.private = true;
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
