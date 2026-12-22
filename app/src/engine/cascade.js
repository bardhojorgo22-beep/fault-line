// Cascade simulation: remove a person, a team or a vendor and see what stalls, what slips, and why.
// HEURISTIC model; every assumption is in config.js. Every affected node carries reasons[]:
// each reason has `path` (node ids, starting at the affected node and ENDING AT A REMOVED PERSON)
// and `edges` (edges[i] connects path[i] and path[i+1]).
import { resolveConfig } from './config.js';
import { indexGraph, daysBetween } from './model.js';
import { itemKnowledge, backupCandidates, strongestEdge, computeCriticality, resilience } from './metrics.js';
import { addDays } from './seed.js';

const STALLED = Infinity;
const MAX_REASONS = 5;
const round1 = x => Math.round(x * 10) / 10;

/** Resolve a scenario to the set of removed person ids. */
export function resolveScenario(graph, remove) {
  if (!remove || !remove.type || !remove.id) throw new Error('remove must be { type: "person"|"team"|"vendor", id }');
  const { type, id } = remove;
  let removed;
  let label;
  if (type === 'person') {
    const p = graph.people.find(x => x.id === id);
    if (!p) throw new Error(`Unknown person ${id}`);
    removed = [p.id];
    label = p.name;
  } else if (type === 'team') {
    const t = (graph.teams || []).find(x => x.id === id);
    if (!t) throw new Error(`Unknown team ${id}`);
    removed = graph.people.filter(p => p.teamId === id).map(p => p.id);
    label = `team ${t.name}`;
  } else if (type === 'vendor') {
    const v = (graph.vendors || []).find(x => x.id === id);
    if (!v) throw new Error(`Unknown vendor ${id}`);
    removed = graph.people.filter(p => p.vendorId === id).map(p => p.id);
    label = `vendor ${v.name}`;
  } else throw new Error(`Unknown scenario type ${type}`);
  return { type, id, label, removed: removed.sort() };
}

/** The same graph without the removed people's contribution edges (used for "resilience after"). */
export function withoutPeople(graph, removedSet) {
  return { ...graph, edges: graph.edges.filter(e => !removedSet.has(e.from)) };
}

export function simulate(graph, { remove, config } = {}) {
  const cfg = resolveConfig(config);
  const idx = indexGraph(graph, cfg);
  const scenario = resolveScenario(graph, remove);
  const removed = new Set(scenario.removed);
  const crit = computeCriticality(idx);
  const name = id => idx.nameOf(id);
  const isOpen = id => idx.work.get(id)?.status !== 'done';

  // --- 1. Direct knowledge loss on every item a removed person contributed to.
  const loss = new Map(); // itemId -> { state, delay, reason, backups, lostShare }
  for (const id of [...idx.work.keys(), ...idx.docs.keys()]) {
    const cs = idx.contributorsOf(id);
    const gone = cs.filter(c => removed.has(c.personId));
    if (!gone.length) continue;
    const isWork = idx.kindOf(id) === 'work';
    if (isWork && !isOpen(id)) continue; // finished work cannot slip
    const total = cs.reduce((s, c) => s + c.score, 0);
    const lostShare = gone.reduce((s, c) => s + c.score, 0) / total;
    const holder = gone[0]; // strongest removed contributor
    const hEdge = strongestEdge(idx, holder);
    // A graph may rename its edge types in reason text (a repository says "committer", not "assignee").
    const vocab = graph.meta.vocab || {};
    const roles = [...new Set(holder.edges.map(e => vocab[e.type] ?? e.type))].join(', ');
    const base = { path: [id, holder.personId], edges: [hEdge.id] };
    if (gone.length === cs.length) {
      const backups = backupCandidates(idx, id, removed);
      if (isWork) {
        const delay = backups.length ? cfg.rampUpDays : STALLED;
        loss.set(id, {
          state: backups.length ? 'delayed' : 'stalled', delay, backups, lostShare,
          reason: {
            kind: backups.length ? 'ramp-up' : 'sole-holder', days: delay, ...base,
            text: backups.length
              ? `${name(holder.personId)} was the only contributor (${roles}); a backup needs ${cfg.rampUpDays} days to ramp up`
              : `${name(holder.personId)} was the only contributor (${roles}) and nobody nearby can cover: stalls on day 0`,
          },
        });
      } else {
        loss.set(id, {
          state: 'orphaned-doc', delay: 0, backups, lostShare,
          reason: { kind: 'doc-orphaned', days: 0, ...base, text: `${name(holder.personId)} was the only author/editor of "${name(id)}"` },
        });
      }
    } else {
      const delay = isWork ? Math.round(cfg.knowledgeLossDays * lostShare) : 0;
      loss.set(id, {
        state: 'weakened', delay, backups: [], lostShare,
        reason: { kind: 'knowledge-loss', days: delay, ...base, text: `${name(holder.personId)} held ${Math.round(lostShare * 100)}% of the knowledge (${roles}); others remain` },
      });
    }
  }

  // --- 2. Own delay of each open work item: its own loss and orphaned docs it relies on.
  const delay = new Map(); // workId -> days (Infinity = stalled)
  const reasons = new Map(); // workId -> [reason...], reasons[0] determines the delay
  const addReason = (id, r) => {
    if (!reasons.has(id)) reasons.set(id, []);
    reasons.get(id).push(r);
  };
  for (const [id, l] of loss) if (idx.kindOf(id) === 'work') addReason(id, l.reason);
  for (const [docId, l] of loss) {
    if (l.state !== 'orphaned-doc') continue;
    const days = l.backups.length ? cfg.docRampUpDays : cfg.docLossDays;
    for (const { id: wId, edge } of idx.workOfDoc(docId)) {
      if (!isOpen(wId)) continue;
      addReason(wId, {
        kind: 'doc-loss', days, path: [wId, ...l.reason.path], edges: [edge.id, ...l.reason.edges],
        text: `relies on "${name(docId)}", whose only author is gone (${l.backups.length ? `backup reads in ${days} days` : `no backup: ${days} days lost`})`,
      });
    }
  }
  const sortReasons = list => list.sort((a, b) => b.days - a.days || a.path.length - b.path.length || (a.edges.join() < b.edges.join() ? -1 : 1));
  for (const [id, list] of reasons) {
    sortReasons(list);
    delay.set(id, list[0].days);
  }

  // --- 3. Propagate along dependency edges: downstream delay = max(own, upstream delay - slack).
  const queue = [...delay.keys()].filter(id => delay.get(id) > 0).sort();
  while (queue.length) {
    const up = queue.shift();
    const upDelay = delay.get(up);
    const upReason = reasons.get(up)[0];
    for (const { id: down, edge } of idx.downstreamOf(up)) {
      if (!isOpen(down)) continue;
      // A stall normally blocks what depends on it. With stallSpreadDays > 0 it only slows it down by that many days
      // (used for repositories: code that imports an unmaintained file is slowed, not stopped).
      const cand = upDelay === STALLED ? (cfg.stallSpreadDays > 0 ? cfg.stallSpreadDays : STALLED) : Math.max(0, upDelay - cfg.dependencySlackDays);
      if (cand <= 0 || cand <= (delay.get(down) ?? 0)) continue;
      delay.set(down, cand);
      const r = {
        kind: 'blocked-by', days: cand, path: [down, ...upReason.path], edges: [edge.id, ...upReason.edges],
        text: `${edge.type === 'blocks' ? 'blocked by' : 'depends on'} ${name(up)}, which ${upDelay === STALLED ? 'is stalled' : `slips ${upDelay} days`}`,
      };
      const list = (reasons.get(down) || []).filter(x => !(x.kind === 'blocked-by' && x.path[1] === up));
      list.unshift(r);
      reasons.set(down, list);
      queue.push(down);
    }
  }

  // --- 4. Schedule impact and result rows.
  const asOf = graph.meta.asOf;
  const affected = [];
  const ids = new Set([...loss.keys(), ...reasons.keys()]);
  for (const id of [...ids].sort()) {
    const kind = idx.kindOf(id);
    const l = loss.get(id);
    const rs = reasons.get(id) || (l ? [l.reason] : []);
    const row = {
      id, kind, name: name(id), criticality: round1(crit.get(id).score),
      reasons: rs.slice(0, MAX_REASONS), backups: (l?.backups || []).map(b => ({ personId: b.personId, name: name(b.personId), score: b.score, via: b.via.slice(0, 3) })),
    };
    if (kind === 'work') {
      const w = idx.work.get(id);
      const d = delay.get(id) ?? 0;
      row.title = w.title;
      row.state = d === STALLED ? 'stalled' : d > 0 ? 'delayed' : 'weakened';
      row.delayDays = d === STALLED ? null : d;
      row.stalledFromDay = d === STALLED ? 0 : null;
      row.dueDate = w.dueDate;
      const toDue = daysBetween(asOf, w.dueDate);
      row.baselineLate = toDue != null && w.remainingDays > toDue;
      row.atRisk = toDue != null && d > 0 && (d === STALLED || w.remainingDays + d > toDue) && !row.baselineLate;
      row.slipDate = row.atRisk ? w.dueDate : null;
      row.slipsOnDay = row.atRisk ? Math.max(0, toDue) : null;
      row.lateByDays = row.atRisk ? (d === STALLED ? null : w.remainingDays + d - toDue) : null;
      row.projectedFinish = d === STALLED ? null : addDays(asOf, w.remainingDays + d);
      // Every person who ever worked on it (assignee, reporter, commenter) is among the unavailable.
      row.noOtherContributor = !!l && l.state !== 'weakened';
    } else {
      row.title = idx.docs.get(id).title;
      row.state = l.state;
    }
    affected.push(row);
  }
  const rank = { stalled: 0, delayed: 1, 'orphaned-doc': 2, weakened: 3 };
  affected.sort((a, b) => rank[a.state] - rank[b.state] || Number(b.atRisk || 0) - Number(a.atRisk || 0) || b.criticality - a.criticality || (a.id < b.id ? -1 : 1));

  // --- 5. Scores.
  let impNum = 0;
  let impDen = 0;
  for (const w of idx.work.values()) {
    const c = crit.get(w.id).score;
    if (c <= 0) continue;
    const d = delay.get(w.id) ?? 0;
    impNum += c * (d === STALLED ? 1 : Math.min(1, d / cfg.horizonDays));
    impDen += c;
  }
  const before = resilience(idx, crit);
  const afterIdx = indexGraph(withoutPeople(graph, removed), cfg);
  const after = resilience(afterIdx, computeCriticality(afterIdx));
  const count = s => affected.filter(a => a.state === s).length;

  return {
    meta: {
      heuristic: true,
      source: graph.meta.source,
      label: graph.meta.label ?? null,
      asOf,
      scenario: { type: scenario.type, id: scenario.id, label: scenario.label, removedPeople: scenario.removed.map(p => ({ id: p, name: name(p) })) },
      config: cfg,
    },
    summary: {
      stalled: count('stalled'),
      delayed: count('delayed'),
      atRisk: affected.filter(a => a.atRisk).length,
      // The earliest due date that is missed (ISO date), or null.
      firstMissedDue: affected.filter(a => a.atRisk && a.dueDate).map(a => a.dueDate).sort()[0] ?? null,
      // Stalled or delayed work items that nobody else (no other assignee, reporter or commenter) has worked on.
      noOtherContributor: affected.filter(a => a.noOtherContributor && (a.state === 'stalled' || a.state === 'delayed')).length,
      weakened: count('weakened'),
      orphanedDocs: count('orphaned-doc'),
      impactScore: impDen ? round1((100 * impNum) / impDen) : 0,
      resilienceBefore: before.score,
      resilienceAfter: after.score,
    },
    affected,
  };
}

/** Run the cascade for every person and rank by impact. */
export function rankPeople(graph, { config } = {}) {
  return graph.people
    .map(p => {
      const r = simulate(graph, { remove: { type: 'person', id: p.id }, config });
      return { personId: p.id, name: p.name, ...r.summary };
    })
    .sort((a, b) => b.impactScore - a.impactScore || (a.personId < b.personId ? -1 : 1));
}

/** JSON-safe (no Infinity). */
export function toJSON(result) {
  return JSON.parse(JSON.stringify(result, (k, v) => (v === Infinity ? 'stalled' : v)));
}

export { itemKnowledge };
