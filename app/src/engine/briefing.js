// The Briefing: the first thing a viewer reads, above the map. Built only from the engine's own scenario summaries
// (no invented numbers, no hard-coded demo text). The page and the Rovo agent's find-fragile-spots answer both use
// this module, so they say the same thing with the same numbers.
import { simulate } from './cascade.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const joinAnd = xs => (xs.length < 2 ? xs.join('') : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`);

/** True of the code (adapter.js edge types): contributions and links, never an org chart. One line on screen; the detail is the "?" tooltip. */
export const WHY_LINE = 'Fault Line finds these dependencies from who actually works on what in Jira and Confluence, not from an org chart.';
export const WHY_DETAIL = 'It reads assignees, reporters and commenters on work items, authors and editors of pages, and the links between them.';

export const PLAIN = {
  resilience: 'High = critical work is shared by several people. Low = it depends on one person.',
  affected: 'work items affected',
  ranking: 'Ranked by work items affected; ties go to the one whose lost work is more critical.',
};

const capFirst = t => t.charAt(0).toUpperCase() + t.slice(1);
/** The name a row shows, on the page and in the agent's answer alike: "Priya Raman", "Team Platform (whole team)". */
export function displayLabel(type, label) {
  if (type === 'team') return `${capFirst(label)} (whole team)`;
  if (type === 'vendor') return capFirst(label);
  return label;
}
/** Who "only ever touched" the items: the person, or the people in the team or vendor. */
const touchedBy = sc => (sc.type === 'person' ? sc.label : `people in ${sc.label}`);

/** "Priya Raman is out" / "team Platform is unavailable" / "vendor Lumen pulls out". */
export function subjectOf(scenario) {
  if (scenario.type === 'team') return `${scenario.label} is unavailable`;
  if (scenario.type === 'vendor') return `${scenario.label} pulls out`;
  return `${scenario.label} is out`;
}

/**
 * "If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-24.
 *  12 of those have only ever been touched by Priya Raman."  A clause whose number is 0 or missing is left out.
 */
export function storySentence(scenario, s) {
  const parts = [];
  if (s.stalled) parts.push(`${plural(s.stalled, 'work item')} ${s.stalled === 1 ? 'stalls' : 'stall'}`);
  if (s.delayed) parts.push(s.stalled ? `${s.delayed} ${s.delayed === 1 ? 'is' : 'are'} delayed` : `${plural(s.delayed, 'work item')} ${s.delayed === 1 ? 'is' : 'are'} delayed`);
  if (s.atRisk) parts.push(`${s.atRisk} ${s.atRisk === 1 ? 'misses its' : 'miss their'} due date${s.firstMissedDue ? `, the first on ${s.firstMissedDue}` : ''}`);
  if (!parts.length) return `If ${subjectOf(scenario)}, no work item stalls or slips.`;
  let out = `If ${subjectOf(scenario)}, ${joinAnd(parts)}.`;
  const x = s.noOtherContributor;
  if (typeof x === 'number' && x > 0) out += ` ${x} of those ${x === 1 ? 'has' : 'have'} only ever been touched by ${touchedBy(scenario)}.`;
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
// The order the viewer sees must agree with the numbers they see: most work items affected first; ties go to the
// higher weighted impact (more critical work lost), then the id so the order never changes between runs.
const byAffected = (a, b) => affectedOf(b.s) - affectedOf(a.s) || b.s.impactScore - a.s.impactScore || (a.id < b.id ? -1 : 1);

/**
 * Rank every person (and every team and vendor) by the same cascade the scenario view runs.
 * Returns the story for the top person, the top-5 people plus the worst team or vendor, and the why line.
 */
export function briefing(graph, { config } = {}) {
  const run = remove => simulate(graph, { remove, config }).summary;
  const people = graph.people
    .map(p => ({ type: 'person', id: p.id, label: p.name, s: run({ type: 'person', id: p.id }) }))
    .filter(x => affectedOf(x.s) > 0)
    .sort(byAffected);
  const groups = [
    ...(graph.teams || []).map(t => ({ type: 'team', id: t.id })),
    ...(graph.vendors || []).map(v => ({ type: 'vendor', id: v.id })),
  ].map(g => { try { const r = simulate(graph, { remove: g, config }); return { ...g, label: r.meta.scenario.label, s: r.summary }; } catch { return null; } })
    .filter(g => g && affectedOf(g.s) > 0)
    .sort(byAffected);
  const top = people[0] || null;
  const worstGroup = groups[0] || null;
  const picked = [...people.slice(0, 5), ...(worstGroup ? [worstGroup] : [])];
  // The bar is the number shown next to it: work items affected.
  const max = Math.max(1, ...picked.map(x => affectedOf(x.s)));
  const rows = picked.map(x => ({
    type: x.type, id: x.id, label: displayLabel(x.type, x.label), scenarioLabel: x.label, s: x.s,
    affected: affectedOf(x.s),
    line: rowLine(x.type, x.s),
    bar: Math.round((20 * affectedOf(x.s)) / max) * 5, // 0..100 in steps of 5 (the CSS has .w0 … .w100)
  }));
  return {
    people, groups, top, worstGroup, rows,
    story: top ? storySentence({ type: 'person', label: top.label }, top.s) : 'No single person\'s absence stalls or delays any work item.',
    why: WHY_LINE,
    whyDetail: WHY_DETAIL,
  };
}
