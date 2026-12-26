// A second opinion on the saved runs, sharing no code with the agent's own check: every file quote is looked up in the file
// as GitHub serves it at that commit, near the line the run gives, and every cited commit subject is asked of GitHub's API.
//
//   node scripts/agent-verify-saved.mjs
//
// A quote may join comment lines, so comment marks and all spacing are ignored on both sides. Authorship citations are
// not checked here: contributors are numbered, and only the scanner knows who is who.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../web/public/agent-runs/', import.meta.url));
const bare = text => text.replace(/#+:?|\/\/+!?|\/\*+|\*\/|^\s*\*|(?<=\s)\*(?=\s)/gm, '').replace(/\s+/g, '').replace(/,(?=[)\]}])/g, '');
// A cut is printed as "…", and a quote from inside a comment opens with its mark: '""" …'. Compared piece by piece around both.
const uncut = quote => quote.replace(/^\S+(?: 0| <<)? …\n/, '').split('…');
const files = new Map();
// GitHub now and then times out: ask up to three times before giving up.
const get = async (url, init) => { for (let n = 1; ; n++) { try { return await fetch(url, init); } catch (e) { if (n === 3) throw e; await new Promise(r => setTimeout(r, 2000 * n)); } } };
const fileAt = async (repo, head, path) => {
  const url = `https://raw.githubusercontent.com/${repo}/${head}/${path.split('/').map(encodeURIComponent).join('/')}`;
  if (!files.has(url)) files.set(url, get(url).then(r => (r.ok ? r.text() : null)));
  return files.get(url);
};
const total = { runs: 0, quotes: 0, found: 0, commits: 0, matched: 0, unasked: 0, authorship: 0, doubts: 0, there: 0, skipped: 0 };
for (const name of readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.trace.json') && f !== 'index.json').sort()) {
  const run = JSON.parse(readFileSync(dir + name, 'utf8'));
  total.runs++;
  const briefs = [run.brief, ...(run.follows || []).map(f => f.brief)];
  const citations = briefs.flatMap(b => [...b.at_risk, ...b.how_it_works, ...b.questions, ...(b.successor?.citations ? [b.successor] : [])]).flatMap(x => x.citations);
  // The doubts the program found: each quote must be in the file from that line on, or in that commit's message.
  for (const d of run.doubts?.items || []) {
    let near = null;
    if (d.type === 'comment') near = (await fileAt(run.repo, run.head, d.path))?.replace(/\r\n?/g, '\n').split('\n').slice(d.line - 1, d.line + 14).join('\n') ?? '';
    else {
      const res = await get(`https://api.github.com/repos/${run.repo}/commits/${d.sha}`, { headers: { 'User-Agent': 'fault-line-check' } });
      if (res.ok) near = (await res.json()).commit.message.replace(/^\s*([-*+]|\d+\.)\s+/gm, '');
    }
    if (near === null) { total.skipped++; continue; }
    total.doubts++;
    const pieces = d.quote.replace(/^… | …$/g, '').split(/\[(?:person|email)\]|@?Contributor \d+/).map(bare).filter(Boolean);
    if (pieces.every(p => bare(near).includes(p))) total.there++;
    else console.log(`  doubt not found: ${run.repo} ${d.path ? `${d.path}:${d.line}` : d.sha} ${JSON.stringify(d.quote.slice(0, 90))}`);
  }
  for (const c of citations) {
    if (c.type === 'authorship') { total.authorship++; continue; }
    if (c.type === 'file') {
      total.quotes++;
      const text = await fileAt(run.repo, run.head, c.path);
      // Names are removed from what the agent reads, so a quote holding a placeholder is compared around it.
      const near = text === null ? '' : bare(text.replace(/\r\n?/g, '\n').split('\n').slice(Math.max(0, c.line - 1), c.line + 14).join('\n'));
      const pieces = uncut(c.quote).flatMap(q => q.split(/\[(?:person|email|attribution line removed)\]|@?Contributor \d+/)).map(bare).filter(Boolean);
      if (pieces.length && pieces.every(p => near.includes(p))) total.found++;
      else console.log(`  not found: ${run.repo} ${c.path}:${c.line} ${JSON.stringify(c.quote.slice(0, 90))}`);
    } else {
      total.commits++;
      const res = await get(`https://api.github.com/repos/${run.repo}/commits/${c.sha}`, { headers: { 'User-Agent': 'fault-line-check' } });
      if (!res.ok) { total.unasked++; continue; }
      const subject = (await res.json()).commit.message.split('\n')[0].replace(/\s+/g, ' ');
      const pieces = c.subject.split(/\[(?:person|email)\]|@?Contributor \d+/).map(s => s.trim()).filter(Boolean);
      if (pieces.every(p => subject.includes(p))) total.matched++;
      else console.log(`  subject differs: ${run.repo} ${c.sha} ${JSON.stringify(c.subject.slice(0, 90))}`);
    }
  }
}
console.log(`${total.runs} saved runs: ${total.found} of ${total.quotes} file quotes are in the file at that line, ${total.matched} of ${total.commits} commit subjects match${total.unasked ? ` (${total.unasked} not checked: GitHub did not answer)` : ''}; ${total.authorship} authorship citations are not checked here.`);
console.log(`Doubts found by the program: ${total.there} of ${total.doubts} quotes are where the run says${total.skipped ? ` (${total.skipped} not checked: GitHub did not answer)` : ''}.`);
process.exit(total.found === total.quotes && total.there === total.doubts && total.matched + total.unasked === total.commits ? 0 : 1);
