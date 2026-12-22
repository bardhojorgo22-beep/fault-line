// Check the site's reader against real git on real repositories:
//   node scan/scripts/verify-against-git.mjs owner/repo [owner/repo ...]
// For each: `git clone --filter=blob:none --no-checkout` + `git log --no-renames --raw`, and our own fetch of the same
// head, then every commit's changed files, author time and author address are compared (addresses in memory only).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRepo, fetchHistory } from '../gitclient.js';
import { parseCommit, makeTreeReader, diffTrees } from '../history.js';
import { gitChanges } from '../verify.js';

for (const arg of process.argv.slice(2)) {
  const ref = parseRepo(arg);
  if (!ref) { console.log(`${arg}: not a github owner/repo`); process.exitCode = 1; continue; }
  const dir = mkdtempSync(join(tmpdir(), 'fault-line-verify-'));
  try {
    execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', '--', `https://github.com/${ref.owner}/${ref.repo}.git`, dir], { stdio: 'pipe' });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim();
    const started = Date.now();
    const { objects, packBytes } = await fetchHistory(ref, head, { maxBytes: 200e6, timeoutMs: 120000 });
    const readTree = makeTreeReader(objects);
    const commits = new Map([...objects].filter(([, o]) => o.type === 'commit').map(([sha, o]) => [sha, parseCommit(o.data)]));
    const expected = gitChanges(dir, head);
    let checked = 0; let files = 0; const bad = [];
    for (const [sha, want] of expected) {
      const c = commits.get(sha);
      if (!c) { bad.push(`${sha.slice(0, 7)} missing from our fetch`); continue; }
      if (c.parents.length > 1) continue;
      const ours = diffTrees(readTree, c.parents.length ? commits.get(c.parents[0]).tree : null, c.tree).map(x => `${x.status} ${x.path}`).sort();
      checked++; files += ours.length;
      if (ours.join('\n') !== want.changes.join('\n') || c.ts !== want.ts || c.email !== want.email) bad.push(`${sha.slice(0, 7)} differs`);
    }
    console.log(`${ref.owner}/${ref.repo} @ ${head.slice(0, 7)}: ${commits.size} commits fetched (git log lists ${expected.size}); ` +
      `${checked} non-merge commits and ${files} file changes compared; ${bad.length} mismatches; fetch+compare ${((Date.now() - started) / 1000).toFixed(1)} s, pack ${(packBytes / 1e6).toFixed(1)} MB`);
    if (bad.length) { console.log('  ' + bad.slice(0, 8).join('\n  ')); process.exitCode = 1; }
  } catch (e) {
    console.log(`${arg}: ${e.code || ''} ${e.message.split('\n')[0]}`);
    process.exitCode = 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
