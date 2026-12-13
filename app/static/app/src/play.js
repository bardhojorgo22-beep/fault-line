// "Play the failure": one timeline for the cascade, the live counter and the day scrubber. Pure functions (no DOM),
// so the page, the perf harness and the tests use the same numbers. Every number comes from the engine's cascade
// output (simulate(): result.affected and result.summary); nothing here is invented or hard-coded.
import { depthOf, missed } from './mapview.js';

export const PLAY = { fadeMs: 600, cascadeMs: 4000, dayFromMs: 2600, dayToMs: 6400, totalMs: 7000, maxStepMs: 900 };

const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// The plan for one scenario: how fast the cascade spreads (so the deepest hop lands inside cascadeMs) and how far the
// day counter runs (to the last due-date miss, like the scrubber).
export function playPlan(result, horizonDays) {
  const maxDepth = Math.max(1, ...result.affected.map(depthOf));
  const stepMs = Math.min(PLAY.maxStepMs, PLAY.cascadeMs / Math.max(1, maxDepth - 1));
  const maxDay = Math.max(horizonDays || 0, ...result.affected.map(a => a.slipsOnDay ?? 0));
  return { ...PLAY, maxDepth, stepMs, maxDay };
}

export function revealedAt(row, plan) { return plan.fadeMs + (depthOf(row) - 1) * plan.stepMs; }

export function dayAt(plan, e) {
  if (e <= plan.dayFromMs) return 0;
  if (e >= plan.dayToMs) return plan.maxDay;
  return Math.round(plan.maxDay * easeInOut((e - plan.dayFromMs) / (plan.dayToMs - plan.dayFromMs)));
}

// The live counter at e ms after "Play" was pressed: items the cascade has reached so far, by state, and the due
// dates missed by the current day. At the end (e >= totalMs) it equals result.summary (tested).
export function counterAt(result, plan, e) {
  const day = dayAt(plan, e);
  let stalled = 0, delayed = 0, miss = 0;
  for (const row of result.affected) {
    if (e < revealedAt(row, plan)) continue;
    if (row.state === 'stalled') stalled++;
    else if (row.state === 'delayed') delayed++;
    if (missed(row, day)) miss++;
  }
  return { stalled, delayed, missed: miss, day, done: e >= plan.totalMs };
}

// The button names the Briefing's top person (the same person as the story sentence).
export function playLabel(brief) {
  return brief?.top ? `Play the failure: what if ${brief.top.label} leaves?` : null;
}
