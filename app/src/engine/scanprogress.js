// Scan cap and progress reporting: pure, shared by the server (scanstep.js) and the page (main.js).
// The cap is defined HERE ONLY.

/** Background scan: at most this many work items, the most recently updated first. */
export const SCAN_CAP = 1000;

export const SCAN_PHASES = Object.freeze(['work items', 'page links', 'access lists', 'pages', 'saving', 'done']);

/** How many work items a new scan will read, given the site's approximate total (null when unknown). */
export const scanTotal = (siteTotal, cap = SCAN_CAP) => (siteTotal == null ? cap : Math.min(cap, siteTotal));

/** The warning stored with the snapshot when the cap cut the scan short. */
export const capWarning = (cap, siteTotal) => `Only the ${cap} most recently updated work items were scanned${siteTotal ? ` (of about ${siteTotal})` : ''}.`;

/**
 * What a caller may see of the scan job. Exact counts only for the person who started it; everyone else gets a
 * percentage (counts would reveal how much exists that they may not be able to open).
 */
export function publicJob(j, accountId) {
  if (!j) return null;
  const phaseProgress = { 'work items': [j.issues, j.total], 'page links': [j.linksDone, j.issues], 'access lists': [j.aclDone, j.issues], pages: [j.pagesDone, j.pageCount || 0], saving: [1, 1], done: [1, 1] }[j.phase] || [0, 1];
  const i = Math.max(0, SCAN_PHASES.indexOf(j.phase));
  const percent = Math.min(100, Math.round(((i + (phaseProgress[1] ? phaseProgress[0] / phaseProgress[1] : 1)) / (SCAN_PHASES.length - 1)) * 100));
  const base = { status: j.status, phase: j.phase, percent, startedAt: j.startedAt, finishedAt: j.finishedAt || null, error: j.error || null, mine: !!accountId && accountId === j.startedBy };
  return base.mine ? { ...base, done: phaseProgress[0], total: phaseProgress[1], scanned: j.issues, cap: j.cap, siteTotal: j.siteTotal, ms: j.ms ?? null } : base;
}

/**
 * What the page does when a scan finishes. It reloads "This site" only if "This site" is open; with the demo company
 * open it stays there (switching on its own would put real names on screen during a demo).
 */
export const afterScanView = dataset => (dataset === 'site' ? 'load-site' : 'stay');

/** The progress line on the page, from publicJob's output. `resumedAt` is a formatted time or null. */
export function scanProgressText(j, resumedAt = null) {
  const resumed = resumedAt ? ` (resumed; you started it at ${resumedAt})` : '';
  if (!(j.mine && j.total != null)) return `Scanning (${j.phase}): ${j.percent}%.`;
  const capped = j.phase === 'work items' && j.siteTotal != null && j.siteTotal > j.cap ? ` (capped at the ${j.cap} most recently updated of about ${j.siteTotal})` : '';
  return `Scanning${resumed} (${j.phase}): ${j.done} of ${j.total}${capped} · ${j.scanned} work items so far. Keep this page open; if you close it, the scan resumes next time.`;
}
