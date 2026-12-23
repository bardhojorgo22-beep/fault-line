// Small response and request helpers. Nothing here is cached.

export function send(res, status, body) {
  res.statusCode = status;
  if (body !== undefined) res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body === undefined ? '' : JSON.stringify(body));
}

export const refuse = (res, status, code, message) => send(res, status, { code, message });

export function redirect(res, to, cookies) {
  res.statusCode = 302;
  res.setHeader('Location', to);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (cookies) res.setHeader('Set-Cookie', cookies);
  res.end();
}

/** True only for a request the site's own pages made: browsers send Origin on every POST. */
export function sameOrigin(req) {
  try { return !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}

export async function readJson(req, limit = 2048) {
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Error('not JSON');
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body; // the host parsed it
  let text = ''; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    // Leaving the loop early would destroy the connection under the answer, so a long body is read and thrown away.
    if (size <= limit) text += chunk; else if (size > 64 * limit) break;
  }
  if (size > limit) throw new Error('too large');
  return JSON.parse(text);
}
