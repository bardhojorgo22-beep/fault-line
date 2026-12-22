// Graph data model: entities, edge types, validation, and a read-only index for fast traversal.
//
// Graph = {
//   meta:      { version: 1, source: 'synthetic' | 'live', label, asOf: 'YYYY-MM-DD', seed? },
//   people:    [{ id, name, teamId: string|null, vendorId: string|null, title? }],
//   teams:     [{ id, name }],
//   vendors:   [{ id, name }],
//   workItems: [{ id, key, title, project, priority, status: 'todo'|'in_progress'|'done', dueDate: 'YYYY-MM-DD'|null, remainingDays }],
//   docs:      [{ id, title, space }],
//   edges:     [{ id, type, from, to, weight }]   weight = how many times (e.g. number of comments); default 1
// }

export const EDGE_TYPES = Object.freeze({
  // person -> work: contributions
  assignee: { from: 'person', to: 'work', category: 'contribution' },
  reporter: { from: 'person', to: 'work', category: 'contribution' },
  commenter: { from: 'person', to: 'work', category: 'contribution' },
  // person -> doc: contributions
  author: { from: 'person', to: 'doc', category: 'contribution' },
  editor: { from: 'person', to: 'doc', category: 'contribution' },
  // work -> work: dependencies. blocks: `from` must finish before `to`. depends_on: `from` needs `to`.
  blocks: { from: 'work', to: 'work', category: 'dependency' },
  depends_on: { from: 'work', to: 'work', category: 'dependency' },
  // person -> work: has worked on it without holding it. Never counts as a contributor (so it cannot hide that one
  // person holds the item); it only makes that person a backup candidate. Used for repositories.
  touched: { from: 'person', to: 'work', category: 'familiarity' },
  // work -> work: related (no timing effect; used to find backups)
  relates: { from: 'work', to: 'work', category: 'related' },
  // work -> doc: the work relies on the knowledge in the doc
  linked: { from: 'work', to: 'doc', category: 'knowledge' },
});

export const STATUSES = Object.freeze(['todo', 'in_progress', 'done']);

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Whole days from `asOf` to `date` (both 'YYYY-MM-DD', UTC). Null-safe. */
export function daysBetween(asOf, date) {
  if (!date) return null;
  const a = Date.UTC(+asOf.slice(0, 4), +asOf.slice(5, 7) - 1, +asOf.slice(8, 10));
  const b = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

/** Returns { ok, errors[] }. Never throws. */
export function validateGraph(graph) {
  const errors = [];
  const kinds = new Map();
  const add = (id, kind) => {
    if (typeof id !== 'string' || !id) errors.push(`${kind} without a string id`);
    else if (kinds.has(id)) errors.push(`duplicate id ${id}`);
    else kinds.set(id, kind);
  };
  if (!graph || typeof graph !== 'object') return { ok: false, errors: ['graph is not an object'] };
  if (!graph.meta || !DATE_RE.test(graph.meta.asOf || '')) errors.push('meta.asOf must be YYYY-MM-DD');
  for (const p of graph.people || []) add(p.id, 'person');
  for (const w of graph.workItems || []) {
    add(w.id, 'work');
    if (!STATUSES.includes(w.status)) errors.push(`work ${w.id}: bad status ${w.status}`);
    if (w.dueDate != null && !DATE_RE.test(w.dueDate)) errors.push(`work ${w.id}: bad dueDate ${w.dueDate}`);
    if (!(Number.isFinite(w.remainingDays) && w.remainingDays >= 0)) errors.push(`work ${w.id}: remainingDays must be >= 0`);
  }
  for (const d of graph.docs || []) add(d.id, 'doc');
  const teamIds = new Set((graph.teams || []).map(t => t.id));
  const vendorIds = new Set((graph.vendors || []).map(v => v.id));
  for (const p of graph.people || []) {
    if (p.teamId != null && !teamIds.has(p.teamId)) errors.push(`person ${p.id}: unknown team ${p.teamId}`);
    if (p.vendorId != null && !vendorIds.has(p.vendorId)) errors.push(`person ${p.id}: unknown vendor ${p.vendorId}`);
  }
  const edgeIds = new Set();
  for (const e of graph.edges || []) {
    if (edgeIds.has(e.id)) errors.push(`duplicate edge id ${e.id}`);
    edgeIds.add(e.id);
    const t = EDGE_TYPES[e.type];
    if (!t) { errors.push(`edge ${e.id}: unknown type ${e.type}`); continue; }
    if (kinds.get(e.from) !== t.from) errors.push(`edge ${e.id} (${e.type}): from ${e.from} must be a ${t.from}`);
    if (kinds.get(e.to) !== t.to) errors.push(`edge ${e.id} (${e.type}): to ${e.to} must be a ${t.to}`);
    if (e.from === e.to) errors.push(`edge ${e.id}: self-loop`);
    if (e.weight != null && !(Number.isFinite(e.weight) && e.weight > 0)) errors.push(`edge ${e.id}: weight must be > 0`);
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Build a read-only index. Every list in it is sorted by id so all traversals are deterministic.
 * contributors: itemId -> [{ personId, score, edges }] sorted by score desc, then personId.
 */
export function indexGraph(graph, cfg) {
  const v = validateGraph(graph);
  if (!v.ok) throw new Error(`Invalid graph:\n  ${v.errors.slice(0, 20).join('\n  ')}`);
  const people = new Map([...graph.people].sort(byId).map(p => [p.id, p]));
  const work = new Map([...graph.workItems].sort(byId).map(w => [w.id, w]));
  const docs = new Map([...graph.docs].sort(byId).map(d => [d.id, d]));
  const edges = [...graph.edges].sort(byId);
  const edgeById = new Map(edges.map(e => [e.id, e]));

  const contribRaw = new Map(); // item -> person -> {score, edges}
  const downstream = new Map(); // work -> [{ id, edge }]
  const upstream = new Map();
  const related = new Map(); // work -> [{ id, edge }]
  const docsOfWork = new Map(); // work -> [{ id, edge }]
  const workOfDoc = new Map(); // doc -> [{ id, edge }]
  const familiar = new Map(); // work -> [{ id: personId, edge }]
  const push = (m, k, val) => { if (!m.has(k)) m.set(k, []); m.get(k).push(val); };

  for (const e of edges) {
    const t = EDGE_TYPES[e.type];
    if (t.category === 'contribution') {
      if (!contribRaw.has(e.to)) contribRaw.set(e.to, new Map());
      const m = contribRaw.get(e.to);
      if (!m.has(e.from)) m.set(e.from, { score: 0, edges: [] });
      const c = m.get(e.from);
      c.score += (cfg.contributionWeights[e.type] ?? 0) * (e.weight ?? 1);
      c.edges.push(e);
    } else if (t.category === 'dependency') {
      const [up, down] = e.type === 'blocks' ? [e.from, e.to] : [e.to, e.from];
      push(downstream, up, { id: down, edge: e });
      push(upstream, down, { id: up, edge: e });
    } else if (t.category === 'familiarity') {
      push(familiar, e.to, { id: e.from, edge: e });
    } else if (t.category === 'related') {
      push(related, e.from, { id: e.to, edge: e });
      push(related, e.to, { id: e.from, edge: e });
    } else if (t.category === 'knowledge') {
      push(docsOfWork, e.from, { id: e.to, edge: e });
      push(workOfDoc, e.to, { id: e.from, edge: e });
    }
  }
  const contributors = new Map();
  for (const id of [...work.keys(), ...docs.keys()]) {
    const m = contribRaw.get(id) || new Map();
    const list = [...m.entries()]
      .map(([personId, c]) => ({ personId, score: c.score, edges: c.edges }))
      .filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score || (a.personId < b.personId ? -1 : 1));
    contributors.set(id, list);
  }
  const sortAdj = m => { for (const l of m.values()) l.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.edge.id < b.edge.id ? -1 : 1)); };
  [downstream, upstream, related, docsOfWork, workOfDoc, familiar].forEach(sortAdj);
  const empty = Object.freeze([]);
  return Object.freeze({
    graph, cfg, people, work, docs, edgeById,
    teams: new Map([...(graph.teams || [])].sort(byId).map(t => [t.id, t])),
    vendors: new Map([...(graph.vendors || [])].sort(byId).map(x => [x.id, x])),
    contributorsOf: id => contributors.get(id) || empty,
    downstreamOf: id => downstream.get(id) || empty,
    upstreamOf: id => upstream.get(id) || empty,
    relatedOf: id => related.get(id) || empty,
    docsOfWork: id => docsOfWork.get(id) || empty,
    workOfDoc: id => workOfDoc.get(id) || empty,
    familiarOf: id => familiar.get(id) || empty,
    kindOf: id => (people.has(id) ? 'person' : work.has(id) ? 'work' : docs.has(id) ? 'doc' : null),
    nameOf: id => people.get(id)?.name ?? work.get(id)?.key ?? docs.get(id)?.title ?? id,
  });
}
