// What the agent tells Sentry besides its trace: a warning Issue when the checks refuse a claim, and counters.
// Names, keys and codes here avoid the words Sentry's default scrubbing drops or blanks ("token", "auth", "secret").
import { Sentry } from './sentry.js';

/** One Issue per kind of refusal, whatever the claim. The codes come from check.js and the second reader. */
export const REFUSALS = {
  no_text: 'it has no text',
  no_citation: 'it cites nothing',
  not_a_citation: 'a citation is not a citation',
  unknown_citation_type: 'a citation has no known type',
  no_such_file: 'it cites a file that does not exist',
  never_read: 'it cites a file the agent never read',
  quote_too_short: 'its quote is missing or too short to check',
  quote_not_found: 'its quote is not in the lines the agent read',
  commit_not_retrieved: 'it cites a commit the agent never retrieved',
  commit_did_not_change: 'the cited commit did not change the cited file',
  commit_subject: 'its quote is not the subject of the cited commit',
  no_such_contributor: 'it names a contributor who does not exist',
  never_changed: 'the cited contributor never changed the cited file',
  history_not_retrieved: 'it cites who wrote a file without having looked that up',
  history_only: 'it cites only who wrote a file, not what is in it',
  successor_leaving: 'the suggested successor is the person leaving',
  successor_inactive: 'the suggested successor is inactive',
  successor_unshown: 'nothing cited shows the successor worked on the files',
  quote_does_not_show: 'a second reader says its quote does not show it',
  question_contradicted: 'a second reader says the question has it the wrong way round',
};

// The free plan has a monthly allowance of errors, so a bad run, or many of them, cannot spend it.
export const CAPS = { perRun: 4, perHour: 20 }; // the hourly cap is for one server instance
let lately = []; // when the last Issues' events were sent

export const resetSignals = () => { lately = []; };

/**
 * For one run. Returns report(rejected, filing, unread): every refusal is counted; each kind becomes at most one warning event
 * per run, sent from inside the span that is open, so the event links to the check in the trace.
 */
export function refusalReporter({ scrub, tags, now = Date.now }) {
  const sent = new Set();
  const warn = (kind, title, more, contexts) => {
    lately = lately.filter(t => now() - t < 3600_000);
    if (sent.has(kind) || sent.size >= CAPS.perRun || lately.length >= CAPS.perHour) return;
    sent.add(kind);
    lately.push(now());
    Sentry.captureMessage(title, { level: 'warning', tags: { ...tags(), ...more }, ...contexts });
  };
  return (rejected, filing, unread = []) => {
    // Something was filed that the check cannot read. No claim was refused, so without this the run would look clean.
    if (unread.length) {
      const items = unread.reduce((n, u) => n + u.items, 0);
      Sentry.metrics.count('fault_line.unread', items);
      warn('filing_unread', 'Part of a filing was not read by the check', { checker: 'program' }, {
        fingerprint: ['filing-unread'], contexts: { unread_part: { names: scrub(unread.map(u => String(u.name).slice(0, 60)).join(', ')), items, filing } },
      });
    }
    const kinds = new Map();
    for (const r of rejected) {
      const kind = r.kinds?.[0] ?? 'other';
      Sentry.metrics.count('fault_line.refusals', 1, { attributes: { reason: kind, checker: r.by || 'program', section: r.section } });
      kinds.set(kind, [...(kinds.get(kind) || []), r]);
    }
    for (const [kind, list] of kinds) {
      const [first] = list;
      warn(kind, `Claim refused: ${REFUSALS[kind] || 'a check failed'}`, { refusal: kind, section: first.section, checker: first.by || 'program' }, {
        fingerprint: ['claim-refused', kind],
        contexts: { refused_claim: { claim: first.text, why: scrub(first.reasons[0], { prose: true }), of_this_kind_in_this_filing: list.length, filing } },
      });
    }
  };
}

/** The claims of a finished brief, by what became of each: shown by its quotes, partly, kept on git alone, refused. */
export function countClaims(claims, refused) {
  const n = { shown: 0, partly: 0, git_only: 0, refused };
  for (const c of claims) n[c.support || 'git_only']++;
  for (const [verdict, value] of Object.entries(n)) if (value) Sentry.metrics.count('fault_line.claims', value, { attributes: { verdict } });
}

/** One run that was asked for, and how it ended: 'ok', 'cached', or an error's code. */
export const countRun = (outcome, kind) => Sentry.metrics.count('fault_line.runs', 1, { attributes: { outcome, kind } });

/** The model provider turned a request away for quota: limit is 'daily_quota' or 'rate_limit'. */
export function countQuotaRefusal(e, model, role) {
  if (e?.code === 'daily_quota' || e?.code === 'rate_limit') Sentry.metrics.count('fault_line.quota_refusals', 1, { attributes: { model, role, limit: e.code } });
}
