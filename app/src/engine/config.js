// All assumptions of the model live here, in one object the UI can show and edit.
// Every number is a HEURISTIC default, not a measured value. See README "Engine model".

export const DEFAULT_CONFIG = Object.freeze({
  // How much each kind of touch counts as "knowing" an item (contribution score = weight x edge count).
  contributionWeights: Object.freeze({ assignee: 5, reporter: 1, commenter: 1, author: 4, editor: 1 }),

  // Criticality inputs.
  priorityWeights: Object.freeze({ Highest: 5, High: 4, Medium: 3, Low: 2, Lowest: 1 }),
  defaultPriorityWeight: 3,
  urgency: Object.freeze({ soonDays: 14, soonBonus: 2, nearDays: 30, nearBonus: 1 }),
  downstreamWeight: 0.5, // criticality points per transitive open dependent
  downstreamCap: 10, // dependents beyond this add nothing
  docCriticalityFactor: 0.5, // a doc is worth this share of the most critical open work item that links to it

  // Cascade timing (days).
  rampUpDays: 5, // a backup takes over a work item whose every contributor is gone
  knowledgeLossDays: 0, // extra delay per unit of lost share when other contributors remain (0 = they absorb it)
  docRampUpDays: 2, // linked work waits while a backup learns an orphaned doc
  docLossDays: 5, // linked work waits when an orphaned doc has no backup
  dependencySlackDays: 0, // downstream items absorb this much upstream delay before slipping
  stallSpreadDays: 0, // 0 = what depends on a stalled item stalls too; N = it is only delayed N days
  defaultRemainingDays: 3, // used by adapters when an item has no estimate

  // Backup candidates.
  maxBackupCandidates: 3,
  familiarityWeight: 15, // per change, for someone who worked on the item itself without holding it
  // Healing (stretch): a handover is modelled as the backup gaining this contribution weight on the item (HEURISTIC).
  handoverWeight: 3,

  // Scores.
  horizonDays: 30, // a delay this long counts as full impact in the scenario score
  fragility: Object.freeze({ soleNoBackup: 1, soleWithBackup: 0.5, concentrationStart: 0.5, concentrationMax: 0.5 }),
});

function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

/** Deep-merge overrides into the defaults. Unknown keys are rejected so typos cannot silently change nothing. */
export function resolveConfig(overrides = {}, base = DEFAULT_CONFIG, path = '') {
  const out = {};
  for (const [k, v] of Object.entries(base)) out[k] = isPlainObject(v) ? { ...v } : v;
  for (const [k, v] of Object.entries(overrides || {})) {
    if (!(k in base)) throw new Error(`Unknown config key: ${path}${k}`);
    if (isPlainObject(base[k])) {
      if (!isPlainObject(v)) throw new Error(`Config key ${path}${k} must be an object`);
      out[k] = resolveConfig(v, base[k], `${path}${k}.`);
    } else {
      if (typeof v !== typeof base[k]) throw new Error(`Config key ${path}${k} must be a ${typeof base[k]}`);
      out[k] = v;
    }
  }
  return Object.freeze(out);
}
