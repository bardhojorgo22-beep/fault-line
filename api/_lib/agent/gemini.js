// The Gemini Interactions API over plain HTTP, stateless (store: false), with the errors a free tier really gives.
const URL_INTERACTIONS = 'https://generativelanguage.googleapis.com/v1beta/interactions';

// Free-tier requests per minute, as AI Studio showed them for this project on 23 December 2026.
export const RPM = { 'gemini-3.5-flash-lite': 15, 'gemini-3.1-flash-lite': 10, 'gemini-3.6-flash': 5, 'gemini-3.8-flash': 5 };
export const DEFAULT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash'];

export class ModelError extends Error {
  /** code: rate_limit | daily_quota | overloaded | timeout | network | bad_request | auth | no_model */
  constructor(code, message, { status = 0, retryAfter = null } = {}) { super(message); this.name = 'ModelError'; this.code = code; this.status = status; this.retryAfter = retryAfter; }
}

/** Both error shapes: { error: { code: 'quota_exceeded', message } } and Google's older one with details. */
export function classify(status, json, headers) {
  const error = json?.error || {};
  const details = Array.isArray(error.details) ? error.details : [];
  const quotaIds = details.flatMap(d => (d.violations || []).map(v => v.quotaId || '')).join(' ');
  const delay = details.map(d => parseFloat(d.retryDelay)).find(n => n >= 0)
    ?? (Number(headers?.get?.('retry-after')) || parseFloat(/retry in ([\d.]+)\s*s/i.exec(error.message || '')?.[1]) || null);
  const message = String(error.message || `the model API answered ${status}`).slice(0, 300);
  let code = 'bad_request';
  if (status === 429) code = error.code === 'quota_exceeded' || /PerDay/i.test(quotaIds) || /per day|daily/i.test(message) ? 'daily_quota' : 'rate_limit';
  else if (status >= 500) code = 'overloaded';
  else if (status === 401 || status === 403) code = 'auth';
  else if (status === 404) code = 'no_model';
  return new ModelError(code, message, { status, retryAfter: delay });
}

export async function interact(body, { key, fetchImpl = fetch, signal, timeoutMs = 30000 }) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetchImpl(URL_INTERACTIONS, {
      method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal,
    });
    const json = await res.json().catch(() => null);
    if (res.ok && Array.isArray(json?.steps)) return json;
    throw classify(res.ok ? 502 : res.status, json, res.headers);
  } catch (e) {
    if (e instanceof ModelError) throw e;
    if (signal?.aborted) throw signal.reason ?? e;
    if (ctl.signal.aborted) throw new ModelError('timeout', `no answer within ${Math.round(timeoutMs / 1000)} s`);
    throw new ModelError('network', `could not reach the model API (${e?.cause?.code || e?.name || 'network error'})`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Token counts in the names Sentry expects: input includes cached, output includes reasoning. */
export function usageOf(interaction) {
  const u = interaction?.usage || {};
  const input = u.total_input_tokens || 0;
  const thought = u.total_thought_tokens || 0;
  const output = (u.total_output_tokens || 0) + thought;
  return { input, cached: u.total_cached_tokens || 0, output, thought, total: u.total_tokens || input + output };
}
