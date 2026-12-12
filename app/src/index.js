// Fault Line backend entry point.
//  - Custom UI resolver (the Jira full page)
//  - Rovo/MCP actions (one action set; see actions.js)
//  - Teamwork Graph connector lifecycle
//  - spikeTrigger: SPIKE-ONLY web trigger (spike.js), removed before the judges' build
import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';
import * as A from './actions.js';
import { scanBegin, scanStep, scanStatus, scanResumed } from './scanstep.js';
import { healCreate, healRemove, healCount, HealError } from './healing.js';
import { seedOptions, seedStart, seedStep, seedRemoveStart, SeedError } from './demoseed.js';
import { loadGraph, getSettings, saveSettings, scanSite, scanInfo, scanTeams, normaliseDataset } from './service.js';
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
// Healing (stretch): create handover tasks only after the person approves them; remove only those tasks.
const healCall = fn => async req => { try { return { ok: true, ...(await fn(req)) }; } catch (e) { if (e?.name === 'NEEDS_AUTHENTICATION_ERR') throw e; return { ok: false, error: e instanceof HealError ? e.message : `Unexpected error: ${String(e.message || e).slice(0, 200)}` }; } };
rv.define('healCreate', healCall(({ payload, context }) => healCreate(payload || {}, context?.accountId)));
rv.define('healRemove', healCall(({ payload }) => healRemove(payload || {})));
rv.define('healCount', healCall(() => healCount()));
rv.define('seedRemove', seedCall(({ payload }) => seedRemoveStart(payload || {}).then(job => ({ job }))));
// The signed-in user of the Jira page (provided by the platform, not by the browser payload).
const callerOfResolver = context => ({ accountId: context?.accountId || null });

rv.define('bootstrap', async ({ context }) => {
  const settings = await getSettings();
  if (context?.siteUrl && settings.siteUrl !== context.siteUrl) await saveSettings({ siteUrl: context.siteUrl });
  return { settings: await getSettings(), scan: await scanInfo(), capabilities: await capabilities(), defaults: DEFAULT_CONFIG };
});

rv.define('scanStatus', async ({ context }) => ({ ok: true, job: await scanStatus(context?.accountId) }));
rv.define('scanResumed', async ({ context }) => ({ ok: true, job: await scanResumed(context?.accountId) }));
rv.define('scanStep', async ({ context }) => ({ ok: true, job: await scanStep(context?.accountId) }));
rv.define('scanTeams', async () => { try { return { ok: true, ...(await scanTeams()) }; } catch (e) { if (e?.name === 'NEEDS_AUTHENTICATION_ERR') throw e; return { ok: false, error: String(e.message || e).slice(0, 200) }; } });
rv.define('setDataset', async ({ payload }) => saveSettings({ dataset: normaliseDataset(payload?.dataset) || 'demo' }));

rv.define('scan', async ({ context }) => {
  // Step-wise resumable scan (see scanstep.js): the page calls scanStep until done, then scanTeams.
  try { return { ok: true, job: await scanBegin({ siteUrl: context?.siteUrl, accountId: context?.accountId }) }; } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 300) }; }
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

// SPIKE (time-boxed 45 min, 2026-12-12): can we read a user's teams from the Teamwork Graph? Runs AS THE USER
// (requestTeamworkGraph is asUser-only). Fixed, server-side queries only; returns shapes and counts, no names.
rv.define('twgIntrospect', async ({ context }) => {
  const out = { steps: [] };
  try {
    const api = (await import('@forge/api')).default;
    const q = async (label, query, variables) => {
      const res = await api.asUser().requestTeamworkGraph(query, variables);
      const body = JSON.parse(await res.text());
      out.steps.push({ label, status: res.status, errors: (body.errors || []).map(e => String(e.message).slice(0, 220)).slice(0, 3) });
      return body;
    };
    const tname = t => t?.name || t?.ofType?.name || t?.ofType?.ofType?.name || t?.ofType?.ofType?.ofType?.name;
    const tkind = t => (t?.name ? t.kind : t?.ofType?.name ? t.ofType.kind : t?.ofType?.ofType?.kind);
    const T = 'name kind ofType { name kind ofType { name kind ofType { name kind } } }';
    const desc = async name => (await q(`type ${name}`, `query faultline_typeinfo { __type(name: "${name}") { name kind possibleTypes { name } interfaces { name } fields { name args { name type { ${T} } } type { ${T} } } } }`))?.data?.__type;
    // 1. what the edge node really is
    const conn = await desc('AtlassianUserInTeamsConnection');
    const edgeType = tname((conn?.fields || []).find(f => f.name === 'edges')?.type);
    const edge = edgeType ? await desc(edgeType) : null;
    const nodeType = tname((edge?.fields || []).find(f => f.name === 'node')?.type);
    const node = nodeType ? await desc(nodeType) : null;
    out.node = { name: node?.name, kind: node?.kind, possibleTypes: (node?.possibleTypes || []).map(x => x.name), fields: (node?.fields || []).map(f => `${f.name}:${tname(f.type)}(${tkind(f.type)})`) };
    const concrete = node?.possibleTypes?.length ? node.possibleTypes.map(x => x.name) : node?.name ? [node.name] : [];
    const shapes = {};
    for (const c of concrete.slice(0, 4)) {
      const d = await desc(c);
      shapes[c] = (d?.fields || []).map(f => ({ name: f.name, type: tname(f.type), kind: tkind(f.type) }));
      // one level into object fields (the team itself)
      for (const f of shapes[c].filter(f => f.kind === 'OBJECT').slice(0, 3)) if (!shapes[f.type]) shapes[f.type] = ((await desc(f.type))?.fields || []).map(g => ({ name: g.name, type: tname(g.type), kind: tkind(g.type) }));
    }
    out.shapes = Object.fromEntries(Object.entries(shapes).map(([k, v]) => [k, v.map(f => `${f.name}:${f.type}(${f.kind})`)]));
    // 2. the query field's own args
    const qt = await q('query fields', `query faultline_queryinfo { __schema { queryType { fields { name type { ${T} } args { name type { ${T} } } } } } }`);
    const field = (qt?.data?.__schema?.queryType?.fields || []).find(f => f.name === 'atlassianUserInTeams');
    out.args = (field?.args || []).map(a => `${a.name}:${tname(a.type)}${a.type?.kind === 'NON_NULL' ? '!' : ''}`);
    // 3. real read, with inline fragments on every concrete type, selecting scalars + one level of object scalars
    const sel = c => (shapes[c] || []).map(f => (f.kind === 'SCALAR' || f.kind === 'ENUM') ? f.name
      : f.kind === 'OBJECT' && shapes[f.type] ? `${f.name} { ${shapes[f.type].filter(g => g.kind === 'SCALAR' || g.kind === 'ENUM').map(g => g.name).slice(0, 8).join(' ') || '__typename'} }` : null).filter(Boolean).join(' ');
    const frag = concrete.map(c => `... on ${c} { ${sel(c) || '__typename'} }`).join(' ');
    const acct = context?.accountId;
    const ids = [acct, `ari:cloud:identity::user/${acct}`];
    for (const id of ids) {
      const extra = out.args.some(a => a.startsWith('cloudId')) && context?.cloudId ? `, cloudId: "${context.cloudId}"` : '';
      const body = await q(`read as ${id === acct ? 'accountId' : 'identity ARI'}`, `query faultline_teams { atlassianUserInTeams(userId: "${id}"${extra}, first: 20) { edges { node { __typename ${frag} } } pageInfo { hasNextPage } } }`);
      const edges = body?.data?.atlassianUserInTeams?.edges;
      if (Array.isArray(edges)) {
        out.read = { idForm: id === acct ? 'accountId' : 'identity ARI', teams: edges.length, typenames: [...new Set(edges.map(e => e?.node?.__typename))],
          // shape only: field names present and whether they hold values (never the values)
          keys: edges[0]?.node ? Object.fromEntries(Object.entries(edges[0].node).map(([k, v]) => [k, v === null ? 'null' : typeof v === 'object' ? `object(${Object.keys(v).join(',')})` : typeof v])) : null };
        // 4. members of the first team: atlassianTeamMembers(teamAri, ...) with introspected node fields
        const teamId = edges.map(e => e?.node?.id || e?.node?.teamId || e?.node?.ari).find(Boolean);
        out.read.teamIdField = teamId ? (edges[0].node.id ? 'id' : edges[0].node.teamId ? 'teamId' : 'ari') : null;
        out.read.teamIdLooksLikeAri = typeof teamId === 'string' && teamId.startsWith('ari:');
        out.read.hasNextPage = body?.data?.atlassianUserInTeams?.pageInfo?.hasNextPage ?? null;
        const mf = (qt?.data?.__schema?.queryType?.fields || []).find(f => f.name === 'atlassianTeamMembers');
        out.membersArgs = (mf?.args || []).map(a => `${a.name}:${tname(a.type)}${a.type?.kind === 'NON_NULL' ? '!' : ''}`);
        const mConn = mf ? await desc(tname(mf.type)) : null;
        const mEdge = mConn ? await desc(tname((mConn.fields || []).find(f => f.name === 'edges')?.type)) : null;
        const mNodeT = tname((mEdge?.fields || []).find(f => f.name === 'node')?.type);
        const mNode = mNodeT ? await desc(mNodeT) : null;
        const mConcrete = mNode?.possibleTypes?.length ? mNode.possibleTypes.map(x => x.name) : mNode?.name ? [mNode.name] : [];
        out.memberShapes = {};
        for (const c of mConcrete.slice(0, 4)) out.memberShapes[c] = ((await desc(c))?.fields || []).map(f => `${f.name}:${tname(f.type)}(${tkind(f.type)})`);
        // Only identifiers: names come from Jira, and email is never read.
        const scal = c => (out.memberShapes[c] || []).filter(x => /\((SCALAR|ENUM)\)$/.test(x)).map(x => x.split(':')[0]).filter(n => n === 'id' || n === 'accountId').join(' ');
        const objs = c => (out.memberShapes[c] || []).filter(x => /\(OBJECT\)$/.test(x)).map(x => `${x.split(':')[0]} { __typename }`).slice(0, 4).join(' ');
        if (teamId && mConcrete.length) {
          const teamArg = (out.membersArgs.find(x => /team/i.test(x)) || 'teamAri').split(':')[0];
          const mb = await q('members of first team', `query faultline_members { atlassianTeamMembers(${teamArg}: "${teamId}", first: 25) { edges { node { __typename ${mConcrete.map(c => `... on ${c} { ${scal(c)} ${objs(c)} }`).join(' ')} } } pageInfo { hasNextPage } } }`);
          const me = mb?.data?.atlassianTeamMembers?.edges;
          if (Array.isArray(me)) out.members = { count: me.length, keys: me[0]?.node ? Object.fromEntries(Object.entries(me[0].node).map(([k, v]) => [k, v === null ? 'null' : typeof v === 'object' ? `object(${Object.keys(v).join(',')})` : typeof v === 'string' ? `string(${v.startsWith('ari:') ? 'ari' : v.length})` : typeof v])) : null };
        }
        break;
      }
    }
  } catch (e) { out.error = String(e).slice(0, 300); }
  // SPIKE (graph-scope time-box, until Sun Dec 13 23:59): can the user's work items and pages be read through the
  // Teamwork Graph (read:graph:issue:jira / read:graph:page:confluence)? Shapes, counts and id formats only, plus how
  // many returned work items are also in our scan snapshot. Never titles, names or emails.
  try { out.work3 = await twgLastProbe(context); } catch (e) { out.work3 = { error: String(e).slice(0, 300) }; }
  out.at = new Date().toISOString();
  await kvs.set("twg:probe", out);
  return out;
});

async function twgWorkProbe(context) {
  const api = (await import('@forge/api')).default;
  const out = { steps: [] };
  const q = async (label, query) => {
    const res = await api.asUser().requestTeamworkGraph(query);
    let body = null;
    try { body = JSON.parse(await res.text()); } catch { /* not json */ }
    out.steps.push({ label, status: res.status, errors: (body?.errors || []).map(e => String(e.message).slice(0, 200)).slice(0, 2) });
    return body;
  };
  const T = 'name kind ofType { name kind ofType { name kind ofType { name kind } } }';
  const tname = t => t?.name || t?.ofType?.name || t?.ofType?.ofType?.name || t?.ofType?.ofType?.ofType?.name;
  const tkind = t => (t?.name ? t.kind : t?.ofType?.name ? t.ofType.kind : t?.ofType?.ofType?.kind);
  const desc = async name => (await q(`type ${name}`, `query faultline_typeinfo { __type(name: "${name}") { name kind possibleTypes { name } enumValues { name } fields { name type { ${T} } } } }`))?.data?.__type;
  const root = await q('query fields', `query faultline_queryinfo { __schema { queryType { fields { name type { ${T} } args { name type { ${T} } } } } } }`);
  const fields = root?.data?.__schema?.queryType?.fields || [];
  out.rootFields = fields.map(f => f.name);
  const wanted = fields.filter(f => /^atlassianUser/.test(f.name) && /work|jira|page|confluence|document|query/i.test(f.name)).slice(0, 8);
  const shape = v => (v === null ? 'null' : typeof v === 'object' ? `object(${Object.keys(v).join(',')})` : typeof v === 'string' ? (v.startsWith('ari:') ? `ari(${v.split(':').slice(0, 3).join(':')}:…:${(v.split(':')[4] || '').split('/')[0]})` : `string(${v.length})`) : typeof v);
  const snap = await (await import('./service.js'))._rawSnapshotForTests().catch(() => null);
  const scanned = new Set((snap?.graph?.workItems || []).map(w => w.id.replace(/^w-/, '')));
  const me = `ari:cloud:identity::user/${context?.accountId}`;
  out.fields = {};
  for (const f of wanted) {
    const info = { args: f.args.map(a => `${a.name}:${tname(a.type)}${a.type?.kind === 'NON_NULL' ? '!' : ''}`), returns: tname(f.type) };
    out.fields[f.name] = info;
    const conn = await desc(info.returns);
    const edgeT = tname((conn?.fields || []).find(x => x.name === 'edges')?.type);
    const edge = edgeT ? await desc(edgeT) : null;
    const nodeT = tname((edge?.fields || []).find(x => x.name === 'node')?.type);
    const node = nodeT ? await desc(nodeT) : null;
    const concrete = node?.possibleTypes?.length ? node.possibleTypes.map(x => x.name) : node?.name ? [node.name] : [];
    info.node = { name: nodeT, kind: node?.kind, possibleTypes: concrete };
    info.shapes = {};
    for (const c of concrete.slice(0, 5)) info.shapes[c] = ((await desc(c))?.fields || []).map(x => `${x.name}:${tname(x.type)}(${tkind(x.type)})`);
    const rolesArg = f.args.find(a => a.name === 'roles');
    if (rolesArg) info.roles = ((await desc(tname(rolesArg.type)))?.enumValues || []).map(e => e.name);
    // real read for the signed-in user: scalar fields only on each concrete type
    const scalars = c => (info.shapes[c] || []).filter(x => /\((SCALAR|ENUM)\)$/.test(x)).map(x => x.split(':')[0]).filter(n => !/name|title|email|summary|description|url/i.test(n)).slice(0, 10);
    const frag = concrete.map(c => `... on ${c} { ${scalars(c).join(' ') || '__typename'} }`).join(' ');
    if (!frag) continue;
    const body = await q(`read ${f.name}`, `query faultline_workread { ${f.name}(userId: "${me}", first: 25) { edges { node { __typename ${frag} } } pageInfo { hasNextPage } } }`);
    const edges = body?.data?.[f.name]?.edges;
    if (!Array.isArray(edges)) continue;
    const ids = edges.map(e => e?.node?.id).filter(x => typeof x === 'string');
    const issueIds = ids.map(x => /:issue\/(\d+)$/.exec(x)?.[1]).filter(Boolean);
    info.read = { edges: edges.length, hasNextPage: body?.data?.[f.name]?.pageInfo?.hasNextPage ?? null, typenames: [...new Set(edges.map(e => e?.node?.__typename))],
      keys: edges[0]?.node ? Object.fromEntries(Object.entries(edges[0].node).map(([k, v]) => [k, shape(v)])) : null,
      issueIds: issueIds.length, alsoInScan: issueIds.filter(i => scanned.has(i)).length };
  }
  return out;
}

// Probe 2: does the graph add person->work knowledge the REST scan does not have? Counts only.
async function twgValueProbe(context) {
  const api = (await import('@forge/api')).default;
  const out = { steps: [], cloudIdKnown: !!context?.cloudId };
  const q = async (label, query) => {
    const res = await api.asUser().requestTeamworkGraph(query);
    let body = null;
    try { body = JSON.parse(await res.text()); } catch { /* not json */ }
    const errors = (body?.errors || []).map(e => String(e.message).slice(0, 220)).slice(0, 2);
    if (errors.length || res.status !== 200) out.steps.push({ label, status: res.status, errors });
    return body;
  };
  const T = 'name kind ofType { name kind ofType { name kind ofType { name kind } } }';
  const tname = t => t?.name || t?.ofType?.name || t?.ofType?.ofType?.name || t?.ofType?.ofType?.ofType?.name;
  const root = await q('query fields', `query faultline_queryinfo { __schema { queryType { fields { name type { ${T} } args { name type { ${T} } } } } } }`);
  const fields = root?.data?.__schema?.queryType?.fields || [];
  const sig = n => { const f = fields.find(x => x.name === n); return f ? `${f.args.map(a => `${a.name}:${tname(a.type)}${a.type?.kind === 'NON_NULL' ? '!' : ''}`).join(', ')} -> ${tname(f.type)}` : 'missing'; };
  out.signatures = Object.fromEntries(['confluencePageContributors', 'confluencePageOwners', 'confluencePageCreator', 'confluencePageLinkedConfluencePages', 'jiraWorkItemHierarchy', 'jiraWorkItemComments', 'jiraSpaceWorkItems', 'spacesByAtlassianTeam', 'atlassianTeamsBySpace', 'atlassianUserContent'].map(n => [n, sig(n)]));
  const nodeTypes = async conn => {
    const c = (await q(`t ${conn}`, `query faultline_typeinfo { __type(name: "${conn}") { fields { name type { ${T} } } } }`))?.data?.__type;
    const edge = tname((c?.fields || []).find(x => x.name === 'edges')?.type);
    const e = edge ? (await q(`t ${edge}`, `query faultline_typeinfo { __type(name: "${edge}") { fields { name type { ${T} } } } }`))?.data?.__type : null;
    const node = tname((e?.fields || []).find(x => x.name === 'node')?.type);
    const n = node ? (await q(`t ${node}`, `query faultline_typeinfo { __type(name: "${node}") { kind name possibleTypes { name } } }`))?.data?.__type : null;
    return n?.possibleTypes?.length ? n.possibleTypes.map(x => x.name) : n?.name ? [n.name] : [];
  };
  out.nodes = {};
  for (const n of ['confluencePageContributors', 'confluencePageOwners', 'jiraWorkItemHierarchy', 'jiraSpaceWorkItems', 'spacesByAtlassianTeam']) {
    const f = fields.find(x => x.name === n);
    if (f) out.nodes[n] = await nodeTypes(tname(f.type));
  }
  const snap = await (await import('./service.js'))._rawSnapshotForTests().catch(() => null);
  const g = snap?.graph;
  if (!g) return { ...out, error: 'no snapshot' };
  const work = new Set(g.workItems.map(w => w.id));
  const has = new Set(g.edges.map(e => `${e.from}|${e.to}`));
  const people = g.people.filter(p => p.accountId && !p.synthetic).slice(0, 15);
  // `since` is a duration: find the accepted form on the first person, with and without a role filter
  out.sinceTries = [];
  let since = null;
  for (const form of ['P365D', '365d', '-365d', 'P1Y', 'PT8760H', '365 days']) {
    for (const roleArg of [', roles: UPDATED', '']) {
      const body = await q(`since ${form}${roleArg ? ' role' : ''}`, `query faultline_userwork { atlassianUserWorkItems(userId: "ari:cloud:identity::user/${people[0]?.accountId}"${roleArg}, since: "${form}", first: 5) { edges { node { __typename } } } }`);
      const ok = !!body?.data?.atlassianUserWorkItems && !(body?.errors || []).length;
      out.sinceTries.push({ form, role: !!roleArg, ok, error: ok ? null : String(body?.errors?.[0]?.message || '').slice(0, 120) });
      if (ok && roleArg && !since) since = form;
    }
  }
  out.since = since;
  out.roles = {};
  for (const role of since ? ['UPDATED', 'CREATED', 'VIEWED'] : []) {
    const r = { people: 0, peopleWithItems: 0, items: 0, inScan: 0, newEdges: 0, morePages: 0, failed: 0 };
    for (const p of people) {
      const body = await q(`${role} ${p.id.slice(0, 6)}`, `query faultline_userwork { atlassianUserWorkItems(userId: "ari:cloud:identity::user/${p.accountId}", roles: ${role}, since: "${since}", first: 25) { edges { node { __typename ... on JiraWorkItem { id issueId } } } pageInfo { hasNextPage } } }`);
      const conn = body?.data?.atlassianUserWorkItems;
      r.people++;
      if (!conn) { r.failed++; continue; }
      const ids = (conn.edges || []).map(e => e?.node?.issueId).filter(Boolean);
      if (ids.length) r.peopleWithItems++;
      if (conn.pageInfo?.hasNextPage) r.morePages++;
      r.items += ids.length;
      for (const i of ids) if (work.has(`w-${i}`)) { r.inScan++; if (!has.has(`${p.id}|w-${i}`)) r.newEdges++; }
      if (role === 'VIEWED' && r.people >= 5) break; // viewing is not knowledge; just measure it
    }
    out.roles[role] = r;
  }
  // a few real reads on pages and hierarchy (ARI forms tried in order)
  const cid = context?.cloudId;
  // all scanned pages: graph contributors vs the person->doc edges REST gave us
  const pageAll = { pages: 0, read: 0, graphContributors: 0, inScanPeople: 0, newEdges: 0 };
  const personByAcct = new Map(g.people.filter(p => p.accountId).map(p => [p.accountId, p.id]));
  for (const d of g.docs.filter(x => /^d-\d+$/.test(x.id)).slice(0, 40)) {
    pageAll.pages++;
    const body = await q('contrib all', `query faultline_pagecontrib { confluencePageContributors(id: "ari:cloud:confluence:${cid}:page/${d.id.slice(2)}", first: 25) { edges { node { __typename ... on AtlassianUser { accountId } } } } }`);
    const edges = body?.data?.confluencePageContributors?.edges;
    if (!Array.isArray(edges)) continue;
    pageAll.read++;
    for (const e of edges) {
      pageAll.graphContributors++;
      const pid = personByAcct.get(e?.node?.accountId);
      if (!pid) continue;
      pageAll.inScanPeople++;
      if (!has.has(`${pid}|${d.id}`)) pageAll.newEdges++;
    }
  }
  out.pageAll = pageAll;
  const docs = g.docs.filter(d => /^d-\d+$/.test(d.id)).slice(0, 3);
  out.pageReads = [];
  for (const d of docs) {
    const pid = d.id.slice(2);
    for (const arg of [`ari:cloud:confluence:${cid}:page/${pid}`, pid]) {
      const argName = (fields.find(x => x.name === 'confluencePageContributors')?.args || [])[0]?.name || 'pageId';
      const types = out.nodes.confluencePageContributors || [];
      const frag = types.map(t => `... on ${t} { __typename }`).join(' ') || '__typename';
      const body = await q(`contrib ${arg.startsWith('ari') ? 'ari' : 'id'}`, `query faultline_pagecontrib { confluencePageContributors(${argName}: "${arg}", first: 25) { edges { node { __typename ${frag} } } } }`);
      const edges = body?.data?.confluencePageContributors?.edges;
      if (Array.isArray(edges)) { out.pageReads.push({ form: arg.startsWith('ari') ? 'ari' : 'id', contributors: edges.length, typenames: [...new Set(edges.map(e => e?.node?.__typename))], restEdges: g.edges.filter(e => e.to === d.id).length }); break; }
    }
  }
  const items = g.workItems.filter(w => /^w-\d+$/.test(w.id)).slice(0, 3);
  out.hierarchyReads = [];
  for (const w of items) {
    const argName = (fields.find(x => x.name === 'jiraWorkItemHierarchy')?.args || [])[0]?.name || 'workItemId';
    const types = out.nodes.jiraWorkItemHierarchy || [];
    const frag = types.map(t => `... on ${t} { __typename }`).join(' ') || '__typename';
    const body = await q('hierarchy', `query faultline_hier { jiraWorkItemHierarchy(${argName}: "ari:cloud:jira:${cid}:issue/${w.id.slice(2)}", first: 25) { edges { node { __typename ${frag} } } } }`);
    const edges = body?.data?.jiraWorkItemHierarchy?.edges;
    out.hierarchyReads.push(Array.isArray(edges) ? { related: edges.length } : { failed: true });
  }
  return out;
}

// Probe 3: hierarchy links on many work items, and the spaces a real team owns. Counts only.
async function twgLastProbe(context) {
  const api = (await import('@forge/api')).default;
  const out = { steps: [] };
  const q = async (label, query) => {
    const res = await api.asUser().requestTeamworkGraph(query);
    let body = null;
    try { body = JSON.parse(await res.text()); } catch { /* not json */ }
    const errors = (body?.errors || []).map(e => String(e.message).slice(0, 200)).slice(0, 2);
    if (errors.length || res.status !== 200) out.steps.push({ label, status: res.status, errors });
    return body;
  };
  const snap = await (await import('./service.js'))._rawSnapshotForTests().catch(() => null);
  const g = snap?.graph;
  if (!g) return { error: 'no snapshot' };
  const cid = context?.cloudId;
  const work = new Set(g.workItems.map(w => w.id));
  const linked = new Set(g.edges.filter(e => ['blocks', 'depends_on', 'relates'].includes(e.type)).flatMap(e => [`${e.from}|${e.to}`, `${e.to}|${e.from}`]));
  const kinds = (await q('kinds', 'query faultline_typeinfo { __type(name: "JiraWorkItemHierarchyKind") { enumValues { name } } }'))?.data?.__type?.enumValues?.map(e => e.name) || [];
  out.kinds = kinds;
  const h = { items: 0, read: 0, related: 0, inScan: 0, newLinks: 0, withAny: 0 };
  const sample = g.workItems.filter(w => /^w-\d+$/.test(w.id)).filter((_, i) => i % 25 === 0).slice(0, 40);
  for (const w of sample) {
    h.items++;
    const body = await q('hier', `query faultline_hier { jiraWorkItemHierarchy(id: "ari:cloud:jira:${cid}:issue/${w.id.slice(2)}", first: 25) { edges { node { __typename ... on JiraWorkItem { issueId } } } } }`);
    const edges = body?.data?.jiraWorkItemHierarchy?.edges;
    if (!Array.isArray(edges)) continue;
    h.read++;
    if (edges.length) h.withAny++;
    for (const e of edges) {
      h.related++;
      const other = `w-${e?.node?.issueId}`;
      if (!work.has(other)) continue;
      h.inScan++;
      if (!linked.has(`${w.id}|${other}`)) h.newLinks++;
    }
  }
  out.hierarchy = h;
  const realTeams = (g.teams || []).filter(t => t.id.startsWith('t-twg-'));
  out.teams = [];
  for (const t of realTeams.slice(0, 3)) {
    const body = await q('team spaces', `query faultline_teamspaces { spacesByAtlassianTeam(teamAri: "ari:cloud:identity::team/${t.id.slice(6)}", first: 25) { edges { node { __typename } } } }`);
    const edges = body?.data?.spacesByAtlassianTeam?.edges;
    out.teams.push(Array.isArray(edges) ? { spaces: edges.length, typenames: [...new Set(edges.map(e => e?.node?.__typename))] } : { failed: true });
  }
  return out;
}

export const resolver = rv.getDefinitions();
