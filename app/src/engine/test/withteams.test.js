import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withTeams } from '../index.js';

const g = {
  people: [
    { id: 'p1', accountId: 'a1', teamId: null },
    { id: 'p2', accountId: 'a2', teamId: 't-syn-x' },
    { id: 'p3', accountId: 'a3', teamId: 't-twg-old' },
    { id: 'p4', teamId: null },
  ],
  teams: [{ id: 't-syn-x', name: 'X (synthetic)' }, { id: 't-twg-old', name: 'Old' }],
  workItems: [], edges: [],
};

test('withTeams applies teams, keeps synthetic teams, replaces earlier Teamwork Graph teams, does not mutate', () => {
  const out = withTeams(g, [{ id: 'T1', name: 'Platform', members: ['a1', 'a2', 'a3', 'zz'] }]);
  const team = id => out.people.find(p => p.id === id).teamId;
  assert.equal(team('p1'), 't-twg-T1');
  assert.equal(team('p2'), 't-syn-x'); // an existing synthetic team wins
  assert.equal(team('p3'), 't-twg-T1'); // the old TWG team is replaced
  assert.equal(team('p4'), null);
  assert.deepEqual(out.teams.map(t => t.id), ['t-syn-x', 't-twg-T1']);
  assert.equal(g.people[0].teamId, null); // input untouched
  assert.equal(g.people[2].teamId, 't-twg-old');
});

test('withTeams with no teams clears earlier Teamwork Graph teams only', () => {
  const out = withTeams(g, []);
  assert.deepEqual(out.teams.map(t => t.id), ['t-syn-x']);
  assert.equal(out.people.find(p => p.id === 'p3').teamId, null);
});
