// Does anyone's name or address get through to the model? For real public repositories: run the agent's tools on the two
// people with most files to themselves, then search everything returned for every email address, and for the names and
// handles that history gives its contributors. As a control, the same search over the same files as GitHub serves them.
// No model is called. Names are masked in the report.
//
//   node scripts/agent-privacy-check.mjs owner/repo [owner/repo ...]
const root = new URL('..', import.meta.url).href.replace(/\/$/, '');
const { analyzeRepo } = await import(`${root}/scan/analyze.js`);
const { lsRefs } = await import(`${root}/scan/gitclient.js`);
const { makeEvidence } = await import(`${root}/api/_lib/agent/evidence.js`);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (s, f) => new RegExp(`(?<![\\p{L}\\p{N}_])${esc(s)}(?![\\p{L}\\p{N}_])`, f);
const mask = s => s.slice(0, 2) + '*'.repeat(Math.max(1, s.length - 2));
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const total = { repos: 0, results: 0, chars: 0, people: 0, out: 0, control: 0 };
for (const name of process.argv.slice(2)) {
  const [owner, repo] = name.split('/');
  const ref = { owner, repo };
  try {
    const signal = AbortSignal.timeout(150000);
    const head = (await lsRefs(ref, { signal })).head;
    let got = null;
    const result = await analyzeRepo(ref, { at: head, signal, maxBytes: 60e6, inspect: x => { got = x; } });
    const ev = makeEvidence({ ref, result, ...got, signal });
    const top = result.people.map((p, i) => [i, ev.soleOf(i).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 2);
    const chunks = []; // { from, text }
    for (const [who] of top) {
      const seen = ev.newSeen();
      const take = async (tool, args) => { try { chunks.push({ from: `${tool} ${args?.path || ''}`, tool, text: JSON.stringify(await ev.tools[tool](seen, who, args || {})) }); } catch {} };
      await take('list_sole_files'); await take('successor_candidates'); await take('caveats');
      for (const i of ev.soleOf(who).slice(0, 8)) for (const tool of ['read_file', 'outline', 'file_history', 'file_links', 'who_knows']) await take(tool, { path: result.files[i].p });
    }
    const all = chunks.map(c => c.text).join('\n');
    const everyone = got.identifier.everyone();
    const kept = new Set([owner.toLowerCase(), repo.toLowerCase()]);
    const found = { email: [], name: [], handle: [], part: [] };
    // The control: the files the tools read, as they are.
    const paths = [...new Set(chunks.filter(c => c.tool === 'read_file').map(c => c.from.slice('read_file '.length)))];
    const raw = (await Promise.all(paths.map(p => fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${head}/${p.split('/').map(encodeURIComponent).join('/')}`, { signal }).then(r => (r.ok ? r.text() : ''), () => '')))).join('\n');
    let control = (raw.match(EMAIL) || []).length;
    const hit = (kind, value, re) => { const m = re.exec(all); if (!m) return; const around = all.slice(Math.max(0, m.index - 70), m.index + value.length + 40).replace(re, mask(value)).replace(/\\n/g, ' '); found[kind].push({ value: mask(value), around }); };
    const email = all.match(EMAIL) || [];
    found.email = [...new Set(email)].map(e => ({ value: '***@' + e.split('@')[1] }));
    const parts = new Set();
    for (const p of everyone) {
      for (const n of p.names) if (n.includes(' ') && n.length >= 6 && !kept.has(n.toLowerCase())) { hit('name', n, word(n, 'iu')); for (const t of n.split(/\s+/)) if (/^\p{Lu}[\p{Ll}'’-]{4,}$/u.test(t)) parts.add(t); }
      for (const h of p.handles) if (h.length >= 5 && !kept.has(h.toLowerCase())) hit('handle', h, word(h, 'iu'));
    }
    for (const t of parts) if (!kept.has(t.toLowerCase())) hit('part', t, word(t, 'u'));
    for (const p of everyone) {
      for (const n of p.names) if (n.includes(' ') && n.length >= 6 && !kept.has(n.toLowerCase()) && word(n, 'iu').test(raw)) control++;
      for (const h of p.handles) if (h.length >= 5 && !kept.has(h.toLowerCase()) && word(h, 'iu').test(raw)) control++;
    }
    const through = found.email.length + found.name.length + found.handle.length;
    total.repos++; total.results += chunks.length; total.chars += all.length; total.people += everyone.length; total.out += through; total.control += control;
    console.log(`${name}: ${chunks.length} tool results, ${all.length} chars, ${everyone.length} people | emails ${found.email.length}, full names ${found.name.length}, handles ${found.handle.length}, single parts of names ${found.part.length} | control: ${control} in the same files unscrubbed`);
    for (const k of ['email', 'name', 'handle']) for (const f of found[k].slice(0, 3)) console.log(`   ${k}: ${f.value}  …${(f.around || '').slice(0, 170)}`);
    for (const f of found.part.slice(0, 6)) console.log(`   part: …${f.around.slice(0, 150)}`);
  } catch (e) { console.log(`${name}: ${e.name} ${e.message.slice(0, 160)}`); }
}
console.log(`total: ${total.repos} repositories, ${total.people} people, ${total.results} tool results, ${total.chars} characters: ${total.out} got through (the same search finds ${total.control} in the unscrubbed files)`);
process.exit(total.out ? 1 : 0);
