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
//   users: { [accountId]: displayName }   // optional extra names (e.g. Confluence-only users)
//   teams: [{ id, name, members: [accountId] }] // optional, e.g. from Teamwork Graph; one team per person (first wins)
// }

const STATUS = { new: 'todo', indeterminate: 'in_progress', done: 'done' };

function pageIdFromRemoteLink(rl) {
  const g = rl?.globalId || '';
  const m = /pageId=(\d+)/.exec(g) || /\/pages\/(\d+)/.exec(rl?.object?.url || '');
  return m ? m[1] : null;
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

  // Deterministic edge ids: sort by (type, from, to).
  edges.sort((a, b) => (a.type + a.from + a.to < b.type + b.from + b.to ? -1 : 1));
  edges.forEach((e, i) => { e.id = `e${String(i + 1).padStart(5, '0')}`; });
  const byId = (a, b) => (a.id < b.id ? -1 : 1);
  return {
    meta: { version: 1, source: 'live', asOf: input.asOf, label: 'Live data from this site (read-only).' },
    people: [...people.values()].sort(byId),
    teams: teams.sort(byId),
    vendors: [],
    workItems: workItems.sort(byId),
    docs: docs.sort(byId),
    edges,
  };
}
