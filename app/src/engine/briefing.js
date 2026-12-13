// The Briefing: the first thing a viewer reads, above the map. Built only from the engine's own scenario summaries
// (no invented numbers, no hard-coded demo text). The page and the Rovo agent's find-fragile-spots answer both use
// this module, so they say the same thing with the same numbers.
import { simulate } from './cascade.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const joinAnd = xs => (xs.length < 2 ? xs.join('') : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`);

/** True of the code (adapter.js edge types): contributions and links, never an org chart. */
export const WHY_LINE = 'Fault Line finds these dependencies from who actually works on what in Jira and Confluence (assignees, reporters and commenters on work items, authors and editors of pages, and the links between them), not from an org chart.';

export const PLAIN = {
  resilience: 'High = critical work is shared by several people. Low = it depends on one person.',
  affected: 'work items affected',
};

/** "Priya Raman is out" / "team Platform is unavailable" / "vendor Lumen pulls out". */
export function subjectOf(scenario) {
  if (scenario.type === 'team') return `${scenario.label} is unavailable`;
  if (scenario.type === 'vendor') return `${scenario.label} pulls out`;
  return `${scenario.label} is out`;
}

/**
 * "If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-24.
 *  12 of those have no one else who has worked on them."  A clause whose number is 0 or missing is left out.
 */
export function storySentence(scenario, s) {
  const parts = [];
  if (s.stalled) parts.push(`${plural(s.stalled, 'work item')} ${s.stalled === 1 ? 'stalls' : 'stall'}`);
  if (s.delayed) parts.push(s.stalled ? `${s.delayed} ${s.delayed === 1 ? 'is' : 'are'} delayed` : `${plural(s.delayed, 'work item')} ${s.delayed === 1 ? 'is' : 'are'} delayed`);
  if (s.atRisk) parts.push(`${s.atRisk} ${s.atRisk === 1 ? 'misses its' : 'miss their'} due date${s.firstMissedDue ? `, the first on ${s.firstMissedDue}` : ''}`);
  if (!parts.length) return `If ${subjectOf(scenario)}, no work item stalls or slips.`;
  let out = `If ${subjectOf(scenario)}, ${joinAnd(parts)}.`;
  const x = s.noOtherContributor;
  if (typeof x === 'number' && x > 0) out += ` ${x} of those ${x === 1 ? 'has' : 'have'} no one else who has worked on ${x === 1 ? 'it' : 'them'}.`;
  return out;
}

/** "stalls 14, delays 25; only person on 6 pages" */
export function rowLine(type, s) {
  const effects = [];
  if (s.stalled) effects.push(`stalls ${s.stalled}`);
  if (s.delayed) effects.push(`delays ${s.delayed}`);
  let out = effects.join(', ') || 'nothing stalls or slips';
  if (s.orphanedDocs) out += `; ${type === 'person' ? 'only person' : 'only people'} on ${plural(s.orphanedDocs, 'page')}`;
  return out;
}

const affectedOf = s => s.stalled + s.delayed;

/**
 * Rank every person (and every team and vendor) by the same cascade the scenario view runs.
 * Returns the story for the top person, the top-5 people plus the worst team or vendor, and the why line.
 */
export function briefing(graph, { config } = {}) {
  const run = remove => simulate(graph, { remove, config }).summary;
  const people = graph.people
    .map(p => ({ type: 'person', id: p.id, label: p.name, s: run({ type: 'person', id: p.id }) }))
    .filter(x => x.s.impactScore > 0)
    .sort((a, b) => b.s.impactScore - a.s.impactScore || (a.id < b.id ? -1 : 1));
  const groups = [
    ...(graph.teams || []).map(t => ({ type: 'team', id: t.id })),
    ...(graph.vendors || []).map(v => ({ type: 'vendor', id: v.id })),
  ].map(g => { try { const r = simulate(graph, { remove: g, config }); return { ...g, label: r.meta.scenario.label, s: r.summary }; } catch { return null; } })
    .filter(g => g && g.s.impactScore > 0)
    .sort((a, b) => b.s.impactScore - a.s.impactScore || (a.id < b.id ? -1 : 1));
  const top = people[0] || null;
  const worstGroup = groups[0] || null;
  const picked = [...people.slice(0, 5), ...(worstGroup ? [worstGroup] : [])];
  // The bar follows the ranking (impact: how much critical work stalls or slips, weighted by criticality).
  const max = Math.max(1e-9, ...picked.map(x => x.s.impactScore));
  const rows = picked.map(x => ({
    type: x.type, id: x.id, label: x.label, s: x.s,
    affected: affectedOf(x.s),
    line: rowLine(x.type, x.s),
    bar: Math.round((20 * x.s.impactScore) / max) * 5, // 0..100 in steps of 5 (the CSS has .w0 … .w100)
  }));
  return {
    people, groups, top, worstGroup, rows,
    story: top ? storySentence({ type: 'person', label: top.label }, top.s) : 'No single person\'s absence stalls or delays any work item.',
    why: WHY_LINE,
  };
}
