// GET /api/repos - the signed-in visitor's repositories that the app may read. Not cached, not stored.
import { config, session, clearCookie, SESSION } from './_lib/session.js';
import { send, refuse } from './_lib/http.js';
import { listRepos } from './_lib/github.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.');
  const signedIn = session(req, config());
  if (!signedIn) return refuse(res, 401, 'signin', 'Sign in with GitHub to see your repositories.');
  try {
    send(res, 200, await listRepos(signedIn.t));
  } catch (e) {
    if (e?.status === 401) {
      res.setHeader('Set-Cookie', clearCookie(SESSION));
      return refuse(res, 401, 'signin', 'Your sign-in has expired. Sign in again.');
    }
    console.error('listing repositories failed:', e?.name, e?.status ?? '');
    refuse(res, 502, 'github', 'GitHub could not list your repositories just now. Try again in a minute.');
  }
}
