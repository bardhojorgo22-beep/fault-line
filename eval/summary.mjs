// Mean, median and range per repository and over each set, from the raw run files. No model calls.
//   node eval/summary.mjs              the current agent version
//   node eval/summary.mjs v39 v40      several versions, and a side-by-side table of the set totals
// Writes eval/results/<version>/summary.md and summary.json, and prints the Markdown.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { VERSION } from '../api/_lib/agent/version.js';
import { RESULTS, readLedger, sent, quotaDay, countsAsWriter, stats, metricsOf } from './lib.mjs';

export const SETS = [['development', 'Development set'], ['heldOut', 'Held-out set (nobody tunes on these)']];
export const METRICS = [
  ['gradedClaims', 'Claims in the final brief', 1],
  ['fullyShown', 'Fully shown by their quotes', 1],
  ['partlyShown', 'Partly shown', 1],
  ['notShown', 'Not shown', 1],
  ['shareFullyShown', 'Share fully shown, %', 0],
  ['claimsTotal', 'Claims and questions filed', 1],
  ['claimsKept', 'Kept', 1],
  ['claimsLeftOut', 'Left out', 1],
  ['unsupportedFirst', 'Unsupported on the first filing', 1],
  ['inputTokens', 'Input tokens', 0],
  ['outputTokens', 'Output tokens', 0],
  ['modelCalls', 'Model calls', 1],
  ['toolCalls', 'Tool calls', 1],
  ['agentSeconds', 'Agent time, s', 1],
  ['waitSeconds', 'of which waiting, s', 1],
];

export function loadRuns(version, dir = RESULTS) {
  const runs = [];
  for (const [set] of SETS) {
    const at = `${dir}${version}/${set}`;
    if (!existsSync(at)) continue;
    for (const file of readdirSync(at).filter(f => f.endsWith('.json')).sort()) runs.push(JSON.parse(readFileSync(`${at}/${file}`, 'utf8')));
  }
  return runs;
}

const switchedWriter = r => !!r.run?.steps.some(s => s.kind === 'switch' && /^Switched to/.test(s.label));
const tally = (list, key) => list.reduce((o, x) => { const k = key(x); o[k] = (o[k] || 0) + 1; return o; }, {});

/** The numbers for any group of run records. */
export function group(records) {
  // From the raw run and grade each time, so that a change to the arithmetic applies to old files too.
  const rows = records.map(r => metricsOf({ run: r.run, failed: r.failed, grade: r.grade, totalMs: r.metrics.totalSeconds === null ? undefined : r.metrics.totalSeconds * 1000 }));
  const ok = rows.filter(m => m.ok);
  const out = { attempted: records.length, finished: ok.length, failed: records.length - ok.length, errors: tally(rows.filter(m => !m.ok), m => m.error), graded: ok.filter(m => m.gradedClaims !== null).length, successorNamed: ok.filter(m => m.successorNamed).length };
  for (const [key] of METRICS) out[key] = stats(ok.map(m => m[key]));
  const claims = out.gradedClaims.total || 0;
  out.pooledShareFullyShown = claims ? (100 * (out.fullyShown.total || 0)) / claims : null;
  const total = key => ok.reduce((n, m) => n + (m[key] || 0), 0);
  out.ownReader = { same: total('sameAsOwnReader'), compared: total('comparedWithOwnReader') };
  out.writerSwitched = records.filter(switchedWriter).length;
  return out;
}

/** How far a second model agrees with the frozen grader, item by item, on the claims both read. */
export function agreement(records) {
  let items = 0; let same = 0; let sameShown = 0; let frozenShown = 0; let otherShown = 0; let briefs = 0;
  for (const r of records) {
    if (!r.independent || r.independent.failed || !r.grade || r.grade.failed) continue;
    briefs++;
    r.grade.items.forEach((a, i) => {
      const b = r.independent.items[i];
      if (a.section === 'questions' || !a.verdict || !b?.verdict) return;
      items++;
      if (a.verdict === b.verdict) same++;
      if ((a.verdict === 'shown') === (b.verdict === 'shown')) sameShown++;
      if (a.verdict === 'shown') frozenShown++;
      if (b.verdict === 'shown') otherShown++;
    });
  }
  return { briefs, claims: items, sameVerdict: same, sameShownOrNot: sameShown, shownByFrozen: frozenShown, shownByIndependent: otherShown, model: records.find(r => r.independent)?.independent.model ?? null };
}

const num = (x, d) => (x === null || x === undefined ? '-' : Number(x).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const range = (s, d) => (s.n ? `${num(s.min, d)} to ${num(s.max, d)}` : '-');
const cell = (s, d) => (s.n ? `${num(s.mean, d)} / ${num(s.median, d)} / ${range(s, d)}` : '-');

export function markdown(version, records, notRun = null, ledger = [], code = null) {
  const lines = [`# Evaluation of agent ${version}`, ''];
  if (code) lines.push(`**The code these runs ran on:** commit \`${code.commit}\` of branch \`${code.branch}\`: ${code.what}`, ...code.notes.map(n => `- ${n}`), '');
  const days = [...new Set(records.map(r => r.quotaDay))].sort();
  const requests = sent(ledger).filter(e => days.includes(quotaDay(e.t)));
  lines.push(`Written by \`node eval/summary.mjs\` from the raw files beside it. Runs started on quota day(s) ${days.join(', ') || '-'}. Gemini requests the evaluation sent on those days: ${requests.length}, of which ${requests.filter(countsAsWriter).length} counted as writer requests (all versions together).`, '');
  if (notRun) lines.push(`**Not run: ${notRun.runs.length} runs** (${notRun.why}). Nothing is filled in for them.`, '');
  const summary = { version, sets: {} };
  for (const [set, title] of SETS) {
    const mine = records.filter(r => r.set === set);
    if (!mine.length) continue;
    const all = group(mine);
    const repos = [...new Set(mine.map(r => r.repo))];
    const per = Object.fromEntries(repos.map(repo => [repo, group(mine.filter(r => r.repo === repo))]));
    summary.sets[set] = { overall: all, repos: per };
    const errors = Object.entries(all.errors).map(([k, n]) => `${k} ${n}`).join(', ');
    lines.push(`## ${title}`, '',
      `${repos.length} repositories, ${all.finished} runs finished with a brief, ${all.failed} failed${errors ? ` (${errors})` : ''}, ${all.graded} graded. Successor named in ${all.successorNamed} of ${all.finished}. The writing model was switched in ${all.writerSwitched} of ${all.attempted} runs.`,
      `**Claims fully shown by their quotes: ${num(all.fullyShown.total, 0)} of ${num(all.gradedClaims.total, 0)} (${num(all.pooledShareFullyShown, 1)}%)**, by the frozen grader.`,
      `The agent's own second reader (the grader's model and prompt) had given the same verdict on ${all.ownReader.same} of ${all.ownReader.compared} of these claims (${num((100 * all.ownReader.same) / all.ownReader.compared, 0)}%): one reading differs from the next by about that much.`, '',
      '| Per run | Mean | Median | Range | Runs |', '|---|---|---|---|---|',
      ...METRICS.map(([key, label, d]) => `| ${label} | ${num(all[key].mean, d)} | ${num(all[key].median, d)} | ${range(all[key], d)} | ${all[key].n} |`), '',
      'Per repository, each cell mean / median / range over its finished runs:', '',
      '| Repository | Runs (failed) | Successor | Share fully shown, % | Claims | Left out | Unsupported first | Input tokens | Agent time, s |', '|---|---|---|---|---|---|---|---|---|',
      ...repos.map(repo => { const g = per[repo]; return `| ${repo} | ${g.finished} (${g.failed}) | ${g.successorNamed} of ${g.finished} | ${cell(g.shareFullyShown, 0)} | ${cell(g.gradedClaims, 1)} | ${cell(g.claimsLeftOut, 1)} | ${cell(g.unsupportedFirst, 1)} | ${cell(g.inputTokens, 0)} | ${cell(g.agentSeconds, 0)} |`; }), '');
  }
  const a = agreement(records);
  summary.independent = a;
  if (a.claims) lines.push('## Independent check of the grader', '',
    `\`${a.model}\` read ${a.briefs} of the same briefs with the same prompt. Over ${a.claims} claims: the same verdict on ${a.sameVerdict} (${num((100 * a.sameVerdict) / a.claims, 0)}%), the same answer to "fully shown or not" on ${a.sameShownOrNot} (${num((100 * a.sameShownOrNot) / a.claims, 0)}%). Fully shown: ${a.shownByFrozen} by the frozen grader, ${a.shownByIndependent} by the other.`, '');
  return { text: `${lines.join('\n')}\n`, summary };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const versions = process.argv.slice(2).length ? process.argv.slice(2) : [VERSION];
  const all = [];
  for (const version of versions) {
    const records = loadRuns(version);
    if (!records.length) { console.error(`no runs for ${version}`); continue; }
    const notRunFile = `${RESULTS}${version}/not-run.json`;
    const optional = f => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
    const { text, summary } = markdown(version, records, optional(notRunFile), readLedger(), optional(`${RESULTS}${version}/code.json`));
    writeFileSync(`${RESULTS}${version}/summary.md`, text);
    writeFileSync(`${RESULTS}${version}/summary.json`, `${JSON.stringify(summary, null, 1)}\n`);
    console.log(text);
    all.push(summary);
  }
  if (all.length > 1) {
    for (const [set, title] of SETS) {
      console.log(`## ${title}: versions side by side (means per run)\n\n| Measure | ${all.map(s => s.version).join(' | ')} |\n|---|${all.map(() => '---').join('|')}|`);
      console.log(`| Runs finished (failed) | ${all.map(s => (s.sets[set] ? `${s.sets[set].overall.finished} (${s.sets[set].overall.failed})` : '-')).join(' | ')} |`);
      console.log(`| Share fully shown, all claims, % | ${all.map(s => num(s.sets[set]?.overall.pooledShareFullyShown, 1)).join(' | ')} |`);
      for (const [key, label, d] of METRICS) console.log(`| ${label} | ${all.map(s => num(s.sets[set]?.overall[key].mean, d)).join(' | ')} |`);
      console.log();
    }
  }
}
