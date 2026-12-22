// GET /api/auth/login - start the GitHub sign-in. Also the app's "Setup URL", so choosing repositories on GitHub
// lands the visitor back here; anything GitHub adds to the address is ignored.
import { config, seal, setCookie, random, challengeOf, OAUTH } from '../_lib/session.js';
import { redirect, refuse } from '../_lib/http.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.');
  const cfg = config();
  if (!cfg) return refuse(res, 404, 'unavailable', 'Signing in is not set up on this server.');
  const state = random();
  const verifier = random();
  const cookie = seal(OAUTH, { s: state, v: verifier, x: Math.floor(Date.now() / 1000) + 600 }, cfg.secret);
  const query = new URLSearchParams({ client_id: cfg.clientId, state, code_challenge: challengeOf(verifier), code_challenge_method: 'S256' });
  redirect(res, `https://github.com/login/oauth/authorize?${query}`, setCookie(OAUTH, cookie, 600));
}
