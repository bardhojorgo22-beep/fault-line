// Run before committing results: does any committed file under eval/ hold an email address, or a name or handle from a
// repository's own history? The history is read again (no model calls); what is found is printed masked.
//   node eval/privacy.mjs            exit code 1 if anything is found
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyzeRepo } from '../scan/analyze.js';

const here = fileURLToPath(new URL('./', import.meta.url));
const walk = dir => readdirSync(dir).flatMap(f => (statSync(`${dir}${f}`).isDirectory() ? walk(`${dir}${f}/`) : [`${dir}${f}`]));
const files = walk(here).map(path => ({ path: path.slice(here.length), text: readFileSync(path, 'utf8') }));

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (s, f) => new RegExp(`(?<![\\p{L}\\p{N}_])${esc(s)}(?![\\p{L}\\p{N}_])`, f);
const mask = s => `${s.slice(0, 2)}${'*'.repeat(Math.max(1, s.length - 2))}`;
// Words that are someone's git name and also ordinary words here (the scrubber spares the same kind).
const ORDINARY = new Set(['test', 'tests', 'user', 'admin', 'code', 'main', 'master', 'build', 'data', 'name', 'info', 'docs', 'core', 'team', 'github', 'github.com', 'python', 'node', 'developer', 'server', 'client', 'will', 'mark', 'contributor', 'agent', 'reader', 'check', 'model', 'value', 'error', 'result', 'shown', 'claim', 'parser', 'style', 'class', 'public', 'request', 'response']);

let found = 0;
for (const f of files) for (const m of f.text.match(EMAIL) || []) { found++; console.log(`email  ${f.path}: ***@${m.split('@')[1]}`); }

const sets = JSON.parse(readFileSync(`${here}sets.json`, 'utf8'));
let checked = 0;
for (const { repo, commit } of [...sets.development, ...sets.heldOut]) {
  const [owner, name] = repo.split('/');
  const slug = repo.replace('/', '__');
  const mine = files.filter(f => f.path.includes(`/${slug}.`));
  if (!mine.length) continue;
  let identifier = null;
  await analyzeRepo({ owner, repo: name }, { at: commit, maxBytes: 60e6, signal: AbortSignal.timeout(150_000), inspect: x => { identifier = x.identifier; } });
  checked++;
  const spared = new Set([...ORDINARY, owner.toLowerCase(), name.toLowerCase(), ...repo.toLowerCase().split(/[/._-]/)]);
  const wanted = new Map();
  for (const p of identifier.everyone()) {
    for (const n of p.names || []) if (n.includes(' ') && n.length >= 6 && !spared.has(n.toLowerCase())) wanted.set(n, 'name');
    for (const h of p.handles || []) if (h.length >= 5 && !spared.has(h.toLowerCase())) wanted.set(h, 'handle');
    for (const n of p.names || []) if (!n.includes(' ') && n.length >= 5 && !n.includes('@') && !spared.has(n.toLowerCase())) wanted.set(n, 'name');
  }
  for (const f of mine) {
    const low = f.text.toLowerCase();
    for (const [value, kind] of wanted) {
      if (!low.includes(value.toLowerCase())) continue;
      // A single word is matched as written; a full name or handle in any capitalisation.
      const m = word(value, value.includes(' ') || kind === 'handle' ? 'iu' : 'u').exec(f.text);
      if (!m) continue;
      found++;
      console.log(`${kind.padEnd(6)} ${f.path}: ${mask(value)}  …${f.text.slice(Math.max(0, m.index - 60), m.index).replace(/\s+/g, ' ')}[${mask(value)}]${f.text.slice(m.index + value.length, m.index + value.length + 40).replace(/\s+/g, ' ')}`);
    }
  }
}
console.log(`${files.length} files under eval/, histories of ${checked} repositories: ${found} possible leak(s).`);
process.exit(found ? 1 : 0);
