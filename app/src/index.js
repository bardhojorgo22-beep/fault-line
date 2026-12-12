// Fault Line backend entry point.
//  - Custom UI resolver (the Jira full page)
//  - Rovo/MCP actions (one action set; see actions.js)
//  - Teamwork Graph connector lifecycle
//  - spikeTrigger: SPIKE-ONLY web trigger (spike.js), removed before the judges' build
import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';
import * as A from './actions.js';
import { seedOptions, seedStart, seedStep, seedRemoveStart, SeedError } from './demoseed.js';
import { loadGraph, getSettings, saveSettings, scanSite, scanInfo, normaliseDataset } from './service.js';
import { publishFindings, deleteFindings } from './graphwrite.js';
import { capabilities } from './capabilities.js';
import { simulate, rankPeople, resilience, indexGraph, resolveConfig, computeCriticality, personExposure, toJSON, DEFAULT_CONFIG } from './engine/index.js';

export { spikeTrigger } from './spike.js';

// ---------- actions (Rovo agent + MCP tools) ----------
// Records only the SHAPE of an invocation (key names, never values) so we can tell how MCP calls differ from Rovo calls.
function keysOf(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 2) return typeof o;
  return Object.fromEntries(Object.keys(o).sort().map(k => [k, keysOf(o[k], depth + 1)]));
}
const wrap = (name, fn) => async (payload, context) => {
  try {
    const moduleKey = typeof payload?.context?.moduleKey === 'string' ? payload.context.moduleKey : null; // a module key, not personal data
    const at = new Date().toISOString();
    await kvs.set('seen:last-invocation', { action: name, at, moduleKey, payloadKeys: keysOf(payload), contextKeys: keysOf(context) });
    // Observed 2026-12-12 (DEVLOG): Rovo calls carry payload.context.agentId; calls from an external MCP client do not.
    // An inference from observed traffic, not a documented contract, so the UI labels it "inferred".
    if (payload?.context && !payload.context.agentId) await kvs.set('seen:mcp', { at, action: name });
  } catch { /* never let telemetry break an action */ }
  return fn(payload, context);
};
export const simulateOutage = wrap('simulate-outage', A.simulateOutageAction);
export const whoCanCover = wrap('who-can-cover', A.whoCanCoverAction);
export const explainImpact = wrap('explain-impact', A.explainImpactAction);
export const findFragileSpots = wrap('find-fragile-spots', A.findFragileSpotsAction);
export const publishFindingsAction = wrap('publish-findings', A.publishFindingsAction);

// ---------- Teamwork Graph connector lifecycle ----------
export async function onConnectionChange(request) {
  const { action, connectionId, name } = request || {};
  await kvs.set('connector:last-event', { action, hasConnectionId: Boolean(connectionId), name, at: new Date().toISOString() });
  if (action === 'DELETED') await kvs.delete('connector:connectionId');
  else if (connectionId) await kvs.set('connector:connectionId', connectionId);
  return { success: true };
}

// ---------- Custom UI resolver ----------
const rv = new Resolver();
// NEEDS_AUTHENTICATION_ERR is rethrown so the platform shows its own "Allow access" prompt to the user.
const seedCall = fn => async req => { try { return { ok: true, ...(await fn(req)) }; } catch (e) { if (e?.name === 'NEEDS_AUTHENTICATION_ERR') throw e; return { ok: false, error: e instanceof SeedError ? e.message : `Unexpected error: ${String(e.message || e).slice(0, 200)}` }; } };
// Demo data: options (read-only), start (needs confirm:true + the counts shown), step, remove (needs confirm:true).
rv.define('seedOptions', seedCall(() => seedOptions()));
rv.define('seedStart', seedCall(({ payload, context }) => seedStart(payload || {}, context?.accountId).then(job => ({ job }))));
rv.define('seedStep', seedCall(() => seedStep().then(job => ({ job }))));
rv.define('seedRemove', seedCall(({ payload }) => seedRemoveStart(payload || {}).then(job => ({ job }))));
// The signed-in user of the Jira page (provided by the platform, not by the browser payload).
const callerOfResolver = context => ({ accountId: context?.accountId || null });

rv.define('bootstrap', async ({ context }) => {
  const settings = await getSettings();
  if (context?.siteUrl && settings.siteUrl !== context.siteUrl) await saveSettings({ siteUrl: context.siteUrl });
  return { settings: await getSettings(), scan: await scanInfo(), capabilities: await capabilities(), defaults: DEFAULT_CONFIG };
});

rv.define('setDataset', async ({ payload }) => saveSettings({ dataset: normaliseDataset(payload?.dataset) || 'demo' }));

rv.define('scan', async ({ context }) => {
  // Returns only metadata safe for anyone (no counts: they would reveal how much exists that this user cannot see).
  try { await scanSite({ siteUrl: context?.siteUrl }); return { ok: true, info: await scanInfo() }; } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 300) }; }
});

// The whole graph plus per-item metrics, for the map view.
rv.define('graph', async ({ payload, context }) => {
  try {
    const { graph, dataset, scannedAt, notes } = await loadGraph(payload?.dataset, callerOfResolver(context));
    const cfg = resolveConfig(payload?.config || {});
    const idx = indexGraph(graph, cfg);
    const crit = computeCriticality(idx);
    const res = resilience(idx, crit);
    const items = {};
    for (const [id, c] of crit) {
      const cs = idx.contributorsOf(id);
      const total = cs.reduce((s, x) => s + x.score, 0);
      items[id] = { criticality: Math.round(c.score * 10) / 10, contributors: cs.length, concentration: total ? Math.round((cs[0].score / total) * 100) / 100 : 0, top: cs[0]?.personId ?? null };
    }
    return { ok: true, dataset, scannedAt: scannedAt || null, notes, graph, metrics: { resilience: res, items, people: personExposure(idx, crit) } };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});

rv.define('simulate', async ({ payload, context }) => {
  try {
    const { graph } = await loadGraph(payload?.dataset, callerOfResolver(context));
    return { ok: true, result: toJSON(simulate(graph, { remove: payload.remove, config: payload.config || {} })) };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});

rv.define('rank', async ({ payload, context }) => {
  try {
    const { graph } = await loadGraph(payload?.dataset, callerOfResolver(context));
    return { ok: true, ranked: rankPeople(graph, { config: payload?.config || {} }) };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});

rv.define('publish', async ({ payload, context }) => {
  try {
    const { graph, acl } = await loadGraph('site', callerOfResolver(context));
    return { ok: true, ...(await publishFindings(graph, simulate(graph, { remove: payload.remove }), acl)) };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
rv.define('deleteFindings', async () => deleteFindings());
rv.define('capabilities', async () => capabilities());

// SPIKE (stage 5, time-boxed): which Teamwork Graph query fields exist for teams/users? Runs as the user.
rv.define('twgIntrospect', async () => {
  try {
    const api = (await import('@forge/api')).default;
    const res = await api.asUser().requestTeamworkGraph('query faultline_schema { __schema { queryType { fields { name args { name } } } } }');
    const body = JSON.parse(await res.text());
    const fields = body?.data?.__schema?.queryType?.fields || [];
    // Describe the return type of atlassianUserInTeams down to the node, 3 levels deep.
    const q = async (query) => JSON.parse(await (await api.asUser().requestTeamworkGraph(query)).text());
    const typeName = t => t?.name || t?.ofType?.name || t?.ofType?.ofType?.name;
    const describe = async (name) => {
      const r = await q(`query faultline_type { __type(name: "${name}") { name fields { name type { name kind ofType { name kind ofType { name } } } } } }`);
      return (r?.data?.__type?.fields || []).map(f => ({ name: f.name, type: typeName(f.type) }));
    };
    const tf = await q('query faultline_qtype { __schema { queryType { fields { name type { name kind ofType { name } } } } } }');
    const ret = typeName((tf?.data?.__schema?.queryType?.fields || []).find(f => f.name === 'atlassianUserInTeams')?.type);
    const shape = { [ret]: await describe(ret) };
    for (const f of shape[ret] || []) if (/edge|node/i.test(f.name) && f.type) {
      shape[f.type] = await describe(f.type);
      for (const g of shape[f.type]) if (/node/i.test(g.name) && g.type && !shape[g.type]) shape[g.type] = await describe(g.type);
    }
    return { status: res.status, total: fields.length, teamish: fields.filter(f => /team|user|member|people/i.test(f.name)).map(f => `${f.name}(${(f.args || []).map(a => a.name).join(',')})`).slice(0, 60), errors: body?.errors?.map(e => e.message).slice(0, 3), userInTeamsReturns: ret, shape };
  } catch (e) { return { error: String(e).slice(0, 300) }; }
});

export const resolver = rv.getDefinitions();
