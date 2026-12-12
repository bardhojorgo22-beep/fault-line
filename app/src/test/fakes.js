// Test doubles for the Forge runtime: an in-memory KVS and a scripted Jira/Confluence/Teamwork Graph.
// Used with `node --test --experimental-test-module-mocks` (see package.json). Each test file runs in its own process.
import { mock } from 'node:test';

/** The real `route` encodes interpolated values; this does the same and returns a plain string. */
export const route = (strings, ...values) => strings.raw.reduce((a, s, i) => a + s + (i < values.length ? encodeURIComponent(String(values[i])) : ''), '');

export function response(status, json) {
  const text = json === undefined ? '' : typeof json === 'string' ? json : JSON.stringify(json);
  return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, text: async () => text, json: async () => JSON.parse(text) };
}

/**
 * A scripted backend. `on(method, pattern, handler)`: handler(ctx) returns [status, json] or a response; ctx has
 * { method, path, body, as, product, url }. Every call is recorded in `calls`. Unmatched calls fail the test loudly.
 */
export function backend() {
  const handlers = [];
  const calls = [];
  const on = (method, pattern, handler) => { handlers.push({ method, pattern, handler }); };
  const dispatch = async (product, as, path, opts = {}) => {
    const method = opts.method || 'GET';
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    const ctx = { product, as, method, path, body, url: new URL(path, 'https://site.invalid') };
    calls.push(ctx);
    const h = handlers.find(x => (x.method === method || x.method === '*') && (typeof x.pattern === 'string' ? ctx.url.pathname === x.pattern : x.pattern.test(path)));
    if (!h) throw new Error(`unscripted ${product} call: ${method} ${path}`);
    const r = await h.handler(ctx);
    return Array.isArray(r) ? response(r[0], r[1]) : r;
  };
  const client = as => ({
    requestJira: (p, o) => dispatch('jira', as, p, o),
    requestConfluence: (p, o) => dispatch('confluence', as, p, o),
    requestTeamworkGraph: async query => dispatch('graph', as, '/graphql', { method: 'POST', body: JSON.stringify({ query }) }),
  });
  return { on, calls, api: { asApp: () => client('app'), asUser: () => client('user') } };
}

export function memoryKvs(initial = {}) {
  const m = new Map(Object.entries(structuredClone(initial)));
  return {
    store: m,
    kvs: {
      get: async k => (m.has(k) ? structuredClone(m.get(k)) : undefined),
      set: async (k, v) => { m.set(k, structuredClone(v)); },
      delete: async k => { m.delete(k); },
    },
  };
}

/** Install the fakes for @forge/api and @forge/kvs. Call before importing the module under test. */
export function installForge(be, store) {
  mock.module('@forge/api', { defaultExport: be.api, namedExports: { route } });
  mock.module('@forge/kvs', { namedExports: { kvs: store.kvs } });
}
