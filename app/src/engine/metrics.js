// Metrics over an indexed graph. All formulas are documented in README "Engine model".
import { daysBetween } from './model.js';

const round1 = x => Math.round(x * 10) / 10;

/** Knowledge concentration of one work item or doc. */
export function itemKnowledge(idx, id) {
  const cs = idx.contributorsOf(id);
  const total = cs.reduce((s, c) => s + c.score, 0);
  return {
    total,
    contributors: cs.length,
    topPersonId: cs[0]?.personId ?? null,
    concentration: total ? cs[0].score / total : 0, // top contributor's share, 0..1
    sole: cs.length === 1,
    unassigned: idx.kindOf(id) === 'work' && !cs.some(c => c.edges.some(e => e.type === 'assignee')),
  };
}

/**
 * Neighbours whose contributors might cover an item. Returns [{ id, edges: [edgeId...] }] where `edges`
 * is the path from the item to the neighbour.
 *  work: dependency neighbours (both directions), `relates` neighbours, linked docs.
 *  doc:  sibling docs (docs linked from the same work item).
 */
function neighbours(idx, id) {
  const out = [];
  if (idx.kindOf(id) === 'work') {
    for (const n of [...idx.upstreamOf(id), ...idx.downstreamOf(id), ...idx.relatedOf(id), ...idx.docsOfWork(id)]) out.push({ id: n.id, edges: [n.edge.id] });
  } else {
    for (const w of idx.workOfDoc(id)) {
      for (const d of idx.docsOfWork(w.id)) if (d.id !== id) out.push({ id: d.id, edges: [w.edge.id, d.edge.id] });
    }
  }
  return out;
}

/**
 * Backup candidates for an item: people outside `excluded` who touched neighbouring items.
 * score = sum of their contribution scores on those neighbours. Sorted by score desc, then id.
 * Each candidate carries `via`: the neighbour, the edges leading to it, and the person's strongest edge on it.
 */
export function backupCandidates(idx, id, excluded) {
  const acc = new Map();
  const away = personId => excluded.has(personId) || idx.people.get(personId)?.inactive === true;
  // People who have worked on the item itself (without holding it) come with the strongest claim.
  for (const f of idx.familiarOf(id)) {
    if (away(f.id)) continue;
    if (!acc.has(f.id)) acc.set(f.id, { personId: f.id, score: 0, via: [] });
    const a = acc.get(f.id);
    a.score += idx.cfg.familiarityWeight * (f.edge.weight ?? 1);
    a.via.push({ itemId: id, edges: [f.edge.id] });
  }
  for (const n of neighbours(idx, id)) {
    for (const c of idx.contributorsOf(n.id)) {
      if (away(c.personId)) continue;
      if (!acc.has(c.personId)) acc.set(c.personId, { personId: c.personId, score: 0, via: [] });
      const a = acc.get(c.personId);
      a.score += c.score;
      a.via.push({ itemId: n.id, edges: [...n.edges, strongestEdge(idx, c).id] });
    }
  }
  return [...acc.values()]
    .sort((a, b) => b.score - a.score || (a.personId < b.personId ? -1 : 1))
    .slice(0, idx.cfg.maxBackupCandidates);
}

/** The edge that contributes the most to a contributor's score (ties: lowest edge id). */
export function strongestEdge(idx, contributor) {
  const w = e => (idx.cfg.contributionWeights[e.type] ?? 0) * (e.weight ?? 1);
  return [...contributor.edges].sort((a, b) => w(b) - w(a) || (a.id < b.id ? -1 : 1))[0];
}

function openDependents(idx, id) {
  const seen = new Set([id]);
  const stack = [id];
  let n = 0;
  while (stack.length) {
    const cur = stack.pop();
    for (const d of idx.downstreamOf(cur)) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      if (idx.work.get(d.id).status === 'done') continue;
      n++;
      stack.push(d.id);
    }
  }
  return n;
}

/**
 * Criticality. Work (open): priority + urgency + downstreamWeight * min(cap, transitive open dependents). Done work: 0.
 * Doc: docCriticalityFactor * (max criticality of the open work linking to it).
 */
export function computeCriticality(idx) {
  const cfg = idx.cfg;
  const asOf = idx.graph.meta.asOf;
  const out = new Map();
  for (const w of idx.work.values()) {
    if (w.status === 'done') { out.set(w.id, { score: 0, priority: 0, urgency: 0, downstream: 0, dependents: 0 }); continue; }
    const priority = cfg.priorityWeights[w.priority] ?? cfg.defaultPriorityWeight;
    const d = daysBetween(asOf, w.dueDate);
    const urgency = d == null ? 0 : d <= cfg.urgency.soonDays ? cfg.urgency.soonBonus : d <= cfg.urgency.nearDays ? cfg.urgency.nearBonus : 0;
    const dependents = openDependents(idx, w.id);
    const downstream = cfg.downstreamWeight * Math.min(cfg.downstreamCap, dependents);
    out.set(w.id, { score: priority + urgency + downstream, priority, urgency, downstream, dependents });
  }
  for (const doc of idx.docs.values()) {
    let m = 0;
    for (const { id } of idx.workOfDoc(doc.id)) m = Math.max(m, out.get(id).score);
    out.set(doc.id, { score: cfg.docCriticalityFactor * m, fromWork: m });
  }
  return out;
}

/**
 * Fragility of one item, 0..1:
 *  no contributors                   -> soleNoBackup
 *  one contributor, no backup        -> soleNoBackup
 *  one contributor, backup candidate -> soleWithBackup
 *  otherwise concentration c above `concentrationStart` s -> concentrationMax * (c - s) / (1 - s), else 0
 */
export function fragility(idx, id) {
  const f = idx.cfg.fragility;
  const k = itemKnowledge(idx, id);
  if (k.contributors === 0) return { value: f.soleNoBackup, why: 'no contributors', knowledge: k, backups: [] };
  if (k.sole) {
    const backups = backupCandidates(idx, id, new Set([k.topPersonId]));
    return backups.length
      ? { value: f.soleWithBackup, why: 'single contributor, backup candidates exist', knowledge: k, backups }
      : { value: f.soleNoBackup, why: 'single contributor, no backup candidate', knowledge: k, backups };
  }
  const c = k.concentration;
  const value = c > f.concentrationStart ? f.concentrationMax * (c - f.concentrationStart) / (1 - f.concentrationStart) : 0;
  return { value, why: `top contributor holds ${Math.round(c * 100)}%`, knowledge: k, backups: [] };
}

/**
 * Resilience score 0..100 = 100 * (1 - sum(criticality * fragility) / sum(criticality)), over open work and docs.
 * Returns the score plus the items that cost the most points.
 */
export function resilience(idx, crit = computeCriticality(idx)) {
  let num = 0;
  let den = 0;
  const costs = [];
  for (const id of [...idx.work.keys(), ...idx.docs.keys()]) {
    const c = crit.get(id).score;
    if (c <= 0) continue;
    const fr = fragility(idx, id);
    num += c * fr.value;
    den += c;
    if (fr.value > 0) costs.push({ id, criticality: c, fragility: round1(fr.value), why: fr.why, holder: fr.knowledge.topPersonId });
  }
  const score = den ? Math.round(100 * (1 - num / den)) : 100;
  costs.sort((a, b) => b.criticality * b.fragility - a.criticality * a.fragility || (a.id < b.id ? -1 : 1));
  return { score, weightedFragility: round1(num), totalCriticality: round1(den), topCosts: costs.slice(0, 10) };
}

/** Per-person summary: sole-held open items and how critical they are. */
export function personExposure(idx, crit = computeCriticality(idx)) {
  const out = new Map([...idx.people.keys()].map(p => [p, { personId: p, soleItems: [], soleCriticality: 0, topItems: 0 }]));
  for (const id of [...idx.work.keys(), ...idx.docs.keys()]) {
    const c = crit.get(id).score;
    if (c <= 0) continue;
    const k = itemKnowledge(idx, id);
    if (!k.topPersonId) continue;
    const p = out.get(k.topPersonId);
    p.topItems++;
    if (k.sole) { p.soleItems.push(id); p.soleCriticality += c; }
  }
  return [...out.values()].map(p => ({ ...p, soleCriticality: round1(p.soleCriticality) }));
}
