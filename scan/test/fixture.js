// A small real git repository built at test time with invented people, packed the way GitHub sends a blobless fetch.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, appendFileSync, chmodSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

export const PEOPLE = {
  ada: ['Ada Synthetic', 'ada@example.com'],
  bo: ['Bo Synthetic', 'bo@example.com'],
  cy: ['Cy Synthetic', 'cy@example.com'],
  adaOld: ['Ada Synthetic', 'ada.old@example.org'],
  bot: ['dependabot[bot]', '49699333+dependabot[bot]@users.noreply.github.com'],
};

export const hasGit = () => { try { execFileSync('git', ['--version']); return true; } catch { return false; } };

export function buildFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'fault-line-fixture-'));
  // Each repository made here is small, but a few thousand of them use up every inode of a tmpfs /tmp.
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
  let clock = Date.UTC(2024, 0, 1) / 1000;
  const git = (args, who = 'ada', input) => {
    const [name, email] = PEOPLE[who];
    clock += 3600 * 24 * 7;
    return execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir, input, maxBuffer: 64e6, stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: `${clock} +0000`, GIT_COMMITTER_DATE: `${clock} +0000` },
    });
  };
  const write = (path, content) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), content); };
  const append = (path, content) => appendFileSync(join(dir, path), content);
  const commit = (who, msg = 'change') => { git(['add', '-A'], who); git(['commit', '-q', '--allow-empty', '-m', msg], who); };

  git(['init', '-q', '-b', 'main']);
  write('src/a.js', "import { b } from './b.js';\nexport const a = b;\n");
  write('src/b.js', 'export const b = 1;\n');
  write('docs/x.md', '# x\n');
  for (let i = 0; i < 40; i++) write(`src/many/file-${String(i).padStart(2, '0')}.js`, `export const n${i} = ${i};\n`);
  commit('ada', 'start');
  append('src/a.js', '// bo was here\n'); commit('bo');
  git(['mv', 'src/b.js', 'src/c.js']); commit('ada', 'rename b to c');
  write('package.json', '{"name":"fixture"}\n'); commit('bot', 'add package.json');
  git(['checkout', '-q', '-b', 'side']);
  write('src/d.js', 'export const d = 4;\n'); commit('cy', 'add d on a branch');
  git(['checkout', '-q', 'main']);
  append('src/a.js', '// ada again\n'); commit('adaOld', 'ada from an old address');
  git(['merge', '-q', '--no-ff', '-m', 'merge side', 'side'], 'ada');
  git(['rm', '-q', 'docs/x.md'], 'bo'); commit('bo', 'remove docs');
  write('docs/x.md', '# x again\n'); commit('cy', 'bring docs back');
  try { chmodSync(join(dir, 'src/c.js'), 0o755); git(['update-index', '--chmod=+x', 'src/c.js']); commit('bo', 'make c executable'); } catch { /* no exec bit here */ }
  try { symlinkSync('a.js', join(dir, 'src/link.js')); commit('cy', 'add a symlink'); } catch { /* no symlinks here */ }
  for (let i = 0; i < 12; i++) { append(`src/many/file-${String(i).padStart(2, '0')}.js`, '// more\n'); commit(i % 2 ? 'bo' : 'ada'); }

  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim();
  const pack = git(['pack-objects', '-q', '--stdout', '--revs', '--delta-base-offset', '--filter=blob:none'], 'ada', `${head}\n`);
  return { dir, head, pack, git };
}
