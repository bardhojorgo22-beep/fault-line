import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SCAN_CAP, scanTotal, capWarning, publicJob, scanProgressText } from '../scanprogress.js';

const job = over => ({ status: 'running', phase: 'work items', startedBy: 'acc-starter', startedAt: '2026-12-12T14:00:00.000Z', cap: SCAN_CAP, siteTotal: 48388, total: 1000, issues: 200, linksDone: 0, aclDone: 0, pagesDone: 0, pageCount: null, ...over });

test('SCAN_CAP is 1000 and is defined in exactly one source file', () => {
  assert.equal(SCAN_CAP, 1000);
  const dirs = [new URL('../../', import.meta.url), new URL('../', import.meta.url), new URL('../../../static/app/src/', import.meta.url)];
  const defs = [];
  for (const d of dirs) for (const f of readdirSync(d).filter(n => n.endsWith('.js'))) {
    if (/SCAN_CAP\s*=/.test(readFileSync(new URL(f, d), 'utf8'))) defs.push(f);
  }
  assert.deepEqual(defs, ['scanprogress.js']);
});

test('scanTotal: the cap, the site total when smaller, the cap when the total is unknown', () => {
  assert.equal(scanTotal(48388), 1000);
  assert.equal(scanTotal(150), 150);
  assert.equal(scanTotal(0), 0);
  assert.equal(scanTotal(null), 1000);
  assert.equal(capWarning(1000, 48388), 'Only the 1000 most recently updated work items were scanned (of about 48388).');
  assert.equal(capWarning(1000, null), 'Only the 1000 most recently updated work items were scanned.');
});

test('publicJob: exact counts only for the person who started the scan', () => {
  const mine = publicJob(job(), 'acc-starter');
  assert.equal(mine.mine, true);
  assert.deepEqual([mine.done, mine.total, mine.scanned, mine.cap, mine.siteTotal], [200, 1000, 200, 1000, 48388]);
  for (const who of ['acc-other', null, undefined]) {
    const other = publicJob(job(), who);
    assert.equal(other.mine, false);
    for (const k of ['done', 'total', 'scanned', 'cap', 'siteTotal', 'ms']) assert.equal(k in other, false, `${k} leaked to ${who}`);
    assert.equal(other.percent, 4); // (0 + 200/1000) / 5 phases
  }
  assert.equal(publicJob(null, 'x'), null);
});

test('publicJob: percent runs 0..100 across the phases', () => {
  assert.equal(publicJob(job({ issues: 0 }), 'x').percent, 0);
  assert.equal(publicJob(job({ phase: 'access lists', issues: 1000, aclDone: 500 }), 'x').percent, 50);
  assert.equal(publicJob(job({ phase: 'done', status: 'done' }), 'x').percent, 100);
});

test('scanProgressText: "N of M", the cap note while reading work items, resume note, percentage for others', () => {
  const mine = publicJob(job(), 'acc-starter');
  assert.equal(scanProgressText(mine),
    'Scanning (work items): 200 of 1000 (capped at the 1000 most recently updated of about 48388) · 200 work items so far. Keep this page open; if you close it, the scan resumes next time.');
  assert.match(scanProgressText(mine, '12/12/2026, 3:04:10 PM'), /^Scanning \(resumed; you started it at 12\/12\/2026, 3:04:10 PM\) \(work items\): 200 of 1000/);
  // small site: no cap note
  assert.equal(scanProgressText(publicJob(job({ siteTotal: 150, total: 150, issues: 100 }), 'acc-starter')).includes('capped'), false);
  // later phase: no cap note, counts of that phase
  assert.match(scanProgressText(publicJob(job({ phase: 'access lists', issues: 1000, aclDone: 300 }), 'acc-starter')), /^Scanning \(access lists\): 300 of 1000 · 1000 work items so far/);
  // someone else
  assert.equal(scanProgressText(publicJob(job(), 'acc-other')), 'Scanning (work items): 4%.');
});
