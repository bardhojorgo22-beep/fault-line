// Fault Line: stage-1 SPIKE backend. Each handler answers one question from SPIKES.md.
// Everything here is throwaway probe code, not the product engine.
import api, { route } from '@forge/api';
import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';
import { graph } from '@forge/teamwork-graph';

// ---------- S2/S3: the action behind the Rovo agent and the MCP tool ----------
// Tiny SYNTHETIC graph. "dependsOn" points from an item to the items it needs.
const SYN = {
  people: { ada: 'Ada Okafor', ben: 'Ben Lindqvist', cleo: 'Cleo Marchetti' },
  items: {
    'NW-101': { title: 'Payments API migration', owner: 'ada' },
    'NW-102': { title: 'Checkout release 4.2', owner: 'ben', dependsOn: ['NW-101'] },
    'NW-103': { title: 'Partner invoicing', owner: 'cleo', dependsOn: ['NW-102'] },
    'DOC-7': { title: 'Payments runbook (page)', owner: 'ada' },
    'NW-104': { title: 'On-call handover', owner: 'ben', dependsOn: ['DOC-7'] },
  },
};
export function cascade(personKey) {
  const out = [];
  const seen = new Set();
  const queue = [];
  for (const [id, it] of Object.entries(SYN.items)) {
    if (it.owner === personKey) {
      seen.add(id); queue.push(id);
      out.push({ id, title: it.title, severity: 'red', chain: [`${SYN.people[personKey]} is the only owner of ${id}`] });
    }
  }
  while (queue.length) {
    const cur = queue.shift();
    const curChain = out.find(o => o.id === cur).chain;
    for (const [id, it] of Object.entries(SYN.items)) {
      if (!seen.has(id) && (it.dependsOn || []).includes(cur)) {
        seen.add(id); queue.push(id);
        out.push({ id, title: it.title, severity: 'amber', chain: [...curChain, `${id} depends on ${cur}`] });
      }
    }
  }
  return out;
}
export async function simulateOutage(payload, context) {
  const first = String(payload?.personName || '').trim().toLowerCase().split(/\s+/)[0];
  const key = first && Object.keys(SYN.people).find(k => SYN.people[k].toLowerCase().startsWith(first));
  if (!key) return { note: 'SYNTHETIC spike data', error: `No synthetic person matches "${payload?.personName}". Known: ${Object.values(SYN.people).join(', ')}` };
  return {
    note: 'SYNTHETIC spike data. Heuristic model, not a measurement.',
    removed: SYN.people[key],
    affected: cascade(key),
    invokedWithUserContext: Boolean(context?.principal?.accountId || context?.accountId),
  };
}

// ---------- S4: Teamwork Graph connector lifecycle ----------
export async function onConnectionChange(request) {
  const { action, connectionId, name } = request || {};
  await kvs.set('connector:last-event', { action, hasConnectionId: Boolean(connectionId), name, at: new Date().toISOString() });
  if (action === 'DELETED') await kvs.delete('connector:connectionId');
  else if (connectionId) await kvs.set('connector:connectionId', connectionId);
  return { success: true };
}

// ---------- Custom UI resolver (runs as the signed-in user: S4 read, S9 probes) ----------
async function twgEcho(asWho) {
  try {
    // Operation names must look like [company]_[operation] (company >= 3 chars, operation >= 4), or the graph rejects the query.
    const res = await asWho.requestTeamworkGraph('query faultline_echo { echo(myString: "fault-line") }');
    return { status: res.status, body: (await res.text()).slice(0, 600) };
  } catch (e) { return { error: String(e).slice(0, 400) }; }
}
const rv = new Resolver();
rv.define('probe', async () => ({
  twgEchoAsUser: await twgEcho(api.asUser()),
  connector: { connectionIdStored: Boolean(await kvs.get('connector:connectionId')), lastEvent: (await kvs.get('connector:last-event')) || null },
}));
rv.define('twgQuery', async ({ payload }) => {
  try {
    const res = await api.asUser().requestTeamworkGraph(payload.query, payload.variables || {});
    return { status: res.status, body: (await res.text()).slice(0, 4000) };
  } catch (e) { return { error: String(e).slice(0, 400) }; }
});
export const resolver = rv.getDefinitions();

// ---------- Web trigger for backend probes (asApp). Guarded by a secret set with `forge variables set --encrypt`. ----------
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body, null, 1) });
async function call(fn, path, opts) {
  const res = await fn(path, opts);
  const text = await res.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 300) }; }
  return { status: res.status, body };
}
const J = (p, o) => call((r, x) => api.asApp().requestJira(r, x), p, o);
const C = (p, o) => call((r, x) => api.asApp().requestConfluence(r, x), p, o);
function countMentions(adf) {
  let n = 0;
  const walk = (node) => { if (!node || typeof node !== 'object') return; if (node.type === 'mention') n++; (node.content || []).forEach(walk); };
  try { walk(typeof adf === 'string' ? JSON.parse(adf) : adf); } catch { return -1; }
  return n;
}

async function s5() {
  const r = {};
  // Unbounded JQL is rejected (HTTP 400, "Unbounded JQL queries are not allowed here"), so restrict it.
  const search = await J(route`/rest/api/3/search/jql?jql=${'updated >= -3650d order by updated DESC'}&maxResults=25&fields=assignee,reporter,creator,issuelinks,watches,comment,project`);
  const issues = search.body?.issues || [];
  r.jiraSearch = {
    status: search.status, issues: issues.length,
    withAssignee: issues.filter(i => i.fields?.assignee).length,
    withReporter: issues.filter(i => i.fields?.reporter).length,
    withCreator: issues.filter(i => i.fields?.creator).length,
    withIssueLinks: issues.filter(i => i.fields?.issuelinks?.length).length,
    withComments: issues.filter(i => i.fields?.comment?.total > 0).length,
    assigneeEmailVisible: issues.some(i => i.fields?.assignee?.emailAddress),
    error: search.body?.errorMessages,
  };
  const key = (issues.find(i => i.fields?.comment?.total > 0) || issues[0])?.key;
  if (key) {
    const ch = await J(route`/rest/api/3/issue/${key}/changelog?maxResults=50`);
    const cm = await J(route`/rest/api/3/issue/${key}/comment`);
    const w = await J(route`/rest/api/3/issue/${key}/watchers`);
    r.jiraIssueDetail = {
      changelog: { status: ch.status, entries: ch.body?.values?.length, distinctAuthors: new Set((ch.body?.values || []).map(v => v.author?.accountId)).size },
      comments: { status: cm.status, total: cm.body?.total, distinctAuthors: new Set((cm.body?.comments || []).map(c => c.author?.accountId)).size },
      watchers: { status: w.status, count: w.body?.watchCount },
    };
  }
  const lt = await J(route`/rest/api/3/issueLinkType`);
  r.jiraLinkTypes = { status: lt.status, names: (lt.body?.issueLinkTypes || []).map(t => t.name) };
  const pr = await J(route`/rest/api/3/project/search?expand=lead&maxResults=50`);
  r.jiraProjects = { status: pr.status, count: pr.body?.values?.length, withLead: (pr.body?.values || []).filter(p => p.lead).length };
  const us = await J(route`/rest/api/3/users/search?maxResults=200`);
  r.jiraUsers = { status: us.status, total: Array.isArray(us.body) ? us.body.length : null, humans: Array.isArray(us.body) ? us.body.filter(u => u.accountType === 'atlassian').length : null };

  const pages = await C(route`/wiki/api/v2/pages?limit=25&body-format=atlas_doc_format`);
  const pl = pages.body?.results || [];
  r.confluencePages = {
    status: pages.status, count: pl.length, withAuthorId: pl.filter(p => p.authorId).length, withOwnerId: pl.filter(p => p.ownerId).length,
    mentionsInBodies: pl.reduce((a, p) => a + Math.max(0, countMentions(p.body?.atlas_doc_format?.value)), 0), error: pages.body?.message || pages.body?.raw,
  };
  const pid = pl[0]?.id;
  if (pid) {
    const v = await C(route`/wiki/api/v2/pages/${pid}/versions?limit=50`);
    const fc = await C(route`/wiki/api/v2/pages/${pid}/footer-comments`);
    const ic = await C(route`/wiki/api/v2/pages/${pid}/inline-comments`);
    const lk = await C(route`/wiki/api/v2/pages/${pid}/likes/users`);
    const chl = await C(route`/wiki/api/v2/pages/${pid}/children`);
    r.confluencePageDetail = {
      versions: { status: v.status, count: v.body?.results?.length, distinctAuthors: new Set((v.body?.results || []).map(x => x.authorId)).size },
      footerComments: { status: fc.status, count: fc.body?.results?.length },
      inlineComments: { status: ic.status, count: ic.body?.results?.length },
      likes: { status: lk.status, count: lk.body?.results?.length },
      children: { status: chl.status, count: chl.body?.results?.length },
    };
  }
  const sp = await C(route`/wiki/api/v2/spaces?limit=25`);
  r.confluenceSpaces = { status: sp.status, count: sp.body?.results?.length };
  return r;
}

async function s8(confluenceOnly) {
  const r = {};
  const pr = await J(route`/rest/api/3/project/search?maxResults=1`);
  const project = pr.body?.values?.[0];
  if (project && !confluenceOnly) {
    const meta = await J(route`/rest/api/3/issue/createmeta/${project.id}/issuetypes`);
    const type = (meta.body?.issueTypes || meta.body?.values || []).find(t => !t.subtask);
    const created = await J(route`/rest/api/3/issue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: {
      project: { id: project.id }, issuetype: { id: type?.id }, summary: '[Fault Line spike] SYNTHETIC test issue: safe to delete', labels: ['fault-line-spike', 'synthetic'] } }) });
    r.jiraCreateIssue = { status: created.status, key: created.body?.key, errors: created.body?.errors || created.body?.errorMessages };
  }
  const sp = await C(route`/wiki/api/v2/spaces?limit=1`);
  const space = sp.body?.results?.[0];
  if (space) {
    const page = await C(route`/wiki/api/v2/pages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      spaceId: space.id, status: 'current', title: `[Fault Line spike] SYNTHETIC test page ${new Date().toISOString()}`,
      body: { representation: 'storage', value: '<p>SYNTHETIC test page created by the Fault Line spike. Safe to delete.</p>' } }) });
    r.confluenceCreatePage = { status: page.status, id: page.body?.id, error: page.body?.errors || page.body?.message };
  } else {
    r.confluenceCreatePage = { skipped: 'no space visible', spacesStatus: sp.status };
  }
  if (!confluenceOnly) {
    const createProject = await J(route`/rest/api/3/project`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
    r.jiraCreateProjectEmptyBody = { status: createProject.status, note: 'manage:jira-configuration is NOT declared, so 401 is expected; this only confirms scope enforcement', errors: createProject.body?.errors || createProject.body?.errorMessages };
  }
  return r;
}

async function s4write(issueKey) {
  const connectionId = await kvs.get('connector:connectionId');
  if (!connectionId) return { blocked: 'No connectionId stored: an admin must create a connection for the Fault Line connector first.', lastEvent: (await kvs.get('connector:last-event')) || null };
  const now = new Date().toISOString();
  const objects = [{
    schemaVersion: '1.0', id: 'fl-risk-spike-1', updateSequenceNumber: Date.now(), displayName: '[Fault Line spike] Resilience finding (SYNTHETIC)',
    description: 'Synthetic spike object: single point of failure on a work item.', url: 'https://example.com/fault-line/spike/fl-risk-spike-1',
    createdAt: now, lastUpdatedAt: now, permissions: { accessControls: [{ principals: [{ type: 'EVERYONE' }] }] },
    ...(issueKey ? { associations: { lastUpdatedAt: now, set: [{ associationType: 'issueIdOrKeys', values: [issueKey] }] } } : {}),
    'atlassian:document': { type: { category: 'DOCUMENT', mimeType: 'text/plain' }, content: { mimeType: 'text/plain', text: 'SYNTHETIC: fragile spot found by the Fault Line spike.' }, labels: ['fault-line', 'fragile'] },
  }];
  const setObjects = await graph.setObjects({ objects, connectionId });
  const setRelationships = {};
  for (const type of ['external-document-backup-for-jira-work-item', 'fault-line-backup-for']) {
    setRelationships[type] = await graph.setRelationships({ connectionId, relationships: [{
      type, from: { type: 'atlassian:document', value: { entityId: 'fl-risk-spike-1' } }, to: { type: 'atlassian:work-item', value: { issueId: issueKey || 'NW-1' } } }] });
  }
  return { setObjects, setRelationships };
}

export async function spikeTrigger(request) {
  const expected = process.env.SPIKE_KEY;
  const got = request.headers?.['x-spike-key']?.[0];
  if (!expected || got !== expected) return json(401, { error: 'unauthorized' });
  const op = request.queryParameters?.op?.[0];
  try {
    if (op === 's5') return json(200, await s5());
    if (op === 's8') return json(200, await s8(false));
    if (op === 's8c') return json(200, await s8(true));
    if (op === 's4write') return json(200, await s4write(request.queryParameters?.issue?.[0]));
    if (op === 's4readApp') return json(200, await twgEcho(api.asApp()));
    if (op === 'action') return json(200, await simulateOutage({ personName: request.queryParameters?.name?.[0] || 'Ada' }, {}));
    return json(400, { error: 'unknown op', ops: ['s5', 's8', 's4write', 's4readApp', 'action'] });
  } catch (e) {
    return json(500, { error: String(e?.stack || e).slice(0, 1500) });
  }
}
