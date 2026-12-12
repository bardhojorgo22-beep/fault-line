// Data service: which graph to analyse, and how to fetch a live one.
//  - "demo": the SYNTHETIC demo software company (ORG_NAME), generated in memory from a fixed seed (no storage, no reads).
//  - "site": a read-only snapshot of this site's Jira + Confluence, built by scanSite() and kept in KVS.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { generateDemoCompany, ORG_ALIASES, SYN_PROP, withTeams, fromAtlassian, visibleSubgraph, visibleWorkFor } from './engine/index.js';

export const DATASETS = Object.freeze({ demo: 'demo', site: 'site' });
const CHUNK = 90000; // characters per KVS value (limit is 240 KiB per value; stay far below for multi-byte names)
export const SCAN_LIMITS = Object.freeze({ issues: 200, pages: 100, parallel: 8 });

// ---------- chunked KVS for the snapshot ----------
export async function putChunked(prefix, value) {
  const s = JSON.stringify(value);
  const n = Math.ceil(s.length / CHUNK) || 1;
  for (let i = 0; i < n; i++) await kvs.set(`${prefix}:${i}`, s.slice(i * CHUNK, (i + 1) * CHUNK));
  const old = (await kvs.get(`${prefix}:n`)) || 0;
  for (let i = n; i < old; i++) await kvs.delete(`${prefix}:${i}`);
  await kvs.set(`${prefix}:n`, n);
}
async function getChunked(prefix) {
  const n = await kvs.get(`${prefix}:n`);
  if (!n) return null;
  const parts = await Promise.all([...Array(n).keys()].map(i => kvs.get(`${prefix}:${i}`)));
  return JSON.parse(parts.join(''));
}

// ---------- settings ----------
export async function getSettings() {
  return { dataset: DATASETS.demo, ...((await kvs.get('settings')) || {}) };
}
export async function saveSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  if (!Object.values(DATASETS).includes(next.dataset)) throw new Error(`Unknown dataset ${next.dataset}`);
  await kvs.set('settings', next);
  return next;
}

export function normaliseDataset(d) {
  const s = String(d || '').toLowerCase().trim();
  if (!s) return null;
  if (['demo', 'synthetic', 'sample', ...ORG_ALIASES].includes(s)) return DATASETS.demo;
  if (['site', 'live', 'real', 'this site', 'jira'].includes(s)) return DATASETS.site;
  return null;
}

export class UserFacingError extends Error {}
const NO_SCAN = 'No scan of this site exists yet. Open Fault Line (Apps menu in Jira) and press "Scan this site", or ask about the demo dataset instead.';

/**
 * The graph the CALLER may see. `caller` = { accountId } of the person asking (Rovo, MCP or the page).
 *  - demo: the synthetic company, same for everyone.
 *  - site: filtered to the issues whose browse list (read at scan time) contains the caller, and to the pages
 *    Confluence confirms for the caller right now (checked as that user). No caller identity = nothing.
 * Returns { dataset, graph, scannedAt?, acl?, notes[] }.
 */
export async function loadGraph(requested, caller) {
  const dataset = normaliseDataset(requested) || (await getSettings()).dataset;
  if (dataset === DATASETS.demo) return { dataset, graph: generateDemoCompany(), notes: [] };
  if (!caller?.accountId) throw new UserFacingError('Fault Line could not tell who is asking, so it shows nothing from this site. Ask from inside Jira or Rovo while signed in, or ask about the demo dataset.');
  const snap = await getChunked('snapshot');
  if (!snap) throw new UserFacingError(NO_SCAN);
  const notes = [];
  const work = visibleWorkFor(snap.acl, caller.accountId);
  let docs = new Set();
  if (snap.graph.docs.length) {
    try { docs = await pagesVisibleToCurrentUser(snap.graph.docs); } catch (e) {
      notes.push('Confluence pages are left out of this answer: Fault Line could not confirm which pages you may see.');
    }
  }
  if (snap.graph.meta?.syntheticItems) notes.push('This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.');
  const hiddenWork = snap.graph.workItems.length - work.size;
  if (hiddenWork > 0 || docs.size < snap.graph.docs.length) notes.push('Only work items and pages you can open are included; risk that runs through items you cannot see is not shown.');
  return { dataset, graph: visibleSubgraph(snap.graph, { work, docs }), scannedAt: snap.scannedAt, acl: snap.acl, notes };
}

/** Pages the CURRENT user (api.asUser) may read, among the scanned ones. Throws if the check cannot be made. */
async function pagesVisibleToCurrentUser(docs) {
  const ids = docs.map(d => d.id.replace(/^d-/, ''));
  const visible = new Set();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100).join(',');
    const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages?id=${chunk}&limit=250`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`page check ${res.status}`);
    for (const p of (await res.json())?.results || []) visible.add(`d-${p.id}`);
  }
  return visible;
}

/** After a background scan: read teams AS THE USER and apply them to the stored snapshot. */
export async function scanTeams() {
  const snap = await getChunked('snapshot');
  if (!snap) throw new UserFacingError(NO_SCAN);
  const ids = snap.graph.people.filter(p => p.accountId && !p.synthetic).map(p => p.accountId).slice(0, 60);
  const r = await readTeams(ids);
  const graph = withTeams(snap.graph, r.teams);
  await putChunked('snapshot', { ...snap, graph });
  const info = (await kvs.get('snapshot:info')) || {};
  info.warnings = [...(info.warnings || []).filter(w => !/^Teams /.test(w)), ...(r.warning ? [r.warning] : [])];
  info.teams = graph.teams.filter(t => t.id.startsWith('t-twg-')).length;
  await kvs.set('snapshot:info', info);
  return { teams: info.teams, warning: r.warning || null };
}

/** Scan metadata safe to show anyone: no counts (counts would reveal how much exists that a user cannot see). */
export async function scanInfo() {
  const info = await kvs.get('snapshot:info');
  return info ? { scannedAt: info.scannedAt, asOf: info.asOf, warnings: info.warnings } : null;
}

/** INTERNAL ONLY (spike test harness): the unfiltered snapshot. Never return its content to a user. */
export async function _rawSnapshotForTests() {
  return getChunked('snapshot');
}

// ---------- live scan (asApp, read-only) ----------
async function getJson(kind, path) {
  const app = api.asApp();
  const opts = { headers: { Accept: 'application/json' } };
  const res = kind === 'jira' ? await app.requestJira(path, opts) : await app.requestConfluence(path, opts);
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`${kind} ${res.status}: ${text.slice(0, 200)}`), { status: res.status });
  return text ? JSON.parse(text) : null;
}
async function getJsonPost(kind, path, body) {
  const app = api.asApp();
  const opts = { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const res = kind === 'jira' ? await app.requestJira(path, opts) : await app.requestConfluence(path, opts);
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`${kind} ${res.status}: ${text.slice(0, 200)}`), { status: res.status });
  return text ? JSON.parse(text) : null;
}
async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/**
 * Teams from the Teamwork Graph, read AS THE USER who started the scan (requestTeamworkGraph is user-only).
 * For each scanned person: atlassianUserInTeams(identity ARI). Each person gets the team that has the most scanned
 * members (people are often in many teams). Returns { teams: [{id,name,members}], warning } and never throws.
 */
export async function readTeams(accountIds) {
  if (!accountIds.length) return { teams: [] };
  const byTeam = new Map(); // teamAri -> { name, members:Set }
  let failed = 0;
  const one = async id => {
    const query = `query faultline_userteams { atlassianUserInTeams(userId: "ari:cloud:identity::user/${id}", first: 25) { edges { node { __typename ... on AtlassianTeam { id displayName } } } } }`;
    const res = await api.asUser().requestTeamworkGraph(query);
    const body = JSON.parse(await res.text());
    if (body.errors?.length || !Array.isArray(body?.data?.atlassianUserInTeams?.edges)) { failed++; return; }
    for (const e of body.data.atlassianUserInTeams.edges) {
      const t = e?.node;
      if (!t?.id) continue;
      if (!byTeam.has(t.id)) byTeam.set(t.id, { name: t.displayName || 'Unnamed team', members: new Set() });
      byTeam.get(t.id).members.add(id);
    }
  };
  try {
    for (let i = 0; i < accountIds.length; i += 5) await Promise.all(accountIds.slice(i, i + 5).map(one));
  } catch (e) {
    return { teams: [], warning: e?.name === 'NEEDS_AUTHENTICATION_ERR' ? 'Teams were not read: Fault Line needs your permission to read the Teamwork Graph (open the Fault Line page and allow access).' : 'Teams were not read from the Teamwork Graph.' };
  }
  // One team per person: the team with the most scanned members; ties by name.
  const ranked = [...byTeam.entries()].sort((a, b) => b[1].members.size - a[1].members.size || (a[1].name < b[1].name ? -1 : 1));
  const assigned = new Set();
  const teams = [];
  for (const [tid, t] of ranked) {
    const members = [...t.members].filter(m => !assigned.has(m));
    if (members.length < 2) continue; // a "team" of one adds nothing to team scenarios
    members.forEach(m => assigned.add(m));
    teams.push({ id: tid.split('/').pop(), name: t.name, members });
  }
  return { teams, warning: failed ? `Teams could not be read for ${failed} person(s).` : undefined };
}

export const SCAN_CAP = 1000; // background scan: most recently updated work items, at most this many

export async function scanSite({ siteUrl, asUserAvailable = false, cap = SCAN_LIMITS.issues, onProgress = async () => {} } = {}) {
  const t0 = Date.now();
  const warnings = [];
  let siteTotal = null;
  try {
    const c = await getJsonPost('jira', route`/rest/api/3/search/approximate-count`, { jql: 'updated >= -3650d' });
    siteTotal = Number.isFinite(c?.count) ? c.count : null;
  } catch { /* count is optional */ }
  const total = siteTotal == null ? cap : Math.min(cap, siteTotal);
  await onProgress({ phase: 'work items', done: 0, total, siteTotal, cap });
  const fields = 'summary,status,priority,duedate,assignee,reporter,issuelinks,comment,project,timetracking,labels';
  const props = SYN_PROP; // Fault Line's own synthetic-demo marker (only on issues created by "Load demo data")
  const jql = 'updated >= -3650d order by updated DESC'; // unbounded JQL is rejected (S5)
  const issues = [];
  let token;
  do {
    const page = await getJson('jira', token
      ? route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&properties=${props}&maxResults=100&nextPageToken=${token}`
      : route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&properties=${props}&maxResults=100`);
    issues.push(...(page?.issues || []));
    token = page?.nextPageToken;
    await onProgress({ phase: 'work items', done: Math.min(issues.length, total), total, siteTotal, cap });
  } while (token && issues.length < cap);
  if (issues.length > cap) { issues.length = cap; warnings.push(`Only the ${cap} most recently updated work items were scanned.`); }
  else if (token) warnings.push(`Only the ${cap} most recently updated work items were scanned.`);

  const remoteLinks = {};
  let linkDone = 0;
  await inBatches(issues, SCAN_LIMITS.parallel, async is => {
    if (++linkDone % 40 === 0) await onProgress({ phase: 'page links', done: linkDone, total: issues.length, siteTotal, cap });
    try { remoteLinks[is.id] = await getJson('jira', route`/rest/api/3/issue/${is.id}/remotelink`); } catch (e) { remoteLinks[is.id] = []; }
  });

  let pages = [];
  let spaces = [];
  const pageVersions = {};
  const pageComments = {};
  const pageProps = {};
  try {
    const pr = await getJson('confluence', route`/wiki/api/v2/pages?limit=${SCAN_LIMITS.pages}&sort=-modified-date`);
    pages = pr?.results || [];
    spaces = (await getJson('confluence', route`/wiki/api/v2/spaces?limit=250`))?.results || [];
    await inBatches(pages, SCAN_LIMITS.parallel, async p => {
      try { pageVersions[p.id] = (await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/versions?limit=50`))?.results || []; } catch { pageVersions[p.id] = []; }
      try { pageComments[p.id] = (await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/footer-comments?limit=50`))?.results || []; } catch { pageComments[p.id] = []; }
      if (/\(.*synthetic\)/.test(p.title || '')) {
        try { const v = ((await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/properties?key=${SYN_PROP}`))?.results || [])[0]?.value; if (v && !v.parent) pageProps[p.id] = v; } catch { /* not ours */ }
      }
    });
  } catch (e) {
    warnings.push(`Confluence was not read (${e.status === 404 ? 'not installed on this site' : `error ${e.status || ''}`.trim()}); the analysis uses Jira only.`);
  }

  // Who may browse each issue (respects project permissions AND issue security). Lists that cannot be read
  // completely are stored as 'unknown', and such issues are hidden from everyone (fail closed).
  const users = [];
  const userIdx = new Map();
  const ix = id => { if (!userIdx.has(id)) { userIdx.set(id, users.length); users.push(id); } return userIdx.get(id); };
  const aclIssues = {};
  let aclDone = 0;
  await onProgress({ phase: 'pages', done: pages.length, total: pages.length, siteTotal, cap });
  await inBatches(issues, 10, async is => {
    if (++aclDone % 40 === 0) await onProgress({ phase: 'access lists', done: aclDone, total: issues.length, siteTotal, cap });
    try {
      const list = [];
      let complete = false;
      for (let start = 0, page = 0; page < 10; page++) {
        const arr = await getJson('jira', route`/rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&issueKey=${is.key}&startAt=${start}&maxResults=1000`);
        const batch = Array.isArray(arr) ? arr : [];
        for (const u of batch) if (u.accountType === 'atlassian' || u.accountType === 'customer') list.push(u.accountId);
        if (batch.length < 1000) { complete = true; break; }
        start += batch.length;
      }
      aclIssues[`w-${is.id}`] = complete ? list : 'unknown';
    } catch { aclIssues[`w-${is.id}`] = 'unknown'; }
  });
  const acl = { users, issues: Object.fromEntries(Object.entries(aclIssues).map(([k, v]) => [k, Array.isArray(v) ? v.map(ix) : v])) };
  const unknownAcl = Object.values(acl.issues).filter(v => v === 'unknown').length;
  if (unknownAcl) warnings.push(`${unknownAcl} issue(s) are hidden from everyone because Fault Line could not read who may see them.`);

  const asOf = new Date().toISOString().slice(0, 10);
  // Teams (Teamwork Graph) need a signed-in user; a scan without one (e.g. the test web trigger) skips them.
  let teams = [];
  if (asUserAvailable) {
    const humans = [...new Set(issues.flatMap(is => [is.fields?.assignee, is.fields?.reporter, ...(is.fields?.comment?.comments || []).map(c => c.author)])
      .filter(u => u?.accountId && (u.accountType === 'atlassian' || u.accountType === 'customer')).map(u => u.accountId))].slice(0, 60);
    const r = await readTeams(humans);
    teams = r.teams;
    if (r.warning) warnings.push(r.warning);
  } else warnings.push('Teams were not read (no signed-in user for this scan).');
  const graph = fromAtlassian({ asOf, issues, remoteLinks, pages, pageVersions, pageComments, pageProps, spaces, teams });
  const info = {
    scannedAt: new Date().toISOString(), asOf, ms: Date.now() - t0, warnings,
    counts: { people: graph.people.length, workItems: graph.workItems.length, docs: graph.docs.length, edges: graph.edges.length },
    acl: { users: users.length, unknown: unknownAcl },
  };
  await putChunked('snapshot', { graph, acl, scannedAt: info.scannedAt });
  await kvs.set('snapshot:info', info);
  if (siteUrl) await saveSettings({ siteUrl });
  return info;
}
