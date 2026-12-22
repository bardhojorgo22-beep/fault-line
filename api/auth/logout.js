// POST /api/auth/logout - revoke the token at GitHub and drop the cookie.
import { config, session, clearCookie, SESSION } from '../_lib/session.js';
import { send, refuse, sameOrigin } from '../_lib/http.js';
import { revoke } from '../_lib/github.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return refuse(res, 405, 'method', 'Use POST.');
  if (!sameOrigin(req)) return refuse(res, 403, 'origin', 'This request did not come from the site.');
  const cfg = config();
  const signedIn = session(req, cfg);
  // The cookie goes either way; a token GitHub could not be told about still expires on its own.
  if (signedIn) await revoke(cfg, signedIn.t).catch(() => {});
  res.setHeader('Set-Cookie', clearCookie(SESSION));
  send(res, 204);
}
