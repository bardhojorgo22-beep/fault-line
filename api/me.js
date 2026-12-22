// GET /api/me - what the page needs to know about signing in. Never includes the token.
import { config, session } from './_lib/session.js';
import { send, refuse } from './_lib/http.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return refuse(res, 405, 'method', 'Use GET.');
  const cfg = config();
  if (!cfg) return send(res, 200, { available: false });
  const signedIn = session(req, cfg);
  send(res, 200, { available: true, signedIn: !!signedIn, login: signedIn?.l, installUrl: `https://github.com/apps/${cfg.slug}/installations/new` });
}
