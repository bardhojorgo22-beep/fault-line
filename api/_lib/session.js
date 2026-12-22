// Sign-in state lives only in the visitor's browser, in AES-256-GCM sealed cookies. The server stores nothing.
// The cookie's name is bound into the seal, so one cookie cannot be passed off as another.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION = '__Host-fl_session';
export const OAUTH = '__Host-fl_oauth';

/** The GitHub App settings, or null when private repository support is not set up on this server. */
export function config(env = process.env) {
  const clientId = env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = env.GITHUB_APP_CLIENT_SECRET?.trim();
  const slug = env.GITHUB_APP_SLUG?.trim();
  const secret = env.SESSION_SECRET?.trim();
  if (!clientId || !clientSecret || !slug || !/^[A-Za-z0-9-]+$/.test(slug) || !(secret?.length >= 32)) return null;
  return { clientId, clientSecret, slug, secret };
}

const keyOf = secret => createHash('sha256').update(secret).digest();

export function seal(name, data, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  cipher.setAAD(Buffer.from(name));
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** The sealed data, or null if it was altered, sealed with another key or name, or has expired (data.x, seconds). */
export function unseal(name, value, secret, now = Date.now()) {
  try {
    const raw = Buffer.from(value, 'base64url');
    if (raw.length < 29) return null;
    const decipher = createDecipheriv('aes-256-gcm', keyOf(secret), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(name));
    decipher.setAuthTag(raw.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    return data.x > now / 1000 ? data : null;
  } catch { return null; }
}

export const setCookie = (name, value, maxAge) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
export const clearCookie = name => setCookie(name, '', 0);

export function readCookie(req, name) {
  for (const part of String(req.headers?.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

/** The signed-in visitor { t: token, l: login, x: expiry }, or null. */
export function session(req, cfg) {
  const value = cfg && readCookie(req, SESSION);
  const data = value && unseal(SESSION, value, cfg.secret);
  // A token with any other character is not one of GitHub's, and must never reach a request header.
  return data && /^[A-Za-z0-9_]+$/.test(data.t) ? data : null;
}

export const random = () => randomBytes(32).toString('base64url');
export const challengeOf = verifier => createHash('sha256').update(verifier).digest('base64url');

export function sameText(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
