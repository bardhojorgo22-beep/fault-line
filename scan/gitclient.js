// Minimal git smart-HTTP client (protocol v2) for GitHub repositories. No git binary. Public repositories need no
// token; `auth` is a signed-in visitor's token, sent only to https://github.com in a header.
//  - lsRefs:      find HEAD (and the branch it points at)
//  - fetchPack:   one request that returns commits + trees only (filter blob:none) for the newest `depth` commits,
//                 or, for fetchBlobs, exactly the file contents asked for by object id.
// Contributor emails are in the commit objects this returns; they are only ever used in memory by analyze.js.
import { pkt, FLUSH, DELIM, concat, readPkts, text } from './pkt.js';
import { parsePack, PackTooLarge, PACK_LIMITS } from './pack.js';

export { parseRepo } from './repo-url.js';

const HOST = 'https://github.com';
const AGENT = 'git/2.43.0';

export class ScanError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

const bodyOf = (command, args) => concat([
  pkt(`command=${command}\n`), pkt(`agent=${AGENT}\n`), pkt('object-format=sha1\n'), DELIM,
  ...args.map(a => pkt(`${a}\n`)), FLUSH,
]);

const MISSING = 'Repository not found, or it is private.';
const NO_ACCESS = 'Fault Line has not been given access to this repository, or it does not exist.';

async function post({ owner, repo }, body, { fetchImpl = fetch, signal, maxBytes = Infinity, timeoutMs = 45000, auth = null } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new ScanError('timeout', 'GitHub took too long to answer. A very large repository does not fit here: try a smaller one.')), timeoutMs);
  const onAbort = () => ctl.abort(signal.reason);
  if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
  let res;
  const missing = () => (auth ? new ScanError('no_access', NO_ACCESS) : new ScanError('not_found', MISSING));
  const headers = { 'Content-Type': 'application/x-git-upload-pack-request', Accept: 'application/x-git-upload-pack-result', 'Git-Protocol': 'version=2', 'User-Agent': AGENT };
  if (auth) headers.Authorization = `Basic ${Buffer.from(`x-access-token:${auth}`).toString('base64')}`;
  try {
    const request = url => fetchImpl(url, {
      method: 'POST',
      headers,
      body, signal: ctl.signal, redirect: 'manual',
    });
    res = await request(`${HOST}/${owner}/${repo}.git/git-upload-pack`);
    // A renamed or moved repository answers with a redirect. Follow it once, and only within github.com.
    if ([301, 302, 307, 308].includes(res.status)) {
      const to = res.headers.get('location') || '';
      if (!to.startsWith(`${HOST}/`)) throw missing();
      res = await request(to);
    }
    if (res.status === 401 && auth) throw new ScanError('signin', 'Your GitHub sign-in has expired. Sign in again.');
    if (res.status === 401 || res.status === 403 || res.status === 404) throw missing();
    if (res.status === 429) throw new ScanError('rate_limited', 'GitHub is rate-limiting this server right now. Try an example repository, or try again in a minute.');
    if (!res.ok) throw new ScanError('github', `GitHub answered ${res.status}`);
    const reader = res.body.getReader();
    const chunks = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > maxBytes) { try { await reader.cancel(); } catch { /* ignore */ } throw new ScanError('too_large', `History download passed ${Math.round(maxBytes / 1e6)} MB`, { bytes: n }); }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } catch (e) {
    if (e instanceof ScanError) throw e;
    if (ctl.signal.aborted && ctl.signal.reason instanceof ScanError) throw ctl.signal.reason;
    throw new ScanError('network', `Could not reach GitHub (${e?.cause?.code || e?.message || 'network error'})`);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); }
}

/** HEAD commit id and branch name. */
export async function lsRefs(ref, opts) {
  const buf = await post(ref, bodyOf('ls-refs', ['symrefs', 'ref-prefix HEAD']), opts);
  let packets;
  try { packets = readPkts(buf); } catch { throw new ScanError('github', 'Unexpected answer from GitHub (ls-refs)'); }
  for (const p of packets) {
    if (p.kind !== 'data') continue;
    const line = text(p.data);
    const m = line.match(/^([0-9a-f]{40}) HEAD(?: symref-target:refs\/heads\/(\S+))?/);
    if (m) return { head: m[1], branch: m[2] || null };
  }
  throw new ScanError('empty', 'This repository has no commits yet.');
}

/** Split a v2 fetch response into { shallow: Set<sha>, pack: Buffer }. */
export function splitFetch(buf) {
  const packets = readPkts(buf);
  const shallow = new Set();
  const pack = [];
  let section = null;
  for (const p of packets) {
    if (p.kind === 'flush' || p.kind === 'end') { if (section === 'packfile') break; continue; }
    if (p.kind === 'delim') continue;
    if (section === 'packfile') {
      const band = p.data[0];
      if (band === 1) pack.push(p.data.subarray(1));
      else if (band === 3) throw new ScanError('github', `GitHub: ${text(p.data.subarray(1))}`);
      continue;
    }
    const line = text(p.data);
    if (line === 'shallow-info' || line === 'packfile' || line === 'acknowledgments' || line === 'wanted-refs' || line === 'packfile-uris') { section = line; continue; }
    if (section === 'shallow-info') {
      const m = line.match(/^(shallow|unshallow) ([0-9a-f]{40})$/);
      if (m && m[1] === 'shallow') shallow.add(m[2]);
    }
    if (line.startsWith('ERR ')) throw new ScanError('github', line.slice(4));
  }
  if (!pack.length) throw new ScanError('github', 'GitHub sent no pack');
  return { shallow, pack: Buffer.concat(pack) };
}

/**
 * Every commit and tree reachable from `want`, without file contents (a blobless, full-history fetch: never shallow).
 * maxBytes limits the download, maxUnpacked what it may unpack into (see PACK_LIMITS).
 */
export async function fetchHistory(ref, want, { maxBytes = 80e6, maxUnpacked = PACK_LIMITS.unpacked, ...opts } = {}) {
  const buf = await post(ref, bodyOf('fetch', ['no-progress', 'ofs-delta', 'filter blob:none', `want ${want}`, 'done']), { maxBytes, ...opts });
  const { pack } = splitFetch(buf);
  let parsed;
  try { parsed = parsePack(pack, { keep: t => t === 'commit' || t === 'tree', maxBytes: maxUnpacked, maxObject: PACK_LIMITS.object }); } catch (e) {
    if (!(e instanceof PackTooLarge)) throw e;
    throw new ScanError('too_large', 'This repository’s history is larger than the live scan allows once unpacked. Try one of the examples, or a smaller repository.', { unpacked: true });
  }
  return { objects: parsed.objects, packBytes: pack.length, objectCount: parsed.count };
}

/** File contents for specific blob ids (hex). Returns Map<sha, Buffer>; stops cleanly at `maxBytes` with what it has. */
export async function fetchBlobs(ref, shas, { maxBytes = 6e6, maxUnpacked = 200e6, ...opts } = {}) {
  if (!shas.length) return { blobs: new Map(), truncated: false };
  const args = ['no-progress', 'ofs-delta', ...shas.map(s => `want ${s}`), 'done'];
  let buf; let truncated = false;
  try { buf = await post(ref, bodyOf('fetch', args), { maxBytes, ...opts }); } catch (e) {
    if (e.code !== 'too_large') throw e;
    return { blobs: new Map(), truncated: true };
  }
  const { pack } = splitFetch(buf);
  const parsed = parsePack(pack, { keep: t => t === 'blob', allowPartial: true, maxBytes: maxUnpacked });
  const blobs = new Map();
  for (const [sha, o] of parsed.objects) blobs.set(sha, o.data);
  return { blobs, truncated: truncated || parsed.partial };
}
