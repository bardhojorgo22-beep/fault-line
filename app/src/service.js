// Data service: which graph to analyse, and how to fetch a live one.
//  - "demo": the SYNTHETIC Northwind company, generated in memory from a fixed seed (no storage, no reads).
//  - "site": a read-only snapshot of this site's Jira + Confluence, built by scanSite() and kept in KVS.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { generateNorthwind, fromAtlassian } from './engine/index.js';

export const DATASETS = Object.freeze({ demo: 'demo', site: 'site' });
const CHUNK = 90000; // characters per KVS value (limit is 240 KiB per value; stay far below for multi-byte names)
export const SCAN_LIMITS = Object.freeze({ issues: 200, pages: 100, parallel: 8 });

// ---------- chunked KVS for the snapshot ----------
async function putChunked(prefix, value) {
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
  if (['demo', 'synthetic', 'northwind', 'sample'].includes(s)) return DATASETS.demo;
  if (['site', 'live', 'real', 'this site', 'jira'].includes(s)) return DATASETS.site;
  return null;
}

/** Returns { graph, dataset } or throws an Error with a user-facing message. */
export async function loadGraph(requested) {
  const dataset = normaliseDataset(requested) || (await getSettings()).dataset;
  if (dataset === DATASETS.demo) return { dataset, graph: generateNorthwind() };
  const snap = await getChunked('snapshot');
  if (!snap) throw new Error('No scan of this site exists yet. Open Fault Line (Apps menu in Jira) and press "Scan this site", or ask about the demo dataset instead.');
  return { dataset, graph: snap.graph, scannedAt: snap.scannedAt };
}

export async function scanInfo() {
  return (await kvs.get('snapshot:info')) || null;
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
async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

export async function scanSite({ siteUrl } = {}) {
  const t0 = Date.now();
  const warnings = [];
  const fields = 'summary,status,priority,duedate,assignee,reporter,issuelinks,comment,project,timetracking';
  const jql = 'updated >= -3650d order by updated DESC'; // unbounded JQL is rejected (S5)
  const issues = [];
  let token;
  do {
    const page = await getJson('jira', token
      ? route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&maxResults=100&nextPageToken=${token}`
      : route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&maxResults=100`);
    issues.push(...(page?.issues || []));
    token = page?.nextPageToken;
  } while (token && issues.length < SCAN_LIMITS.issues);
  if (issues.length > SCAN_LIMITS.issues) { issues.length = SCAN_LIMITS.issues; warnings.push(`Only the ${SCAN_LIMITS.issues} most recently updated issues were scanned.`); }
  else if (token) warnings.push(`Only the ${SCAN_LIMITS.issues} most recently updated issues were scanned.`);

  const remoteLinks = {};
  await inBatches(issues, SCAN_LIMITS.parallel, async is => {
    try { remoteLinks[is.id] = await getJson('jira', route`/rest/api/3/issue/${is.id}/remotelink`); } catch (e) { remoteLinks[is.id] = []; }
  });

  let pages = [];
  let spaces = [];
  const pageVersions = {};
  const pageComments = {};
  try {
    const pr = await getJson('confluence', route`/wiki/api/v2/pages?limit=${SCAN_LIMITS.pages}&sort=-modified-date`);
    pages = pr?.results || [];
    spaces = (await getJson('confluence', route`/wiki/api/v2/spaces?limit=250`))?.results || [];
    await inBatches(pages, SCAN_LIMITS.parallel, async p => {
      try { pageVersions[p.id] = (await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/versions?limit=50`))?.results || []; } catch { pageVersions[p.id] = []; }
      try { pageComments[p.id] = (await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/footer-comments?limit=50`))?.results || []; } catch { pageComments[p.id] = []; }
    });
  } catch (e) {
    warnings.push(`Confluence was not read (${e.status === 404 ? 'not installed on this site' : `error ${e.status || ''}`.trim()}); the analysis uses Jira only.`);
  }

  const asOf = new Date().toISOString().slice(0, 10);
  const graph = fromAtlassian({ asOf, issues, remoteLinks, pages, pageVersions, pageComments, spaces });
  const info = {
    scannedAt: new Date().toISOString(), asOf, ms: Date.now() - t0, warnings,
    counts: { people: graph.people.length, workItems: graph.workItems.length, docs: graph.docs.length, edges: graph.edges.length },
  };
  await putChunked('snapshot', { graph, scannedAt: info.scannedAt });
  await kvs.set('snapshot:info', info);
  if (siteUrl) await saveSettings({ siteUrl });
  return info;
}
