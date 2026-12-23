// Adds the ranking of what the leaving person holds alone to the saved runs, without any model: each repository is
// read again from GitHub at the commit the run recorded, and scan/holdings.js (the same code a live run uses) ranks
// the files. Nothing else in a saved run is changed. A run whose file counts no longer match is left alone.
//
//   node scripts/agent-add-holdings.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyzeRepo } from '../scan/analyze.js';
import { holdings, citedPaths } from '../scan/holdings.js';

const dir = fileURLToPath(new URL('../web/public/agent-runs/', import.meta.url));
let failed = 0;
for (const name of readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.trace.json') && f !== 'index.json').sort()) {
  const run = JSON.parse(readFileSync(dir + name, 'utf8'));
  const [owner, repo] = run.repo.split('/');
  let seen;
  const scan = await analyzeRepo({ owner, repo }, { at: run.head, inspect: x => { seen = x; } });
  const who = scan.people.findIndex(p => p.label === run.person);
  const ranked = who < 0 ? null : holdings(scan, seen.walk, seen.order, who, { include: citedPaths(run.brief) });
  if (!ranked || ranked.total !== run.soleFiles || scan.files.length !== run.files) {
    console.log(`${name}: not changed. Recorded ${run.soleFiles} of ${run.files} files, read now ${ranked?.total} of ${scan.files.length}.`);
    failed++;
    continue;
  }
  writeFileSync(dir + name, `${JSON.stringify({ ...run, holdings: ranked })}\n`);
  console.log(`${name}: ${ranked.total} files held alone, ${ranked.alone} never changed by anyone else, imports ${ranked.importsRead ? 'read' : 'only partly read'}`);
  for (const f of ranked.files) console.log(`   ${String(f.rank).padStart(3)}  ${String(f.score).padStart(5)}  ${f.path}  [${f.kind}] in=${f.importedBy} year=${f.changesYear} all=${f.changes} others=${f.others} second=${f.second ? `${f.second.contributor}x${f.second.changes}` : '-'}`);
}
process.exit(failed ? 1 : 0);
