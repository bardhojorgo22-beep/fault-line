// GET /api/auth/callback - GitHub sends the visitor back here. The state must match the one sealed in this browser's
// cookie before anything else happens. The token goes into the session cookie and nowhere else.
import { config, seal, unseal, setCookie, clearCookie, readCookie, sameText, SESSION, OAUTH } from '../_lib/session.js';
import { redirect, refuse } from '../_lib/http.js';
import { exchangeCode, userLogin, revoke } from '../_lib/github.js';

const MAX_AGE = 8 * 3600;

export default async function handler(req, res) {
  if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.');
  const cfg = config();
  if (!cfg) return refuse(res, 404, 'unavailable', 'Signing in is not set up on this server.');
  const query = new URL(req.url, 'http://localhost').searchParams;
  const done = clearCookie(OAUTH);
  const cookie = readCookie(req, OAUTH);
  const started = cookie && unseal(OAUTH, cookie, cfg.secret);
  if (!started || !query.get('state') || !sameText(query.get('state'), started.s)) return redirect(res, '/#/signin/failed', done);
  if (!query.get('code')) return redirect(res, '/#/signin/cancelled', done);
  try {
    const { token, expiresIn } = await exchangeCode(cfg, query.get('code'), started.v);
    if (!expiresIn) { // the app must have "Expire user authorization tokens" on
      await revoke(cfg, token).catch(() => {});
      console.error('sign-in refused: the GitHub App issued a token that does not expire');
      return redirect(res, '/#/signin/failed', done);
    }
    const maxAge = Math.min(expiresIn, MAX_AGE);
    const sealed = seal(SESSION, { t: token, l: await userLogin(token), x: Math.floor(Date.now() / 1000) + maxAge }, cfg.secret);
    return redirect(res, '/#/yours', [setCookie(SESSION, sealed, maxAge), done]);
  } catch (e) {
    console.error('sign-in failed:', e?.name, e?.status ?? '', e?.reason ?? '');
    // A wrong client ID, secret or callback address is the server's fault, not the visitor's: say so.
    const setup = ['incorrect_client_credentials', 'redirect_uri_mismatch'].includes(e?.reason);
    return redirect(res, setup ? '/#/signin/setup' : '/#/signin/failed', done);
  }
}
