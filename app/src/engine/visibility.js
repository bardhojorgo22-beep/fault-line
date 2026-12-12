// Permission filtering. PURE: the caller supplies which work items and pages a user may see.
// Rule: an answer is computed ONLY on the sub-graph the asking user can see. Hidden items do not exist for them:
// they never appear in results, reason chains, backup lists or counts. (This can understate risk that runs through
// items the user cannot see. That is the price of never leaking, and the UI says so.)

/**
 * @param graph  engine graph
 * @param vis    { work: Set<workId>, docs: Set<docId> }  items the user may see (missing set = none)
 * @returns a new graph with only visible work and docs, edges between kept nodes, and people who touch a kept item
 */
export function visibleSubgraph(graph, vis) {
  const work = vis?.work instanceof Set ? vis.work : new Set();
  const docs = vis?.docs instanceof Set ? vis.docs : new Set();
  const keepItem = id => work.has(id) || docs.has(id);
  const workItems = graph.workItems.filter(w => work.has(w.id));
  const docList = graph.docs.filter(d => docs.has(d.id));
  const personIds = new Set(graph.people.map(p => p.id));
  const edges = graph.edges.filter(e => keepItem(e.to) && (personIds.has(e.from) || keepItem(e.from)));
  const touching = new Set(edges.filter(e => personIds.has(e.from)).map(e => e.from));
  const people = graph.people.filter(p => touching.has(p.id));
  const teamIds = new Set(people.map(p => p.teamId).filter(Boolean));
  const vendorIds = new Set(people.map(p => p.vendorId).filter(Boolean));
  return {
    ...graph,
    meta: { ...graph.meta, filtered: true, visibleWork: workItems.length, visibleDocs: docList.length },
    people,
    teams: (graph.teams || []).filter(t => teamIds.has(t.id)),
    vendors: (graph.vendors || []).filter(v => vendorIds.has(v.id)),
    workItems,
    docs: docList,
    edges,
  };
}

/**
 * Work items a given account may see, from per-issue access lists.
 * @param acl  { users: [accountId...], issues: { [workId]: number[] | 'unknown' } }  indexes into users
 * Items whose list is 'unknown' (could not be read completely) are hidden from everyone: fail closed.
 */
export function visibleWorkFor(acl, accountId) {
  const out = new Set();
  if (!acl || !accountId) return out;
  const idx = acl.users.indexOf(accountId);
  if (idx < 0) return out;
  for (const [workId, list] of Object.entries(acl.issues || {})) if (Array.isArray(list) && list.includes(idx)) out.add(workId);
  return out;
}

/**
 * Who may read a published finding about `row`: the intersection of the access lists of every work item
 * that the finding's text mentions (the item itself and every work item on its first reason chain).
 * Returns account ids. Empty array = nobody can safely read it, so it must not be published.
 */
export function findingAudience(acl, row, graph) {
  const workIds = new Set(graph.workItems.map(w => w.id));
  const mentioned = new Set([row.id, ...(row.reasons?.[0]?.path || []).filter(id => workIds.has(id))]);
  let audience = null;
  for (const id of mentioned) {
    const list = acl?.issues?.[id];
    if (!Array.isArray(list)) return [];
    const s = new Set(list);
    audience = audience === null ? s : new Set([...audience].filter(i => s.has(i)));
  }
  return [...(audience || [])].map(i => acl.users[i]).sort();
}
