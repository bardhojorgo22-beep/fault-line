// Talking to the scan function (streamed, one JSON object per line) and loading the saved examples.

export class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export async function loadExampleIndex() {
  const res = await fetch('/examples/index.json');
  if (!res.ok) throw new ApiError('network', 'Could not load the examples');
  return res.json();
}

export async function loadExample(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new ApiError('not_found', 'No such example');
  const res = await fetch(`/examples/${slug}.json`);
  if (!res.ok) throw new ApiError('not_found', 'No such example');
  return res.json();
}

/* Signing in. The token stays in an HttpOnly cookie: this code never sees it. */

export async function me() {
  try {
    const res = await fetch('/api/me');
    return res.ok ? await res.json() : { available: false };
  } catch { return { available: false }; }
}

export async function myRepos() {
  let res;
  try { res = await fetch('/api/repos'); } catch { throw new ApiError('network', 'Could not reach the site. Check your connection and try again.'); }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new ApiError(body?.code || 'server', body?.message || `The site answered ${res.status}.`);
  return body;
}

export async function signOut() {
  const res = await fetch('/api/auth/logout', { method: 'POST' });
  if (!res.ok) throw new ApiError('server', `The site answered ${res.status}.`);
}

/** Scan a repository. onProgress({ stage, message }) is called with the server's real steps. */
export async function scanRepo(repo, { names = false, signedIn = false, onProgress = () => {}, signal } = {}) {
  let res;
  try {
    // The name goes in the request body, signed in or not, so that a private repository's name stays out of URL logs.
    res = await fetch(signedIn ? '/api/private-scan' : '/api/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repo, names }), signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('network', 'Could not reach the scanner. Check your connection and try again.');
  }
  if (!res.ok || !res.body) {
    let body = null;
    try { body = await res.json(); } catch { /* not JSON */ }
    throw new ApiError(body?.code || 'server', body?.message || `The scanner answered ${res.status}. Try an example below.`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let result = null;
  const take = line => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return; } // half a line: the stream was cut, which is said below
    if (msg.type === 'progress') onProgress(msg);
    else if (msg.type === 'error') throw new ApiError(msg.code, msg.message);
    else if (msg.type === 'result') result = msg.result;
  };
  for (;;) {
    let chunk;
    try { chunk = await reader.read(); } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (result) break; // the answer is already here
      throw new ApiError('network', 'The connection to the scanner broke. Check your connection and try again.');
    }
    const { value, done } = chunk;
    if (done) break;
    buffer += value;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) { take(buffer.slice(0, nl)); buffer = buffer.slice(nl + 1); }
  }
  take(buffer);
  if (!result) throw new ApiError('server', 'The scan stopped before it finished (it may have run out of time). Try a smaller repository or an example.');
  return result;
}
