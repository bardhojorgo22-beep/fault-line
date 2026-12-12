// One-sentence headline for a simulated scenario, built only from the engine's own output (no invented numbers).
// Used by the page above the map, and testable in plain Node.

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The latest due date among the items that miss theirs (ISO date string), or null. */
export function lastMissedDueDate(result) {
  const dates = result.affected.filter(a => a.atRisk && a.dueDate).map(a => a.dueDate).sort();
  return dates.length ? dates[dates.length - 1] : null;
}

/** "Losing Priya Raman stalls 14 items and delays 25; 15 miss their due date by 2027-01-20." */
export function scenarioHeadline(result) {
  const s = result.summary;
  const label = result.meta.scenario.label;
  const who = `Losing ${label}`;
  const effects = [];
  if (s.stalled) effects.push(`stalls ${plural(s.stalled, 'item')}`);
  if (s.delayed) effects.push(s.stalled ? `delays ${s.delayed}` : `delays ${plural(s.delayed, 'item')}`);
  if (!effects.length) return `${who} stalls nothing and delays nothing.`;
  const last = lastMissedDueDate(result);
  const due = s.atRisk && last ? `; ${s.atRisk} ${s.atRisk === 1 ? 'misses its' : 'miss their'} due date by ${last}` : '';
  return `${who} ${effects.join(' and ')}${due}.`;
}

// One line each, shown under the numbers and as tooltips (Jarvis polish item 2).
export const SCORE_HELP = {
  resilience: 'Resilience (0–100): how well critical work is shared before anyone leaves. 100 = every critical item has several people who know it. It moves little in a scenario because single-holder work is already counted as fragile.',
  impact: 'Scenario impact (0–100): how much critical work this absence stalls or pushes back within the horizon. 0 = nothing changes, 100 = all critical work stalls.',
};
