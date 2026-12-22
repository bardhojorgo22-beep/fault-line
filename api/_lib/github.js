// The few GitHub calls sign-in needs. Tokens and secrets go in headers and request bodies, never in a URL, and
// redirects are refused so they cannot be carried elsewhere.
const API = 'https://api.github.com';
const AGENT = 'fault-line';

const call = (url, init) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });

export class GitHubError extends Error {
  constructor(status) { super(`GitHub answered ${status}`); this.name = 'GitHubError'; this.status = status; }
}

/** Swap the one-time code for a user access token. The PKCE verifier proves this browser started the sign-in. */
export async function exchangeCode({ clientId, clientSecret }, code, verifier) {
  const res = await call('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'User-Agent': AGENT },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, code_verifier: verifier }),
  });
  const body = res.ok ? await res.json() : null;
  if (!body || !/^[A-Za-z0-9_]+$/.test(body.access_token || '')) {
    // GitHub answers a bad request with a fixed error code; a 404 means it does not know the client ID.
    const reason = res.status === 404 ? 'incorrect_client_credentials' : /^[a-z_]{1,60}$/.test(body?.error || '') ? body.error : '';
    throw Object.assign(new GitHubError(res.status), { reason });
  }
  return { token: body.access_token, expiresIn: Number(body.expires_in) || 0 };
}

async function get(token, path) {
  const res = await call(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': AGENT },
  });
  if (!res.ok) throw new GitHubError(res.status);
  return res.json();
}

export const userLogin = async token => String((await get(token, '/user')).login);

/** The repositories this visitor has let the app read: names and whether each is private, newest push first. */
export async function listRepos(token, limit = 500) {
  const installations = [];
  for (let page = 1; page <= 3; page++) {
    const { installations: batch } = await get(token, `/user/installations?per_page=100&page=${page}`);
    installations.push(...batch);
    if (batch.length < 100) break;
  }
  const repos = [];
  for (const installation of installations) {
    for (let page = 1; repos.length < limit; page++) {
      const { repositories } = await get(token, `/user/installations/${Number(installation.id)}/repositories?per_page=100&page=${page}`);
      repos.push(...repositories.map(r => ({ name: String(r.full_name), private: !!r.private, pushed: String(r.pushed_at || '') })));
      if (repositories.length < 100) break;
    }
  }
  repos.sort((a, b) => b.pushed.localeCompare(a.pushed) || a.name.localeCompare(b.name));
  return { repos: repos.slice(0, limit).map(r => ({ name: r.name, private: r.private })), truncated: repos.length >= limit };
}

/** Make the token useless at once, on sign-out. */
export async function revoke({ clientId, clientSecret }, token) {
  await call(`${API}/applications/${encodeURIComponent(clientId)}/token`, {
    method: 'DELETE',
    headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': AGENT },
    body: JSON.stringify({ access_token: token }),
  });
}
