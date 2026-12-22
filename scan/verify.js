// What real git says each commit changed, in the same shape the history walk uses. Used by the tests and by
// scan/scripts/verify-against-git.mjs. git is run with an argument array, never through a shell.
import { execFileSync } from 'node:child_process';

const REGULAR = mode => mode === '100644' || mode === '100755' || mode === '100664';

/** Map sha -> { email, ts, changes: ["A path", ...] } from `git log --no-renames --raw` (merges show no changes). */
export function gitChanges(dir, head) {
  const out = execFileSync('git', ['-c', 'core.quotePath=false', 'log', '--no-renames', '--raw', '--no-abbrev', '--format=format:%x01%H%x02%ae%x02%at', head], { cwd: dir, maxBuffer: 1e9 }).toString('utf8');
  const map = new Map();
  for (const block of out.split('\x01')) {
    if (!block) continue;
    const [first, ...lines] = block.split('\n');
    const [sha, email, ts] = first.split('\x02');
    const changes = [];
    for (const line of lines) {
      const m = line.match(/^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([AMDT])\t(.*)$/);
      if (!m) continue;
      const [, from, to, status, path] = m;
      const was = REGULAR(from); const is = REGULAR(to);
      // Only regular files count; a change to or from a symlink or submodule is an add or a delete of the file.
      if (was && is) changes.push(`${status === 'T' ? 'M' : status} ${path}`);
      else if (is) changes.push(`A ${path}`);
      else if (was) changes.push(`D ${path}`);
    }
    map.set(sha, { email, ts: +ts, changes: changes.sort() });
  }
  return map;
}
