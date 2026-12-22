// Hand-worked examples. ln(2)=0.693147, ln(4)=1.386294, ln(5)=1.609438, ln(21)=3.044522, ln(42)=3.737670, ln(61)=4.110874.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doa, fileAuthorship, truckFactorOf } from '../doa.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.0005, `${actual} != ${expected}`);
const A = 0; const B = 1;
const byPerson = rows => Object.fromEntries(rows.map(r => [r.person, r]));

test('creator with 3 changes, another with 1: only the creator is an author', () => {
  const r = byPerson(fileAuthorship(new Map([[A, 3], [B, 1]]), A));
  near(r[A].doa, 4.6605); // 3.293 + 1.098 + 0.164*3 - 0.321*ln(2)
  near(r[B].doa, 3.0120); // 3.293 + 0.164 - 0.321*ln(4)
  assert.equal(r[A].author, true);
  assert.equal(r[B].author, false); // below 3.293
  near(r[B].share, 0.6463);
});

test('creator with 1 change, another with 4: both pass 3.293 and 0.75, so both are authors', () => {
  const r = byPerson(fileAuthorship(new Map([[A, 1], [B, 4]]), A));
  near(r[A].doa, 4.0384); // 3.293 + 1.098 + 0.164 - 0.321*ln(5)
  near(r[B].doa, 3.7265); // 3.293 + 0.656 - 0.321*ln(2)
  near(r[B].share, 0.9228);
  assert.deepEqual([r[A].author, r[B].author], [true, true]);
});

test('creator overtaken by 20 changes: over 3.293 but under 0.75 of the top score, so no longer an author', () => {
  const r = byPerson(fileAuthorship(new Map([[A, 1], [B, 20]]), A));
  near(r[A].doa, 3.5777); // 3.293 + 1.098 + 0.164 - 0.321*ln(21)
  near(r[B].doa, 6.3505); // 3.293 + 0.164*20 - 0.321*ln(2)
  near(r[A].share, 0.5634);
  assert.deepEqual([r[A].author, r[B].author], [false, true]);
});

test('after 60 changes by others the creator falls under 3.293', () => {
  near(doa({ fa: true, dl: 1, ac: 60 }), 3.2354); // 3.293 + 1.098 + 0.164 - 0.321*ln(61)
  near(doa({ fa: false, dl: 20, ac: 41 }), 5.3732); // 3.293 + 0.164*20 - 0.321*ln(42)
});

test('truck factor: remove the biggest author until fewer than half the files have one', () => {
  // f1:{A} f2:{A} f3:{A,B} f4:{B} f5:{C}. Removing A leaves 3 of 5 covered (60%); removing B leaves 1 of 5 (20%).
  const t = truckFactorOf([[0], [0], [0, 1], [1], [2]]);
  assert.equal(t.factor, 2);
  assert.deepEqual(t.removed, [0, 1]);
  assert.equal(t.covered, 1);
});

test('truck factor: exactly half covered is not yet "under 50%"', () => {
  // Removing A leaves 2 of 4 (exactly half), so one more (B, lower index than C) goes too.
  assert.equal(truckFactorOf([[0], [0], [1], [2]]).factor, 2);
});

test('truck factor: 0 when most files have no author to begin with', () => {
  assert.equal(truckFactorOf([[], [], [0]]).factor, 0);
  assert.equal(truckFactorOf([]).factor, 0);
});
