// Compare our truck factor with developer-confirmed values from Table I of
//   M. Ferreira, M. T. Valente, K. Ferreira, "A Comparison of Three Algorithms for Computing Truck Factors", ICPC 2017
//   https://homepages.dcc.ufmg.br/~mtov/pub/2017-icpc.pdf
// The paper used the commits available in August 2015 (flask, netty, chef, ipython) and September 2016
// (requests, tornado). It gives months, not days, so each repository is measured at two cutoffs.
//   node scan/scripts/validate-truck-factor.mjs
// Prints numbers only. No contributor names or addresses.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeRepo } from '../analyze.js';
import { repoSummary } from '../repograph.js';

const CASES = [
  { repo: ['pallets', 'flask'], confirmed: 1, cutoffs: ['2015-09-01', '2015-08-01'] },
  { repo: ['netty', 'netty'], confirmed: 2, cutoffs: ['2015-09-01', '2015-08-01'] },
  { repo: ['psf', 'requests'], confirmed: 3, cutoffs: ['2016-10-01', '2016-09-01'] },
  { repo: ['chef', 'chef'], confirmed: 4, cutoffs: ['2015-09-01', '2015-08-01'] },
  { repo: ['ipython', 'ipython'], confirmed: 5, cutoffs: ['2015-09-01', '2015-08-01'] },
  { repo: ['tornadoweb', 'tornado'], confirmed: 1, cutoffs: ['2016-10-01', '2016-09-01'] },
];

for (const { repo: [owner, repo], confirmed, cutoffs } of CASES) {
  const dir = mkdtempSync(join(tmpdir(), 'fault-line-tf-'));
  try {
    execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', '--', `https://github.com/${owner}/${repo}.git`, dir], { stdio: 'pipe' });
    for (const cutoff of cutoffs) {
      const at = execFileSync('git', ['rev-list', '-1', `--before=${cutoff}T00:00:00Z`, 'HEAD'], { cwd: dir }).toString().trim();
      const r = await analyzeRepo({ owner, repo }, { at, maxBytes: 150e6 });
      const s = repoSummary(r);
      console.log(`${owner}/${repo} before ${cutoff} @ ${at.slice(0, 7)}: ours ${s.truckFactor}, confirmed ${confirmed}, ${s.truckFactor === confirmed ? 'MATCH' : 'MISS'} ` +
        `(${s.files} files, ${s.covered} with an author, ${r.people.length} contributors)`);
    }
  } catch (e) {
    console.log(`${owner}/${repo}: could not measure: ${e.code || ''} ${e.message.split('\n')[0]}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
