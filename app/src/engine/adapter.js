// Live adapter: builds the engine's Graph from real Jira + Confluence REST responses.
// PURE transform (no fetching here): the Forge resolver fetches with the S5-verified scopes and
// endpoints, then passes the raw JSON in. That keeps this file testable with fixtures in plain Node.
//
// Input shape (all optional except issues and asOf):
// {
//   asOf: 'YYYY-MM-DD',
//   issues: [Jira /rest/api/3/search/jql issue with fields: summary,status,priority,duedate,assignee,reporter,
//            issuelinks,comment,project,timetracking],
//   remoteLinks: { [issueId]: [Jira /rest/api/3/issue/{id}/remotelink entries] },
//   pages: [Confluence v2 page: { id, title, spaceId, authorId, version: { authorId } }],
//   pageVersions: { [pageId]: [v2 version: { authorId }] },
//   pageComments: { [pageId]: [v2 footer comment: { version: { authorId } }] },
//   spaces: [Confluence v2 space: { id, key, name }],
//   pageProps: { [pageId]: Fault Line synthetic page property (SYN_PROP) }   // seeded demo pages only
//   users: { [accountId]: displayName }   // optional extra names (e.g. Confluence-only users)
//   teams: [{ id, name, members: [accountId] }] // optional, e.g. from Teamwork Graph; one team per person (first wins)
// }

import { syntheticOf, SYN_PROP } from './seedplan.js';

const STATUS = { new: 'todo', indeterminate: 'in_progress', done: 'done' };

function pageIdFromRemoteLink(rl) {
  const g = rl?.globalId || '';
  const m = /pageId=(\d+)/.exec(g) || /\/pages\/(\d+)/.exec(rl?.object?.url || '');
  return m ? m[1] : null;
}

/** Return a copy of a live graph with Teamwork Graph teams applied (people keep an existing team, e.g. synthetic). */
export function withTeams(graph, teams) {
  const people = graph.people.map(p => ({ ...p }));
  const byAccount = new Map(people.filter(p => p.accountId).map(p => [p.accountId, p]));
  const keep = (graph.teams || []).filter(t => !t.id.startsWith('t-twg-'));
  const added = [];
  for (const p of people) if (p.teamId?.startsWith('t-twg-')) p.teamId = null;
  for (const t of teams || []) {
    const tid = `t-twg-${t.id}`;
    let n = 0;
    for (const m of t.members || []) { const p = byAccount.get(m); if (p && !p.teamId) { p.teamId = tid; n++; } }
    if (n) added.push({ id: tid, name: t.name });
  }
  return { ...graph, people, teams: [...keep, ...added].sort((a, b) => (a.id < b.id ? -1 : 1)) };
}

export function fromAtlassian(input, { defaultRemainingDays = 3 } = {}) {
  if (!input || !Array.isArray(input.issues)) throw new Error('fromAtlassian: input.issues must be an array');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.asOf || '')) throw new Error('fromAtlassian: input.asOf must be YYYY-MM-DD');

  const people = new Map(); // accountId -> person
  const person = (user, fallbackName) => {
    const accountId = typeof user === 'string' ? user : user?.accountId;
    if (!accountId) return null;
    // Apps and bots (accountType "app", e.g. an automation that created the issue) hold no knowledge: never count them.
    if (typeof user === 'object' && user.accountType && user.accountType !== 'atlassian' && user.accountType !== 'customer') return null;
    if (input.appAccountIds?.includes(accountId)) return null;
    const id = `p-${accountId}`;
    if (!people.has(id)) people.set(id, { id, name: (typeof user === 'object' && user.displayName) || input.users?.[accountId] || fallbackName || 'Unknown user', teamId: null, vendorId: null, accountId });
    else if (typeof user === 'object' && user.displayName && people.get(id).name === 'Unknown user') people.get(id).name = user.displayName;
    return id;
  };

  // SYNTHETIC demo people (from Fault Line's seeded issues/pages): no account id, so never linked to a profile.
  const synTeams = new Map();
  const synVendors = new Map();
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const synPerson = c => {
    const id = `p-syn-${slug(c.id)}`;
    if (!people.has(id)) {
      const teamId = c.team ? `t-syn-${slug(c.team)}` : null;
      const vendorId = c.vendor ? `v-syn-${slug(c.vendor)}` : null;
      if (teamId) synTeams.set(teamId, c.team);
      if (vendorId) synVendors.set(vendorId, c.vendor);
      people.set(id, { id, name: c.name, teamId, vendorId, synthetic: true, ...(c.title ? { title: c.title } : {}) });
    }
    return id;
  };
  let syntheticItems = 0;

  const edges = [];
  const seen = new Map(); // type|from|to -> edge
  const edge = (type, from, to, weight = 1) => {
    if (!from || !to || from === to) return;
    const k = `${type}|${from}|${to}`;
    if (seen.has(k)) { seen.get(k).weight += weight; return; }
    const e = { id: '', type, from, to, weight };
    seen.set(k, e);
    edges.push(e);
  };

  const workItems = [];
  const issueIds = new Set(input.issues.map(i => String(i.id)));
  for (const is of input.issues) {
    const f = is.fields || {};
    const id = `w-${is.id}`;
    const status = STATUS[f.status?.statusCategory?.key] || 'todo';
    const secs = f.timetracking?.remainingEstimateSeconds;
    const syn = syntheticOf(f.labels, is.properties?.[SYN_PROP]);
    if (syn) {
      // Seeded demo issue: the simulated owners/status/estimate come from its property (the real assignee is
      // whoever pressed "Load demo data", and the workflow may not have a matching status).
      syntheticItems++;
      const st = ['todo', 'in_progress', 'done'].includes(syn.status) ? syn.status : status;
      workItems.push({
        id, key: is.key, title: f.summary || is.key, project: f.project?.key || is.key.split('-')[0],
        priority: syn.priority || f.priority?.name || 'Medium', status: st,
        dueDate: f.duedate || syn.dueDate || null,
        remainingDays: st === 'done' ? 0 : Number.isFinite(syn.remainingDays) ? syn.remainingDays : defaultRemainingDays,
        estimated: Number.isFinite(syn.remainingDays), synthetic: true,
      });
      for (const c of syn.contributors) edge(c.role === 'assignee' || c.role === 'reporter' ? c.role : 'commenter', synPerson(c), id, c.role === 'commenter' ? (c.weight || 1) : 1);
    } else {
      workItems.push({
        id, key: is.key, title: f.summary || is.key, project: f.project?.key || is.key.split('-')[0],
        priority: f.priority?.name || 'Medium', status,
        dueDate: f.duedate || null,
        remainingDays: status === 'done' ? 0 : Number.isFinite(secs) ? Math.max(0, Math.ceil(secs / 28800)) : defaultRemainingDays,
        estimated: Number.isFinite(secs),
      });
      edge('assignee', person(f.assignee), id);
      edge('reporter', person(f.reporter), id);
      for (const c of f.comment?.comments || []) edge('commenter', person(c.author), id);
    }
    for (const l of f.issuelinks || []) {
      const t = (l.type?.name || '').toLowerCase();
      const other = l.outwardIssue || l.inwardIssue;
      if (!other || !issueIds.has(String(other.id))) continue; // only links inside the fetched set
      const oid = `w-${other.id}`;
      if (t === 'blocks') {
        // outwardIssue: this issue blocks it. inwardIssue: it blocks this issue.
        if (l.outwardIssue) edge('blocks', id, oid); else edge('blocks', oid, id);
      } else if (t === 'dependency' || t === 'depends') {
        if (l.outwardIssue) edge('depends_on', id, oid); else edge('depends_on', oid, id);
      } else if (id < oid) edge('relates', id, oid); // undirected; keep one copy
      else edge('relates', oid, id);
    }
  }

  const spaceKey = new Map((input.spaces || []).map(s => [String(s.id), s.key || s.name || String(s.id)]));
  const docs = [];
  const pageIds = new Set();
  for (const p of input.pages || []) {
    const id = `d-${p.id}`;
    pageIds.add(String(p.id));
    docs.push({ id, title: p.title || `Page ${p.id}`, space: spaceKey.get(String(p.spaceId)) || String(p.spaceId || '') });
    const synP = input.pageProps?.[p.id] && input.pageProps[p.id].v === 1 && Array.isArray(input.pageProps[p.id].contributors) ? input.pageProps[p.id] : null;
    if (synP) {
      syntheticItems++;
      docs.at(-1).synthetic = true;
      for (const c of synP.contributors) edge(c.role === 'author' ? 'author' : 'editor', synPerson(c), id, c.weight || 1);
      continue;
    }
    edge('author', person(p.authorId), id);
    for (const v of input.pageVersions?.[p.id] || []) {
      const a = v.authorId;
      if (a && a !== p.authorId) edge('editor', person(a), id);
    }
    if (!(input.pageVersions?.[p.id]) && p.version?.authorId && p.version.authorId !== p.authorId) edge('editor', person(p.version.authorId), id);
    for (const c of input.pageComments?.[p.id] || []) edge('editor', person(c.version?.authorId || c.authorId), id);
  }
  for (const [issueId, links] of Object.entries(input.remoteLinks || {})) {
    for (const rl of links) {
      const pid = pageIdFromRemoteLink(rl);
      if (pid && pageIds.has(pid) && issueIds.has(String(issueId))) edge('linked', `w-${issueId}`, `d-${pid}`);
    }
  }

  const teams = [];
  for (const t of input.teams || []) {
    const tid = `t-${t.id}`;
    teams.push({ id: tid, name: t.name });
    for (const m of t.members || []) {
      const pid = `p-${m}`;
      if (people.has(pid) && !people.get(pid).teamId) people.get(pid).teamId = tid;
    }
  }

  for (const [tid, name] of synTeams) teams.push({ id: tid, name: `${name} (synthetic)` });
  const vendors = [...synVendors].map(([vid, name]) => ({ id: vid, name }));

  // Deterministic edge ids: sort by (type, from, to).
  edges.sort((a, b) => (a.type + a.from + a.to < b.type + b.from + b.to ? -1 : 1));
  edges.forEach((e, i) => { e.id = `e${String(i + 1).padStart(5, '0')}`; });
  const byId = (a, b) => (a.id < b.id ? -1 : 1);
  return {
    meta: { version: 1, source: 'live', asOf: input.asOf, syntheticItems,
      label: syntheticItems ? 'Live data from this site (read-only). It includes SYNTHETIC demo issues/pages created by "Load demo data"; the people named in them are fictional.' : 'Live data from this site (read-only).' },
    people: [...people.values()].sort(byId),
    teams: teams.sort(byId),
    vendors: vendors.sort(byId),
    workItems: workItems.sort(byId),
    docs: docs.sort(byId),
    edges,
  };
}
