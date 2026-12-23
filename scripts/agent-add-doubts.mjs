// Adds "doubts they never closed" to the saved runs, without any model: each repository is read again from GitHub at the
// commit the run recorded, and scan/doubts.js (the same code a live run uses) searches the comments and commit
// messages. Nothing else in a saved run is changed. A run whose file counts no longer match is left alone.
//
//   node scripts/agent-add-doubts.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyzeRepo } from '../scan/analyze.js';
import { findDoubts, KINDS } from '../scan/doubts.js';
import { makeEvidence } from '../api/_lib/agent/evidence.js';

const dir = fileURLToPath(new URL('../web/public/agent-runs/', import.meta.url));
let failed = 0;
for (const name of readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.trace.json') && f !== 'index.json').sort()) {
  const run = JSON.parse(readFileSync(dir + name, 'utf8'));
  const [owner, repo] = run.repo.split('/');
  const ref = { owner, repo };
  let seen;
  const scan = await analyzeRepo(ref, { at: run.head, inspect: x => { seen = x; } });
  const who = scan.people.findIndex(p => p.label === run.person);
  const { scrub } = makeEvidence({ ref, result: scan, ...seen }); // names become the same labels as in the brief
  const doubts = who < 0 ? null : findDoubts({ scan, ...seen, who, scrub, keep: [owner, repo] });
  if (!doubts || doubts.read.soleFiles !== run.soleFiles || scan.files.length !== run.files || doubts.read.partial) {
    console.log(`${name}: not changed. Recorded ${run.soleFiles} of ${run.files} files, read now ${doubts?.read.soleFiles} of ${scan.files.length}${doubts?.read.partial ? ', and the sources only partly' : ''}.`);
    failed++;
    continue;
  }
  writeFileSync(dir + name, `${JSON.stringify({ ...run, doubts })}\n`);
  console.log(`${name}: ${doubts.found} found (${KINDS.map(k => `${doubts.counts[k]} ${k}`).join(', ')}) in ${doubts.read.files} of ${doubts.read.soleFiles} files and ${doubts.read.commits} commit messages`);
  for (const d of doubts.items.slice(0, 5)) console.log(`   ${d.kind.padEnd(10)} ${d.type === 'commit' ? `commit ${d.sha}` : `${d.path}:${d.line}`}  ${d.quote.slice(0, 110)}`);
}
process.exit(failed ? 1 : 0);
