// Scan result -> engine -> handover, on a hand-made repository of seven files whose outcome can be worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toEngineGraph, repoSummary, REPO_CONFIG } from '../repograph.js';
import { handoverPlan, planToMarkdown } from '../handover.js';
import { simulate } from '../../app/src/engine/cascade.js';

const person = (n, inactive = false) => ({ id: `c${n}`, label: `Contributor ${n}`, inactive, last: inactive ? '2020-01-01' : '2026-01-01', authored: 0 });
const file = p => ({ p, k: 'code', t: 5, r: 2, d: 10, c: 0 });
// Contributor 1 is the only author of core.js, shared.js, lone.js and old.js.
//   shared.js: Contributor 2 has changed it.          old.js: only Contributor 3 (inactive) has also changed it.
//   api.js (by Contributor 2) imports core.js.        uses.js (by the inactive Contributor 3) imports lone.js.
//   team.js is authored by Contributors 1 and 2.
const scan = {
  repo: { owner: 'example', name: 'repo' }, window: { asOf: '2026-01-02' },
  people: [person(1), person(2), person(3, true)],
  files: ['core', 'shared', 'lone', 'api', 'team', 'old', 'uses'].map(n => file(`src/${n}.js`)),
  authors: [[0, 0, 5, 4], [1, 0, 5, 4], [2, 0, 5, 4], [3, 1, 5, 4], [4, 0, 4, 2], [4, 1, 4, 2], [5, 0, 5, 4], [6, 2, 5, 4]],
  others: [[1, 1, 1], [5, 2, 3]],
  co: [], deps: [[3, 0], [6, 2]],
};
const state = (result, id) => result.affected.find(a => a.id === id)?.state ?? 'not affected';

test('summary: who holds what alone, and the truck factor', () => {
  const s = repoSummary(scan);
  assert.equal(s.soleFiles, 6); // core, shared, lone, old (c1), api (c2), uses (c3)
  assert.deepEqual(s.soleByPerson[0], [0, 1, 2, 5]);
  assert.equal(s.truckFactor, 1); // without c1 only api.js, team.js and uses.js keep an author: 3 of 7
});

test('departure: stalled without a backup, slowed with one, importers slowed, shared files only weakened', () => {
  const r = simulate(toEngineGraph(scan), { remove: { type: 'person', id: 'c1' }, config: REPO_CONFIG });
  assert.equal(state(r, 'f2'), 'stalled'); // lone.js: the only person linked to it is inactive
  assert.equal(state(r, 'f5'), 'stalled'); // old.js: an inactive person is nobody's backup
  assert.equal(state(r, 'f1'), 'delayed'); // c2 changed shared.js and can take it over
  assert.equal(state(r, 'f0'), 'delayed'); // c2 wrote a file that imports core.js, so is close enough to learn it
  assert.equal(state(r, 'f6'), 'delayed'); // uses.js imports the stalled lone.js
  assert.equal(state(r, 'f4'), 'weakened'); // team.js still has c2 as an author
});

test('handover: active successor with reasons, an inactive one is never suggested, unowned folders are said so', () => {
  const plan = handoverPlan(scan, { personId: 'c1' });
  const [folder] = plan.folders;
  assert.equal(folder.folder, 'src');
  assert.equal(folder.successor.label, 'Contributor 2');
  assert.ok(folder.successor.why.length);
  assert.equal(folder.filesFirst[0].path, 'src/core.js'); // the one other files import
  assert.deepEqual(plan.assignments.map(a => [a.file, a.to]).sort((a, b) => a[0] - b[0]), [[0, 1], [1, 1], [2, 1], [5, 1]]);
  assert.match(planToMarkdown(plan, { repo: 'example/repo', asOf: '2026-01-02' }), /Suggested successor:\*\* Contributor 2/);

  const alone = handoverPlan({ ...scan, people: [person(1), person(2, true), person(3, true)] }, { personId: 'c1' });
  assert.equal(alone.folders[0].successor, null);
  assert.ok(alone.folders[0].noSuccessorReason);
  assert.deepEqual(alone.assignments.map(a => a.to), [null, null, null, null]);
});

test('handover: a successor with a change or two is labelled as barely knowing the files', () => {
  // c1 alone writes a.js and b.js; c2 touched a.js once.
  const thinScan = { ...scan, files: [file('lib/a.js'), file('lib/b.js')], authors: [[0, 0, 5, 4], [1, 0, 5, 4]], others: [[0, 1, 1]], deps: [], co: [], people: [person(1), person(2)] };
  const [folder] = handoverPlan(thinScan, { personId: 'c1' }).folders;
  assert.equal(folder.successor.label, 'Contributor 2');
  assert.equal(folder.successor.thin, true);
  assert.match(planToMarkdown(handoverPlan(thinScan, { personId: 'c1' })), /Closest active person, but they barely know these files:\*\* Contributor 2/);
  // Named as closest, but neither the checklist nor the "after" simulation appoints them.
  assert.ok(folder.checklist.every(line => !line.includes('Contributor 2')), folder.checklist.join('|'));
  assert.ok(folder.checklist.some(line => line.includes('the new owner')));
  assert.ok(handoverPlan(thinScan, { personId: 'c1' }).assignments.every(a => a.to === null));
  thinScan.others = [[0, 1, 3]];
  const ready = handoverPlan(thinScan, { personId: 'c1' });
  assert.equal(ready.folders[0].successor.thin, false);
  assert.ok(ready.folders[0].checklist.some(line => line.includes('Contributor 2')));
  assert.ok(ready.assignments.every(a => a.to === 1));
});

test('names from the repository cannot change the layout of the downloaded plan', () => {
  const plan = { folders: [{ folder: 'pkg/__tests__', flagged: { label: 'Contributor 1', inactive: false, why: ['only author'] }, successor: null,
    noSuccessorReason: 'none', filesFirst: [{ path: 'pkg/a`b.py', why: 'x' }], checklist: ['Read __init__.py and <b>.md'] }] };
  const out = planToMarkdown(plan, { repo: 'o/r' });
  assert.ok(out.includes('## pkg/\\_\\_tests\\_\\_/'), out);
  assert.ok(out.includes('- [ ] Read \\_\\_init\\_\\_.py and \\<b\\>.md'), out);
  assert.ok(out.includes('- `` pkg/a`b.py `` (x)'), out);
});
