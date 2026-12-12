// Step-wise, resumable scan for big sites. The page calls scanStep() repeatedly; each step is bounded (well under the
// 25 s resolver limit) and its state lives in app storage, so closing and reopening the page resumes the scan.
// (A server-side Forge queue was tried first: queue.push returned "400 Bad Request" with no detail; see DEVLOG.)
// Exact counts ("scanned N of M") are shown only to the person who started the scan; others see a percentage.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { fromAtlassian, SYN_PROP } from './engine/index.js';
import { putChunked, saveSettings } from './service.js';
import { pack, unpack } from './packed.js';
import { SCAN_CAP, scanTotal, capWarning, publicJob } from './engine/scanprogress.js';

export { SCAN_CAP, publicJob };
const JOB = 'scan:job';
const RAW = 'scan:raw';
const PER_STEP = { issuePages: 2, links: 80, acl: 50, pages: 40 };
const FIELDS = 'summary,status,priority,duedate,assignee,reporter,issuelinks,comment,project,timetracking,labels';
const JQL = 'updated >= -3650d order by updated DESC';

async function getJson(kind, path, { method = 'GET', body } = {}) {
  const app = api.asApp();
  const opts = { method, headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) };
  let res;
  // Rate limits (429) and brief 5xx: back off and retry (Retry-After when given), at most 3 retries.
  for (let attempt = 0; ; attempt++) {
    res = kind === 'jira' ? await app.requestJira(path, opts) : await app.requestConfluence(path, opts);
    if (!(res.status === 429 || res.status >= 500) || attempt >= 3) break;
    const wait = Math.min(4000, (Number(res.headers.get('retry-after')) || 0) * 1000 || 400 * 2 ** attempt + Math.floor(Math.random() * 200));
    await new Promise(r => setTimeout(r, wait));
  }
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`${kind} ${res.status}: ${text.slice(0, 160)}`), { status: res.status });
  return text ? JSON.parse(text) : null;
}
async function inBatches(items, size, fn) { for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn)); }
const user = u => (u?.accountId ? { accountId: u.accountId, accountType: u.accountType, displayName: u.displayName } : null);
// Keep only what the adapter reads, so 100 issues fit in one storage value.
const slim = is => {
  const f = is.fields || {};
  return {
    id: is.id, key: is.key, properties: is.properties?.[SYN_PROP] ? { [SYN_PROP]: is.properties[SYN_PROP] } : undefined,
    fields: {
      summary: f.summary, labels: f.labels, duedate: f.duedate, project: { key: f.project?.key },
      status: { statusCategory: { key: f.status?.statusCategory?.key } }, priority: f.priority ? { name: f.priority.name } : null,
      assignee: user(f.assignee), reporter: user(f.reporter), timetracking: { remainingEstimateSeconds: f.timetracking?.remainingEstimateSeconds },
      comment: { comments: (f.comment?.comments || []).map(c => ({ author: user(c.author) })) },
      issuelinks: (f.issuelinks || []).map(l => ({ type: { name: l.type?.name }, ...(l.outwardIssue ? { outwardIssue: { id: l.outwardIssue.id } } : {}), ...(l.inwardIssue ? { inwardIssue: { id: l.inwardIssue.id } } : {}) })),
    },
  };
};
// Working chunks are stored compressed (reads are billed by bytes; see packed.js). Unpacked values from scans started
// before this change are read as they are.
const rawGet = async k => unpack((await kvs.get(`${RAW}:${k}`)) ?? null);
const rawSet = (k, v) => kvs.set(`${RAW}:${k}`, pack(v));

// Provenance (added after an unexplained leftover scan, see DEVLOG 2026-12-12): every job records how it was started
// and when it was resumed, and the last 10 jobs survive in scan:history (no account ids, only "page" or "harness").
const HISTORY = 'scan:history';
async function noteHistory(job) {
  const h = (await kvs.get(HISTORY)) || [];
  const entry = { startedAt: job.startedAt, via: job.startedVia || null, status: job.status, phase: job.phase, finishedAt: job.finishedAt || null, resumes: job.resumes || [] };
  const i = h.findIndex(e => e.startedAt === job.startedAt);
  if (i >= 0) h[i] = entry; else h.push(entry);
  await kvs.set(HISTORY, h.slice(-10));
}
export const scanHistory = async () => (await kvs.get(HISTORY)) || [];

/** The page calls this when it picks up an unfinished scan on load (recorded, so a resume is never silent). */
export async function scanResumed(accountId) {
  const job = await kvs.get(JOB);
  if (!job || job.status !== 'running' || job.startedBy !== accountId) return publicJob(job, accountId);
  job.resumes = [...(job.resumes || []), new Date().toISOString()].slice(-20);
  await kvs.set(JOB, job);
  await noteHistory(job);
  return publicJob(job, accountId);
}

export async function scanBegin({ siteUrl, accountId, force = false, via = 'page' }) {
  const cur = await kvs.get(JOB);
  if (!force && cur?.status === 'running' && Date.now() - Date.parse(cur.updatedAt) < 10 * 60000) return publicJob(cur, accountId);
  let siteTotal = null;
  try { const c = await getJson('jira', route`/rest/api/3/search/approximate-count`, { method: 'POST', body: { jql: 'updated >= -3650d' } }); siteTotal = Number.isFinite(c?.count) ? c.count : null; } catch { /* optional */ }
  const job = {
    status: 'running', phase: 'work items', siteUrl: siteUrl || null, startedBy: accountId || null, startedVia: via, resumes: [], startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    cap: SCAN_CAP, siteTotal, total: scanTotal(siteTotal), issueChunks: 0, issues: 0, token: null, moreIssues: true,
    linksDone: 0, aclDone: 0, pagesDone: 0, pageCount: null, warnings: [],
  };
  await kvs.set(JOB, job);
  await noteHistory(job);
  return publicJob(job, accountId);
}

export async function scanStatus(accountId) { return publicJob(await kvs.get(JOB), accountId); }

export async function scanStep(accountId) {
  const job = await kvs.get(JOB);
  if (!job || job.status !== 'running') return publicJob(job, accountId);
  if (job.inFlight && Date.now() - job.inFlight < 30000) return publicJob(job, accountId);
  job.inFlight = Date.now();
  await kvs.set(JOB, job);
  try {
    if (job.phase === 'work items') await issuesStep(job);
    else if (job.phase === 'page links') await linksStep(job);
    else if (job.phase === 'access lists') await aclStep(job);
    else if (job.phase === 'pages') await pagesStep(job);
    else if (job.phase === 'saving') await saveStep(job);
  } catch (e) {
    job.status = 'failed'; job.error = String(e.message || e).slice(0, 300); job.finishedAt = new Date().toISOString();
  }
  delete job.inFlight;
  job.updatedAt = new Date().toISOString();
  await kvs.set(JOB, job);
  if (job.status !== 'running') await noteHistory(job);
  return publicJob(job, accountId);
}

async function issuesStep(job) {
  for (let n = 0; n < PER_STEP.issuePages && job.moreIssues && job.issues < job.cap; n++) {
    const page = await getJson('jira', job.token
      ? route`/rest/api/3/search/jql?jql=${JQL}&fields=${FIELDS}&properties=${SYN_PROP}&maxResults=100&nextPageToken=${job.token}`
      : route`/rest/api/3/search/jql?jql=${JQL}&fields=${FIELDS}&properties=${SYN_PROP}&maxResults=100`);
    const list = (page?.issues || []).slice(0, job.cap - job.issues).map(slim);
    await rawSet(`issues:${job.issueChunks}`, list);
    // A small index of [id, key] per chunk: the page-link and access-list steps need only these, not whole items.
    await rawSet(`keys:${job.issueChunks}`, list.map(is => [is.id, is.key]));
    job.chunkSizes = [...(job.chunkSizes || []), list.length]; // Jira may return fewer than 100 per page
    job.issueChunks++; job.issues += list.length;
    job.token = page?.nextPageToken || null;
    job.moreIssues = !!job.token;
  }
  if (!job.moreIssues || job.issues >= job.cap) {
    if (job.moreIssues) job.warnings.push(capWarning(job.cap, job.siteTotal));
    job.phase = 'page links';
  }
}

// Issues [from, from + count) across the stored chunks. Chunk sizes are recorded per chunk, because Jira can return
// fewer than maxResults per page (fixed 2026-12-12: this used to assume 100 per chunk and skipped items otherwise).
// Jobs started before the fix have no chunkSizes; their chunks were full pages of 100 except possibly the last.
async function issuesRange(job, from, count) {
  const sizes = job.chunkSizes || Array.from({ length: job.issueChunks }, (_, c) => (c < job.issueChunks - 1 ? 100 : job.issues - 100 * c));
  const out = [];
  for (let c = 0, start = 0; c < job.issueChunks && out.length < count; start += sizes[c], c++) {
    if (start + sizes[c] <= from) continue;
    const keys = await rawGet(`keys:${c}`); // jobs started before the index existed fall back to the full chunk
    const list = keys ? keys.map(([id, key]) => ({ id, key })) : (await rawGet(`issues:${c}`)) || [];
    for (let k = Math.max(0, from - start); k < list.length && out.length < count; k++) out.push(list[k]);
  }
  return out;
}

async function linksStep(job) {
  const batch = await issuesRange(job, job.linksDone, PER_STEP.links);
  if (!batch.length) { job.phase = 'access lists'; return; }
  const links = {};
  await inBatches(batch, 8, async is => {
    try { links[is.id] = ((await getJson('jira', route`/rest/api/3/issue/${is.id}/remotelink`)) || []).map(r => ({ globalId: r.globalId, object: { url: r.object?.url } })); } catch { links[is.id] = []; }
  });
  await rawSet(`links:${Math.floor(job.linksDone / PER_STEP.links)}`, links);
  job.linksDone += batch.length;
  if (job.linksDone >= job.issues) job.phase = 'access lists';
}

async function browseList(key) {
  const list = [];
  for (let start = 0, page = 0; page < 10; page++) {
    const arr = await getJson('jira', route`/rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&issueKey=${key}&startAt=${start}&maxResults=1000`);
    const b = Array.isArray(arr) ? arr : [];
    for (const u of b) if (u.accountType === 'atlassian' || u.accountType === 'customer') list.push(u.accountId);
    if (b.length < 1000) return list;
    start += b.length;
  }
  return 'unknown'; // over 10,000 browsers: treat as unknown (fail closed)
}

async function aclStep(job) {
  job.aclRetry = job.aclRetry || [];
  const batch = await issuesRange(job, job.aclDone, PER_STEP.acl);
  if (!batch.length) return aclRetryStep(job);
  const acl = {};
  await inBatches(batch, 6, async is => {
    try { acl[`w-${is.id}`] = await browseList(is.key); } catch (e) {
      acl[`w-${is.id}`] = 'unknown';
      if (e.status === 429) job.aclRetry.push({ id: is.id, key: is.key }); // rate-limited: retried slowly after the main pass
      else { job.aclErrors = job.aclErrors || {}; job.aclErrors[e.status || 'x'] = (job.aclErrors[e.status || 'x'] || 0) + 1; }
    }
  });
  await rawSet(`acl:${Math.floor(job.aclDone / PER_STEP.acl)}`, acl);
  job.aclDone += batch.length;
}

// Rate-limited lists: up to 3 slow rounds (2 at a time, 1 s apart). Whatever is still missing stays 'unknown' (hidden).
async function aclRetryStep(job) {
  job.aclRound = job.aclRound || 0;
  if (!job.aclRetry.length || job.aclRound >= 3) {
    if (job.aclRetry.length) { job.aclErrors = job.aclErrors || {}; job.aclErrors['429'] = (job.aclErrors['429'] || 0) + job.aclRetry.length; }
    job.aclRetry = []; job.phase = 'pages'; return;
  }
  const fix = (await rawGet('aclfix')) || {};
  const round = job.aclRetry.splice(0, 20);
  const again = [];
  for (let i = 0; i < round.length; i += 2) {
    await Promise.all(round.slice(i, i + 2).map(async is => {
      try { fix[`w-${is.id}`] = await browseList(is.key); } catch (e) { if (e.status === 429) again.push(is); }
    }));
    await new Promise(r => setTimeout(r, 1000));
  }
  await rawSet('aclfix', fix);
  job.aclRetry.push(...again);
  job.aclRetried = (job.aclRetried || 0) + round.length - again.length;
  if (!job.aclRetry.length || again.length === round.length) job.aclRound++;
}

async function pagesStep(job) {
  if (job.pageCount === null) {
    try {
      const pages = (await getJson('confluence', route`/wiki/api/v2/pages?limit=100&sort=-modified-date`))?.results || [];
      const spaces = (await getJson('confluence', route`/wiki/api/v2/spaces?limit=250`))?.results || [];
      await rawSet('pages', pages.map(p => ({ id: p.id, title: p.title, spaceId: p.spaceId, authorId: p.authorId, version: { authorId: p.version?.authorId } })));
      await rawSet('spaces', spaces.map(s => ({ id: s.id, key: s.key, name: s.name })));
      job.pageCount = pages.length;
    } catch (e) {
      job.warnings.push(`Confluence was not read (${e.status === 404 ? 'not installed on this site' : `error ${e.status || ''}`.trim()}); the analysis uses Jira only.`);
      job.pageCount = 0;
    }
    return;
  }
  const pages = ((await rawGet('pages')) || []).slice(job.pagesDone, job.pagesDone + PER_STEP.pages);
  if (!pages.length) { job.phase = 'saving'; return; }
  const extra = { versions: {}, comments: {}, props: {} };
  await inBatches(pages, 8, async p => {
    try { extra.versions[p.id] = ((await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/versions?limit=50`))?.results || []).map(v => ({ authorId: v.authorId })); } catch { extra.versions[p.id] = []; }
    try { extra.comments[p.id] = ((await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/footer-comments?limit=50`))?.results || []).map(c => ({ version: { authorId: c.version?.authorId } })); } catch { extra.comments[p.id] = []; }
    if (/\(.*synthetic\)/.test(p.title || '')) {
      try { const v = ((await getJson('confluence', route`/wiki/api/v2/pages/${p.id}/properties?key=${SYN_PROP}`))?.results || [])[0]?.value; if (v && !v.parent) extra.props[p.id] = v; } catch { /* not ours */ }
    }
  });
  await rawSet(`pagex:${Math.floor(job.pagesDone / PER_STEP.pages)}`, extra);
  job.pagesDone += pages.length;
  if (job.pagesDone >= job.pageCount) job.phase = 'saving';
}

async function saveStep(job) {
  const issues = [];
  for (let c = 0; c < job.issueChunks; c++) issues.push(...((await rawGet(`issues:${c}`)) || []));
  const remoteLinks = {};
  for (let c = 0; c * PER_STEP.links < job.issues; c++) Object.assign(remoteLinks, (await rawGet(`links:${c}`)) || {});
  const aclIssues = {};
  for (let c = 0; c * PER_STEP.acl < job.issues; c++) Object.assign(aclIssues, (await rawGet(`acl:${c}`)) || {});
  Object.assign(aclIssues, (await rawGet('aclfix')) || {}); // lists recovered after rate limiting
  const pages = (await rawGet('pages')) || [];
  const spaces = (await rawGet('spaces')) || [];
  const pageVersions = {}, pageComments = {}, pageProps = {};
  for (let c = 0; c * PER_STEP.pages < (job.pageCount || 0); c++) {
    const x = (await rawGet(`pagex:${c}`)) || {};
    Object.assign(pageVersions, x.versions || {}); Object.assign(pageComments, x.comments || {}); Object.assign(pageProps, x.props || {});
  }
  const users = [];
  const userIdx = new Map();
  const ix = id => { if (!userIdx.has(id)) { userIdx.set(id, users.length); users.push(id); } return userIdx.get(id); };
  const acl = { users, issues: Object.fromEntries(Object.entries(aclIssues).map(([k, v]) => [k, Array.isArray(v) ? v.map(ix) : v])) };
  const unknownAcl = Object.values(acl.issues).filter(v => v === 'unknown').length;
  if (unknownAcl) job.warnings.push(`${unknownAcl} work item(s) are hidden from everyone because Fault Line could not read who may see them.`);
  const asOf = new Date().toISOString().slice(0, 10);
  const graph = fromAtlassian({ asOf, issues, remoteLinks, pages, pageVersions, pageComments, pageProps, spaces });
  const scannedAt = new Date().toISOString();
  const size = await putChunked('snapshot', { graph, acl, scannedAt });
  // One line per scan (counts only, no names): lets us check the real compression ratio in `forge logs`.
  console.log(`snapshot saved: ${size.stored} chars stored (${size.json} as plain JSON), ${size.chunks} chunk(s), ${graph.workItems.length} work items`);
  job.ms = Date.now() - Date.parse(job.startedAt);
  await kvs.set('snapshot:info', {
    scannedAt, asOf, ms: job.ms, warnings: job.warnings,
    counts: { people: graph.people.length, workItems: graph.workItems.length, docs: graph.docs.length, edges: graph.edges.length },
    acl: { users: users.length, unknown: unknownAcl }, mode: 'steps',
  });
  if (job.siteUrl) await saveSettings({ siteUrl: job.siteUrl });
  // clean up the raw chunks
  const keys = [...Array(job.issueChunks).keys()].flatMap(c => [`issues:${c}`, `keys:${c}`]);
  for (let c = 0; c * PER_STEP.links < job.issues; c++) keys.push(`links:${c}`);
  for (let c = 0; c * PER_STEP.acl < job.issues; c++) keys.push(`acl:${c}`);
  for (let c = 0; c * PER_STEP.pages < (job.pageCount || 0); c++) keys.push(`pagex:${c}`);
  keys.push('pages', 'spaces', 'aclfix');
  await Promise.all(keys.map(k => kvs.delete(`${RAW}:${k}`)));
  job.phase = 'done'; job.status = 'done'; job.finishedAt = scannedAt;
}
