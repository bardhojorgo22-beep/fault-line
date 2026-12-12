// service.js readTeams against a scripted Teamwork Graph (as the user, batches of 5, warnings, never throws).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backend, memoryKvs, installForge } from './fakes.js';

const be = backend();
const store = memoryKvs();
installForge(be, store);
const { readTeams } = await import('../service.js');

const T = (id, name) => ({ node: { __typename: 'AtlassianTeam', id: `ari:cloud:identity::team/${id}`, displayName: name } });
const teamsOf = { a: [T('p', 'Platform')], b: [T('p', 'Platform')], c: [T('p', 'Platform'), T('q', 'Quality')], d: [T('q', 'Quality')], e: [T('q', 'Quality')], f: [], g: 'error' };
be.on('POST', '/graphql', ({ body }) => {
  const id = /identity::user\/([^"]+)"/.exec(body.query)[1];
  return teamsOf[id] === 'error' ? [200, { errors: [{ message: 'not allowed' }], data: null }] : [200, { data: { atlassianUserInTeams: { edges: teamsOf[id] } } }];
});

test('readTeams: one query per person AS THE USER, teams assigned, failures reported as a warning', async () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const r = await readTeams(ids);
  const graphCalls = be.calls.filter(c => c.product === 'graph');
  assert.equal(graphCalls.length, 7);
  assert.ok(graphCalls.every(c => c.as === 'user'), 'Teamwork Graph must be read as the user');
  assert.ok(graphCalls.every(c => /^query faultline_userteams /.test(c.body.query)));
  assert.deepEqual(r.teams, [
    { id: 'p', name: 'Platform', members: ['a', 'b', 'c'] },
    { id: 'q', name: 'Quality', members: ['d', 'e'] },
  ]);
  assert.equal(r.warning, 'Teams could not be read for 1 person(s).');
  assert.equal(be.calls.some(c => c.as === 'app'), false);
});

test('readTeams: no people means no calls; a missing user consent becomes a warning, not an error', async () => {
  be.calls.length = 0;
  assert.deepEqual(await readTeams([]), { teams: [] });
  assert.equal(be.calls.length, 0);
  const saved = be.api.asUser;
  be.api.asUser = () => ({ requestTeamworkGraph: async () => { throw Object.assign(new Error('auth'), { name: 'NEEDS_AUTHENTICATION_ERR' }); } });
  try {
    const r = await readTeams(['a']);
    assert.deepEqual(r.teams, []);
    assert.match(r.warning, /needs your permission to read the Teamwork Graph/);
  } finally { be.api.asUser = saved; }
});
