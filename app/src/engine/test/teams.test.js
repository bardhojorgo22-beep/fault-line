import { test } from 'node:test';
import assert from 'node:assert/strict';
import { userTeamsQuery, parseUserTeams, teamsFromResponses } from '../teams.js';

// Response shape as returned by the Teamwork Graph for atlassianUserInTeams (DEVLOG 2026-12-12, stage 5b).
const T = (id, name) => ({ node: { __typename: 'AtlassianTeam', id: `ari:cloud:identity::team/${id}`, displayName: name } });
const body = (...edges) => ({ data: { atlassianUserInTeams: { edges } } });

test('userTeamsQuery: named operation, identity ARI, first 25, only team id and name', () => {
  const q = userTeamsQuery('557058:abc');
  assert.match(q, /^query faultline_userteams \{/);
  assert.match(q, /atlassianUserInTeams\(userId: "ari:cloud:identity::user\/557058:abc", first: 25\)/);
  assert.match(q, /\.\.\. on AtlassianTeam \{ id displayName \}/);
  assert.doesNotMatch(q, /email|members/i);
});

test('parseUserTeams: teams kept, non-team nodes skipped, missing name labelled, unusable bodies are null', () => {
  assert.deepEqual(parseUserTeams(body(T('t1', 'Payments'), { node: { __typename: 'Other' } }, { node: { __typename: 'AtlassianTeam', id: 'ari:cloud:identity::team/t2' } }, null)),
    [{ id: 'ari:cloud:identity::team/t1', name: 'Payments' }, { id: 'ari:cloud:identity::team/t2', name: 'Unnamed team' }]);
  assert.deepEqual(parseUserTeams(body()), []);
  assert.equal(parseUserTeams({ errors: [{ message: 'denied' }], data: null }), null);
  assert.equal(parseUserTeams({ errors: [{ message: 'partial' }], data: { atlassianUserInTeams: { edges: [] } } }), null);
  assert.equal(parseUserTeams({ data: { atlassianUserInTeams: null } }), null);
  assert.equal(parseUserTeams(null), null);
  // the pre-fix state seen in stage 5b (an empty response list) parses as "no teams", not as a failure
  assert.deepEqual(parseUserTeams({ data: { atlassianUserInTeams: { edges: [] } } }), []);
});

test('teamsFromResponses: one team per person (biggest first), teams under 2 members dropped, failures counted', () => {
  const r = teamsFromResponses([
    { accountId: 'a', body: body(T('big', 'Platform'), T('small', 'Guild')) },
    { accountId: 'b', body: body(T('big', 'Platform')) },
    { accountId: 'c', body: body(T('big', 'Platform')) },
    { accountId: 'd', body: body(T('small', 'Guild'), T('solo', 'Just me')) },
    { accountId: 'e', body: { errors: [{ message: 'x' }] } },
    { accountId: 'f', body: null },
  ]);
  assert.equal(r.failed, 2);
  // Platform (a, b, c) is bigger than Guild (a, d). Guild keeps only d once a is taken, so it is dropped; "Just me" has one member.
  assert.deepEqual(r.teams, [{ id: 'big', name: 'Platform', members: ['a', 'b', 'c'] }]);
});

test('teamsFromResponses: ties broken by name, deterministic', () => {
  const rs = [
    { accountId: 'a', body: body(T('z', 'Zeta'), T('y', 'Alpha')) },
    { accountId: 'b', body: body(T('z', 'Zeta'), T('y', 'Alpha')) },
    { accountId: 'c', body: body(T('z', 'Zeta')) },
    { accountId: 'd', body: body(T('z', 'Zeta')) },
    { accountId: 'e', body: body(T('y', 'Alpha')) },
    { accountId: 'f', body: body(T('y', 'Alpha')) },
  ];
  const r = teamsFromResponses(rs);
  assert.deepEqual(r.teams.map(t => [t.name, t.members]), [['Alpha', ['a', 'b', 'e', 'f']], ['Zeta', ['c', 'd']]]);
  assert.deepEqual(teamsFromResponses([...rs]).teams, r.teams);
  assert.deepEqual(teamsFromResponses([]), { teams: [], failed: 0 });
});
