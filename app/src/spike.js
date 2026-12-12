// SPIKE-ONLY probes behind a secret-guarded web trigger. DELETE before the judges build (PLAN, approved change 9):
// the web trigger also blocks Runs on Atlassian eligibility.
import api, { route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { graph } from "@forge/teamwork-graph";
import { scanSite } from "./service.js";
import * as actions from "./actions.js";
import { publishFindings, deleteFindings, findingStatus } from "./graphwrite.js";

async function twgEcho(asWho) {
  try {
    // Operation names must look like [company]_[operation] (company >= 3 chars, operation >= 4), or the graph rejects the query.
    const res = await asWho.requestTeamworkGraph('query faultline_echo { echo(myString: "fault-line") }');
    return { status: res.status, body: (await res.text()).slice(0, 600) };
  } catch (e) { return { error: String(e).slice(0, 400) }; }
}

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
    const q = k => request.queryParameters?.[k]?.[0];
    if (op === 'scan') return json(200, await scanSite({ siteUrl: q('siteUrl') }));
    if (op === 'act') {
      const fn = actions[q('fn')];
      if (typeof fn !== 'function') return json(400, { error: 'unknown fn' });
      // Test harness: as=A|B makes the call on behalf of the stored test user (same context shape as Rovo/MCP calls);
      // targetUser=A|B names the stored user as the target, so no real names pass through the command line.
      const tu = (await kvs.get('test:users')) || {};
      const asId = q('as') === 'A' ? tu.userA : q('as') === 'B' ? tu.userB : undefined;
      let target = q('target');
      if (q('targetUser')) {
        const { _rawSnapshotForTests } = await import('./service.js');
        const id = q('targetUser') === 'A' ? tu.userA : tu.userB;
        target = (await _rawSnapshotForTests())?.graph.people.find(p => p.accountId === id)?.name;
      }
      const ctx = asId ? { principal: { accountId: asId } } : {};
      const payloadCtx = asId ? { context: { accountId: asId, cloudId: 'test', moduleKey: q('fn') } } : {};
      // _mask: real names the test script must replace before anything is printed or logged (the site's people are real).
      const { _rawSnapshotForTests: raw } = await import('./service.js');
      let names = [];
      try { names = ((await raw())?.graph.people || []).map(p => p.name); } catch { /* no snapshot */ }
      return json(200, { ...(await fn({ target, targetType: q('targetType'), item: q('item'), dataset: q('dataset'), ...payloadCtx }, ctx)), _mask: names, _targetName: target });
    }
    if (op === 'deleteFindings') return json(200, await deleteFindings());
    if (op === 'findingStatus') return json(200, await findingStatus(q('id')));
    if (op === 'seen') return json(200, { mcp: (await kvs.get('seen:mcp')) || null, last: (await kvs.get('seen:last-invocation')) || null });
    if (op === 'twgProbe') return json(200, (await kvs.get('twg:probe')) || null);
    if (op === 'scanStart') {
      try { const { scanBegin } = await import('./scanstep.js'); return json(200, await scanBegin({ siteUrl: q('siteUrl') || undefined, accountId: 'harness', via: 'harness', force: q('force') === '1' })); }
      catch (e) { return json(200, { error: String(e.message || e), name: e?.name, code: e?.code, details: e?.details, failed: e?.failedEvents }); }
    }
    if (op === 'scanStep') { const { scanStep } = await import('./scanstep.js'); return json(200, await scanStep('harness')); }
    if (op === 'scanHistory') { const { scanHistory } = await import('./scanstep.js'); return json(200, await scanHistory()); }
    if (op === 'scanJob') { const j = (await kvs.get('scan:job')) || null; if (j) delete j.startedBy; return json(200, j); }
    if (op === 'scanMeta') {
      const info = await kvs.get('snapshot:info');
      const { _rawSnapshotForTests } = await import('./service.js');
      const g = (await _rawSnapshotForTests())?.graph;
      const realTeams = (g?.teams || []).filter(t => !t.id.startsWith('t-syn-'));
      return json(200, { scannedAt: info?.scannedAt, ms: info?.ms, warnings: info?.warnings, counts: info?.counts,
        teams: { real: realTeams.length, synthetic: (g?.teams || []).length - realTeams.length, realPeopleWithTeam: (g?.people || []).filter(p => !p.synthetic && p.teamId).length, realPeople: (g?.people || []).filter(p => !p.synthetic).length } });
    }
    if (op === 'findingAudienceCheck') {
      // For each published finding: is user A / user B among its USER principals? (no account ids printed)
      const tu = (await kvs.get('test:users')) || {};
      const { connectorState } = await import('./graphwrite.js');
      const { connectionId } = await connectorState();
      const out = [];
      for (const id of ((await kvs.get('graph:published')) || []).slice(-30)) {
        const o = await graph.getObjectByExternalId({ objectType: 'atlassian:document', externalId: id, connectionId });
        const pr = [o?.object?.permissions].flat().flatMap(p => p?.accessControls || []).flatMap(a => a?.principals || []);
        const has = uid => pr.some(p => Object.values(p).some(v => typeof v === 'string' && uid && v.includes(uid)));
        out.push({ id, name: o?.object?.displayName, principals: pr.length, principalShape: pr[0] ? Object.fromEntries(Object.entries(pr[0]).map(([k, v]) => [k, v === null ? 'null' : typeof v === 'string' ? `string(${v.length})` : typeof v])) : null,
          userA: has(tu.userA), userB: has(tu.userB), everyone: pr.some(p => p.type === 'EVERYONE'), error: o?.success ? undefined : o?.error });
      }
      return json(200, out);
    }
    if (op === 'permsetup') {
      // Two labelled SYNTHETIC test issues for the permission test: R (private space FLPTS) blocks P (open space CLSD).
      const J = async (path, body, method = 'POST') => { const r = await api.asApp().requestJira(path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; };
      const proj = async key => (await J(route`/rest/api/3/project/${key}?expand=lead`, null, 'GET'));
      const priv = await proj('FLPTS');
      const pub = await proj('CLSD');
      if (priv.status !== 200) return json(200, { step: 'read FLPTS as app', status: priv.status, body: priv.body });
      const userA = priv.body.lead?.accountId;
      const typeOf = async pid => ((await J(route`/rest/api/3/issue/createmeta/${pid}/issuetypes`, null, 'GET')).body?.issueTypes || []).find(t => !t.subtask)?.id;
      const mk = async (project, summary, due) => J(route`/rest/api/3/issue`, { fields: { project: { id: project.id }, issuetype: { id: await typeOf(project.id) }, summary, labels: ['fault-line-permission-test', 'synthetic'], duedate: due, assignee: { accountId: userA } } });
      const d = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
      const R = await mk(priv.body, '[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it', d(7));
      const P = await mk(pub.body, '[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one', d(10));
      const link = R.body?.key && P.body?.key ? await J(route`/rest/api/3/issueLink`, { type: { name: 'Blocks' }, outwardIssue: { key: R.body.key }, inwardIssue: { key: P.body.key } }) : null;
      // user B: a human who can browse P but not R, and is not user A.
      const who = async key => ((await J(route`/rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&issueKey=${key}&maxResults=1000`, null, 'GET')).body || []).filter(u => u.accountType === 'atlassian').map(u => u.accountId);
      const canR = new Set(await who(R.body.key));
      const canP = await who(P.body.key);
      const candidatesB = canP.filter(id => !canR.has(id) && id !== userA);
      await kvs.set('test:users', { userA, userB: candidatesB[0] || null, restricted: R.body.key, public: P.body.key });
      return json(200, { restricted: { status: R.status, key: R.body?.key, errors: R.body?.errors }, public: { status: P.status, key: P.body?.key, errors: P.body?.errors }, link: link && { status: link.status },
        humansWhoCanBrowseRestricted: canR.size, userAIsAmongThem: canR.has(userA), humansWhoCanBrowsePublic: canP.length, candidatesForUserB: candidatesB.length });
    }
    if (op === 'permprobe') {
      // Can the app check what ANOTHER user may browse? People are reported by index only (real names stay out of logs).
      const { _rawSnapshotForTests } = await import('./service.js');
      const { graph: g } = await _rawSnapshotForTests();
      const ids = g.workItems.map(w => w.id.replace(/^w-/, '')).map(Number);
      const out = { issues: ids.length, people: [] };
      for (const [i, p] of g.people.entries()) {
        const res = await api.asApp().requestJira(route`/rest/api/3/permissions/check`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ accountId: p.accountId, projectPermissions: [{ permissions: ['BROWSE_PROJECTS'], issues: ids }] }) });
        const body = await res.json().catch(() => null);
        const allowed = body?.projectPermissions?.[0]?.issues?.length;
        out.people.push({ person: i, status: res.status, canBrowse: allowed, error: res.ok ? undefined : JSON.stringify(body).slice(0, 200) });
      }
      const key = g.workItems[0]?.key;
      const u = await api.asApp().requestJira(route`/rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&issueKey=${key}&maxResults=1000`);
      const ub = await u.json().catch(() => null);
      out.usersWhoCanBrowseFirstIssue = { status: u.status, count: Array.isArray(ub) ? ub.length : null, humans: Array.isArray(ub) ? ub.filter(x => x.accountType === 'atlassian').length : null };
      const projects = await api.asApp().requestJira(route`/rest/api/3/project/search?maxResults=100&expand=permissions`);
      const pb = await projects.json().catch(() => null);
      out.projects = { status: projects.status, count: pb?.values?.length, private: (pb?.values || []).filter(x => x.isPrivate).length };
      return json(200, out);
    }
    return json(400, { error: 'unknown op', ops: ['s5', 's8', 's8c', 's4write', 's4readApp', 'scan', 'act', 'deleteFindings', 'findingStatus'] });
  } catch (e) {
    return json(500, { error: String(e?.stack || e).slice(0, 1500) });
  }
}
