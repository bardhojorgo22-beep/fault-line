// The year-by-year view on a hand-made log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeline } from '../timeline.js';

const at = year => Date.UTC(year, 5, 1) / 1000;

test('each year is measured with what existed by then; quiet years repeat; deletions count', () => {
  const log = [
    { ts: 0, who: 0, changes: [] }, // a broken clock must not start the chart in 1970
    { ts: at(2020), who: 0, changes: [['a', 'A'], ['b', 'A']] },
    ...Array.from({ length: 6 }, () => ({ ts: at(2022), who: 1, changes: [['a', 'M']] })),
    { ts: at(2023), who: 0, changes: [['b', 'D']] },
  ];
  assert.deepEqual(timeline(log), [
    { year: 2020, files: 2, soleShare: 1, truckFactor: 1, people: 1 },
    { year: 2021, files: 2, soleShare: 1, truckFactor: 1, people: 1 },
    // a: creator DOA 3.293+1.098+0.164-0.321*ln 7 = 3.930; other 3.293+6*0.164-0.321*ln 2 = 4.055: both authors.
    // Removing person 0 (two files) leaves one of two files with an author, which is still half: remove person 1 too.
    { year: 2022, files: 2, soleShare: 0.5, truckFactor: 2, people: 2 },
    { year: 2023, files: 1, soleShare: 0, truckFactor: 2, people: 2 },
  ]);
  assert.deepEqual(timeline([]), []);
});
