// Healing (stretch): propose backups for the critical items one person holds alone, and show what a handover would change.
// Pure. A handover is MODELLED as the backup gaining a contribution of `handoverWeight` on the item (a HEURISTIC:
// "a handover session is worth about this many comments of context"). Nothing here writes anywhere; the app only
// creates handover tasks after a person approves them.
import { resolveConfig } from './config.js';
import { indexGraph } from './model.js';
import { computeCriticality, personExposure, backupCandidates } from './metrics.js';
import { simulate } from './cascade.js';

/** For each critical item `personId` holds alone: the best backup candidate (or none), most critical first. */
export function healingPlan(graph, personId, { config, maxItems = 12 } = {}) {
  const cfg = resolveConfig(config);
  const idx = indexGraph(graph, cfg);
  if (!idx.people.has(personId)) throw new Error(`Unknown person: ${personId}`);
  const crit = computeCriticality(idx);
  const exp = personExposure(idx, crit).find(p => p.personId === personId);
  const items = exp.soleItems
    .map(id => ({ id, criticality: crit.get(id).score }))
    .sort((a, b) => b.criticality - a.criticality || (a.id < b.id ? -1 : 1))
    .slice(0, maxItems)
    .map(({ id, criticality }) => {
      const it = idx.work.get(id) || idx.docs.get(id);
      const best = backupCandidates(idx, id, new Set([personId]))[0] || null;
      return {
        id, kind: idx.kindOf(id), key: it.key || null, title: it.title, criticality: Math.round(criticality * 10) / 10,
        backup: best ? { personId: best.personId, name: idx.nameOf(best.personId), score: best.score, via: best.via.map(v => v.itemId) } : null,
      };
    });
  const groups = new Map();
  for (const it of items) if (it.backup) {
    if (!groups.has(it.backup.personId)) groups.set(it.backup.personId, { personId: it.backup.personId, name: it.backup.name, itemIds: [] });
    groups.get(it.backup.personId).itemIds.push(it.id);
  }
  return {
    heuristic: true, personId, name: idx.nameOf(personId), soleItems: exp.soleItems.length, items,
    byBackup: [...groups.values()], noBackup: items.filter(i => !i.backup).map(i => i.id),
  };
}

/** Graph copy with one modelled handover edge per assignment [{ itemId, backupId }]. */
export function applyHealing(graph, assignments, { config } = {}) {
  const cfg = resolveConfig(config);
  const work = new Set(graph.workItems.map(w => w.id));
  const people = new Set(graph.people.map(p => p.id));
  const added = [];
  const seen = new Set();
  for (const { itemId, backupId } of assignments || []) {
    if (seen.has(`${itemId}|${backupId}`)) continue;
    seen.add(`${itemId}|${backupId}`);
    if (!people.has(backupId)) throw new Error(`Unknown person: ${backupId}`);
    const isWork = work.has(itemId);
    if (!isWork && !graph.docs.some(d => d.id === itemId)) throw new Error(`Unknown item: ${itemId}`);
    added.push({ id: `heal-${itemId}-${backupId}`, type: isWork ? 'commenter' : 'editor', from: backupId, to: itemId, weight: cfg.handoverWeight, modelled: true });
  }
  return { ...graph, edges: [...graph.edges, ...added] };
}

/** Before/after of the handovers: resilience, and the cascade if `personId` became unavailable. */
export function healingImpact(graph, personId, assignments, { config } = {}) {
  const pick = s => ({ resilience: s.resilienceBefore, impactScore: s.impactScore, stalled: s.stalled, delayed: s.delayed, atRisk: s.atRisk, orphanedDocs: s.orphanedDocs });
  const remove = { type: 'person', id: personId };
  const before = simulate(graph, { remove, config }).summary;
  const after = simulate(applyHealing(graph, assignments, { config }), { remove, config }).summary;
  return { heuristic: true, handovers: (assignments || []).length, before: pick(before), after: pick(after) };
}
