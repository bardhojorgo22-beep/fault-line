// POST /api/private-scan {repo, names} - a scan for a signed-in visitor. The repository's name travels in the body,
// so it does not end up in URL logs. A private repository's code is read into memory for this request and not stored.
import { lsRefs } from '../scan/gitclient.js';
import { parseRepo } from '../scan/repo-url.js';
import { config, session } from './_lib/session.js';
import { refuse, sameOrigin, readJson } from './_lib/http.js';
import { streamScan } from './_lib/stream.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return refuse(res, 405, 'method', 'Use POST.');
  if (!sameOrigin(req)) return refuse(res, 403, 'origin', 'This request did not come from the site.');
  const signedIn = session(req, config());
  if (!signedIn) return refuse(res, 401, 'signin', 'Sign in with GitHub to scan a private repository.');
  let body = null;
  try { body = await readJson(req); } catch { /* refused below */ }
  const ref = parseRepo(body?.repo);
  if (!ref) return refuse(res, 400, 'bad_input', 'Enter a GitHub repository as owner/name.');

  return streamScan(res, ref, {
    names: body.names === true,
    // A public repository is read without the visitor's token. Only one GitHub will not show anonymously gets it.
    chooseToken: async signal => {
      try { await lsRefs(ref, { signal }); return null; } catch (e) {
        if (e.code !== 'not_found') throw e;
        return signedIn.t;
      }
    },
  });
}
