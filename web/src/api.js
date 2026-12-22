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

/** Scan a public repository. onProgress({ stage, message }) is called with the server's real steps. */
export async function scanRepo(repo, { names = false, onProgress = () => {}, signal } = {}) {
  let res;
  try {
    res = await fetch(`/api/scan?repo=${encodeURIComponent(repo)}${names ? '&names=1' : ''}`, { signal });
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
    const msg = JSON.parse(line);
    if (msg.type === 'progress') onProgress(msg);
    else if (msg.type === 'error') throw new ApiError(msg.code, msg.message);
    else if (msg.type === 'result') result = msg.result;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) { take(buffer.slice(0, nl)); buffer = buffer.slice(nl + 1); }
  }
  take(buffer);
  if (!result) throw new ApiError('server', 'The scan stopped before it finished (it may have run out of time). Try a smaller repository or an example.');
  return result;
}
