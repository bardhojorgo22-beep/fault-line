// Why is our truck factor below the developers' value on requests, chef and ipython? This changes one difference from the
// paper's setup at a time and reports what moves. It changes nothing in the product: moved files are followed by a
// patched copy of history.js. Run like validate-truck-factor.mjs (it needs git and the network):
//
//   node scan/scripts/investigate-truck-factor.mjs [flask netty tornado requests chef ipython]
//
// Prints numbers and directory names only. No contributor names or addresses.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { analyzeRepo, summarise } from '../analyze.js';
import { repoSummary, fileIndex } from '../repograph.js';
import { classifyPath } from '../classify.js';
import { listFiles, makeTreeReader, parseCommit } from '../history.js';

/** history.js, patched to follow a file moved unchanged (same content, new path) in one commit. */
async function movesFollowed(dir) {
  let source = readFileSync(fileURLToPath(new URL('../history.js', import.meta.url)), 'utf8');
  const patch = (from, to) => { if (!source.includes(from)) throw new Error(`history.js has changed: ${from}`); source = source.replace(from, to); };
  patch('const who = identify(c.name, c.email);', `const who = identify(c.name, c.email);
    const gone = new Map(changes.filter(x => x.status === 'D').map(x => [x.sha, x.path]));
    for (const ch of changes) {
      if (ch.status !== 'A' || !gone.has(ch.sha) || !keepPath(ch.path)) continue;
      const from = gone.get(ch.sha); const record = files.get(from);
      if (!record || files.get(ch.path)?.total) continue;
      files.set(ch.path, record); files.set(from, { ...fresh(), gone: true }); ch.status = 'R'; gone.delete(ch.sha); moves++;
    }`);
  patch('if (!keepPath(ch.path)) continue;', "if (!keepPath(ch.path) || ch.status === 'R') continue;");
  patch('export function walkHistory(', 'export let moves = 0;\nexport function walkHistory(');
  const copy = join(dir, 'history-moves.mjs');
  writeFileSync(copy, source);
  return import(pathToFileURL(copy));
}

/** The share of files that still have an author after removing the 0, 1, 2, … people who author the most. */
function coverage(summary) {
  const authors = fileIndex(summary).authors.map(list => new Set(list.map(a => a.p)));
  const shares = [];
  for (let removed = 0; removed < 7; removed++) {
    shares.push(Math.round((1000 * authors.filter(a => a.size).length) / authors.length) / 10);
    const count = new Map();
    for (const set of authors) for (const p of set) count.set(p, (count.get(p) || 0) + 1);
    const top = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    if (!top) break;
    for (const set of authors) set.delete(top[0]);
  }
  return shares.join(' ');
}

const CASES = [['pallets', 'flask', 1, '2015-09-01'], ['netty', 'netty', 2, '2015-09-01'], ['tornadoweb', 'tornado', 1, '2016-10-01'],
  ['psf', 'requests', 3, '2016-10-01'], ['chef', 'chef', 4, '2015-09-01'], ['ipython', 'ipython', 5, '2015-09-01']];
const VENDORED = /(^|\/)(packages|vendored|_vendor|vendor|vendors|extlib|externals?|third_?party)\//i;

const only = process.argv.slice(2);
const work = mkdtempSync(join(tmpdir(), 'fault-line-inv-'));
try {
  const moved = await movesFollowed(work);
  for (const [owner, repo, developers, cutoff] of CASES.filter(c => !only.length || only.includes(c[1]))) {
    const dir = join(work, repo);
    try {
      execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', '--', `https://github.com/${owner}/${repo}.git`, dir], { stdio: 'pipe' });
      const at = execFileSync('git', ['rev-list', '-1', `--before=${cutoff}T00:00:00Z`, 'HEAD'], { cwd: dir }).toString().trim();
      let seen;
      const product = await analyzeRepo({ owner, repo }, { at, maxBytes: 150e6, inspect: x => { seen = x; } });
      const { walk, objects, identifier } = seen;
      const paths = listFiles(makeTreeReader(objects), parseCommit(objects.get(at).data).tree).map(f => f.path);
      const vendored = paths.filter(p => VENDORED.test(p) && classifyPath(p));
      const notCode = paths.filter(p => !['code', 'test', undefined].includes(classifyPath(p)?.kind));
      const before = moved.moves;
      const followed = moved.walkHistory({ objects, head: at, identify: identifier.identify, keepPath: p => classifyPath(p) !== null });
      const summary = (w, exclude = []) => summarise(w, identifier, { head: at, repo: { owner, repo }, exclude: new Set(exclude) });
      const tf = (w, exclude) => { const s = repoSummary(summary(w, exclude)); return `${s.truckFactor} (${s.files} files)`; };
      console.log(`${owner}/${repo} @ ${at.slice(0, 7)}: developers ${developers} | product ${repoSummary(product).truckFactor}`
        + ` | without the generated-file filter ${tf(walk)} | without vendored (${vendored.length}) ${tf(walk, vendored)}`
        + ` | code and tests only ${tf(walk, notCode)} | moves followed (${moved.moves - before}) ${tf(followed)}`);
      console.log(`  % of files with an author after removing 0,1,2,… people: ${coverage(summary(walk))} | moves followed: ${coverage(summary(followed))}`);
    } catch (e) {
      console.log(`${owner}/${repo}: could not measure: ${e.code || ''} ${e.message.split('\n')[0]}`);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
