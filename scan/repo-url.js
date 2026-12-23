// Which repository did the visitor mean? Shared by the server and the browser, so it imports nothing.

/** owner/repo from "owner/repo", "https://github.com/owner/repo(.git)(/tree/x)", "github.com/owner/repo" or an SSH remote. */
export function parseRepo(input) {
  if (typeof input !== 'string') return null; // String() of an object from a request body can throw
  let s = String(input || '').trim();
  s = s.replace(/^(?:ssh:\/\/)?git@github\.com[:/]/i, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/^github\.com\//i, '').replace(/\.git(?=$|[/?#])/i, '');
  const m = s.match(/^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/);
  if (!m) return null;
  const repo = m[2].replace(/\.git$/i, '');
  if (!repo || repo === '.' || repo === '..') return null; // looked at after ".git" is gone: "...git" is ".."
  return { owner: m[1], repo };
}
