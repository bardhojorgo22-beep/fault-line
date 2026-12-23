// Who else has changed a file decides whether it stalls: everyone still active must reach the engine, however many
// people who have left changed it first. Built from a real git repository with invented people.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parsePack } from '../pack.js';
import { analyzeHistory } from '../analyze.js';
import { toEngineGraph, REPO_CONFIG } from '../repograph.js';
import { handoverPlan } from '../handover.js';
import { repoDataset } from '../../web/src/data/repo.js';
import { simulate } from '../../app/src/engine/cascade.js';
import { hasGit } from './fixture.js';

const skip = hasGit() ? false : 'git is not installed';

function history() {
  const dir = mkdtempSync(join(tmpdir(), 'fault-line-others-'));
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
  const git = (args, who, when, input) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], {
    cwd: dir, input, maxBuffer: 64e6, stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: `${who} Synthetic`, GIT_AUTHOR_EMAIL: `${who.toLowerCase()}@example.com`, GIT_COMMITTER_NAME: `${who} Synthetic`, GIT_COMMITTER_EMAIL: `${who.toLowerCase()}@example.com`, GIT_AUTHOR_DATE: `${when} +0000`, GIT_COMMITTER_DATE: `${when} +0000` },
  });
  git(['init', '-q', '-b', 'main'], 'Ada', 0);
  mkdirSync(join(dir, 'lib'));
  let day = 0;
  const change = (who, year) => {
    appendFileSync(join(dir, 'lib/core.js'), `// ${who} ${++day}\n`);
    const when = Date.UTC(year, 0, 1) / 1000 + day * 86400;
    git(['add', '-A'], who, when);
    git(['commit', '-q', '-m', 'change'], who, when);
  };
  for (let i = 0; i < 10; i++) change('Ada', 2022);
  for (const who of ['Pa', 'Pb', 'Pc', 'Pd']) change(who, 2022); // gone by the time of the newest commit
  for (const who of ['Qu', 'Ro']) change(who, 2024); // still active, one change each, and listed last by score
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim();
  const pack = git(['pack-objects', '-q', '--stdout', '--revs', '--filter=blob:none'], 'Ada', 0, `${head}\n`);
  return { head, objects: parsePack(pack).objects };
}

test('every active non-author is listed, a few who left, and the rest are counted', { skip }, () => {
  const { head, objects } = history();
  const scan = analyzeHistory({ objects, head, repo: { owner: 'example', repo: 'others' } });
  assert.equal(scan.authors.length, 1);
  const [, ada] = scan.authors[0];
  const listed = scan.others.map(([, p]) => scan.people[p]);
  assert.equal(listed.filter(p => !p.inactive).length, 2);
  assert.equal(listed.filter(p => p.inactive).length, 3);
  assert.equal(scan.files[0].u, 1);

  const result = simulate(toEngineGraph(scan), { remove: { type: 'person', id: scan.people[ada].id }, config: REPO_CONFIG });
  assert.equal(result.summary.stalled, 0, 'two active people have changed it');
  assert.equal(result.summary.delayed, 1);

  // The share of changes counts the people who are not listed too: 10 of 16.
  const [folder] = handoverPlan(scan, { personId: scan.people[ada].id }).folders;
  assert.ok(folder.flagged.why.includes('Made 63% of the counted changes in this folder'), folder.flagged.why.join('|'));

  const ds = repoDataset(scan);
  const also = ds.detail('f0', `person:${scan.people[ada].id}`).rows.find(([name]) => name === 'Also changed it')[1];
  assert.equal(also.length, 6);
  assert.match(also[0], /^Contributor \d+$/, 'active people come first');
  assert.match(also[1], /^Contributor \d+$/);
  assert.equal(also.at(-1), 'and 1 more');
});
