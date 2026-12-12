// Teamwork Graph team read: parsing and team assignment, pure (the request itself is in service.js readTeams).

/** The GraphQL query sent per person, as the signed-in user. */
export const userTeamsQuery = accountId =>
  `query faultline_userteams { atlassianUserInTeams(userId: "ari:cloud:identity::user/${accountId}", first: 25) { edges { node { __typename ... on AtlassianTeam { id displayName } } } } }`;

/**
 * Teams from one response body: [{ id, name }] or null when the response is unusable (errors, or no edges array).
 * Nodes that are not teams (no id) are skipped.
 */
export function parseUserTeams(body) {
  const edges = body?.data?.atlassianUserInTeams?.edges;
  if (body?.errors?.length || !Array.isArray(edges)) return null;
  return edges.map(e => e?.node).filter(t => t?.id).map(t => ({ id: t.id, name: t.displayName || 'Unnamed team' }));
}

/**
 * From [{ accountId, body }] to { teams: [{ id, name, members }], failed }.
 * Each person is placed in ONE team: the team with the most scanned members (ties by name). A team needs at least
 * two scanned members, because a team of one adds nothing to team scenarios. Team ids are the last ARI segment.
 */
export function teamsFromResponses(responses) {
  const byTeam = new Map(); // team ARI -> { name, members: Set }
  let failed = 0;
  for (const { accountId, body } of responses) {
    const list = parseUserTeams(body);
    if (!list) { failed++; continue; }
    for (const t of list) {
      if (!byTeam.has(t.id)) byTeam.set(t.id, { name: t.name, members: new Set() });
      byTeam.get(t.id).members.add(accountId);
    }
  }
  const ranked = [...byTeam.entries()].sort((a, b) => b[1].members.size - a[1].members.size || (a[1].name < b[1].name ? -1 : a[1].name > b[1].name ? 1 : 0));
  const assigned = new Set();
  const teams = [];
  for (const [ari, t] of ranked) {
    const members = [...t.members].filter(m => !assigned.has(m));
    if (members.length < 2) continue;
    members.forEach(m => assigned.add(m));
    teams.push({ id: ari.split('/').pop(), name: t.name, members });
  }
  return { teams, failed };
}
