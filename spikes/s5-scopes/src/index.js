// S5 spike: every person-and-work relationship we want to read (and a few writes),
// so `forge lint` can tell us the exact scope each endpoint requires.
import api, { route } from '@forge/api';

export async function handler() {
  const key = 'NW-1', id = '123', accountId = 'abc', projectKey = 'NW';
  const j = api.asApp();
  // Jira: issues with assignee / reporter / creator / links / watchers / comments
  await j.requestJira(route`/rest/api/3/search/jql?jql=${'project = NW'}&fields=assignee,reporter,creator,issuelinks,watches,comment`);
  await j.requestJira(route`/rest/api/3/issue/${key}`);
  await j.requestJira(route`/rest/api/3/issue/${key}/changelog`);
  await j.requestJira(route`/rest/api/3/issue/${key}/comment`);
  await j.requestJira(route`/rest/api/3/issue/${key}/watchers`);
  await j.requestJira(route`/rest/api/3/issue/${key}/worklog`);
  await j.requestJira(route`/rest/api/3/issueLinkType`);
  await j.requestJira(route`/rest/api/3/project/search?expand=lead`);
  await j.requestJira(route`/rest/api/3/project/${projectKey}/components`);
  await j.requestJira(route`/rest/api/3/users/search`);
  await j.requestJira(route`/rest/api/3/user?accountId=${accountId}`);
  // Jira writes (healing loop / seeding)
  await j.requestJira(route`/rest/api/3/issue`, { method: 'POST', body: '{}' });
  await j.requestJira(route`/rest/api/3/issueLink`, { method: 'POST', body: '{}' });
  await j.requestJira(route`/rest/api/3/project`, { method: 'POST', body: '{}' });

  // Confluence v2: pages, authors/owners, versions (contributors), comments, likes, children
  await j.requestConfluence(route`/wiki/api/v2/pages?body-format=atlas_doc_format`);
  await j.requestConfluence(route`/wiki/api/v2/pages/${id}`);
  await j.requestConfluence(route`/wiki/api/v2/pages/${id}/versions`);
  await j.requestConfluence(route`/wiki/api/v2/pages/${id}/footer-comments`);
  await j.requestConfluence(route`/wiki/api/v2/pages/${id}/inline-comments`);
  await j.requestConfluence(route`/wiki/api/v2/pages/${id}/likes/users`);
  await j.requestConfluence(route`/wiki/api/v2/pages/${id}/children`);
  await j.requestConfluence(route`/wiki/api/v2/spaces`);
  await j.requestConfluence(route`/wiki/rest/api/user?accountId=${accountId}`);
  // Confluence writes (handover doc draft / seeding)
  await j.requestConfluence(route`/wiki/api/v2/pages`, { method: 'POST', body: '{}' });
  await j.requestConfluence(route`/wiki/api/v2/spaces`, { method: 'POST', body: '{}' });
  return 'ok';
}
