// Record real runs of the agent as the page's saved examples (web/public/agent-runs/). Real model calls, real traces;
// what is saved is exactly what a live run returns: contributors numbered, no names or addresses. The person is the
// busiest active one.
//
//   set -a; . ~/.config/fault-line/agent.env; set +a
//   node scripts/agent-save-run.mjs pallets/click [owner/name ...]
//   node scripts/agent-save-run.mjs tornadoweb/tornado@<full commit>    the repository as it was then
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runFor, agentConfig, traced } from '../api/agent.js';
import { startSentry, flushSentry, Sentry } from '../api/_lib/agent/sentry.js';
import { compactSpans } from './agent-spans.mjs';
import { FOLLOW_UPS, openFollow } from '../api/_lib/agent/follow.js';
import { analyzeRepo } from '../scan/analyze.js';
import { fileIndex } from '../scan/repograph.js';

/** The active contributor who alone wrote the most: the person a handover is about. */
async function busiest(ref, at) {
  const result = await analyzeRepo(ref, { at });
  const sole = new Map();
  for (const list of fileIndex(result).authors) if (list.length === 1) sole.set(list[0].p, (sole.get(list[0].p) || 0) + 1);
  const ranked = [...sole].sort((a, b) => b[1] - a[1]).map(([i]) => result.people[i]);
  return (ranked.find(p => !p.inactive) || ranked[0]).id;
}

const dir = fileURLToPath(new URL('../web/public/agent-runs/', import.meta.url));
mkdirSync(dir, { recursive: true });
const indexPath = `${dir}index.json`;
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];

// What goes to Sentry is also kept here, so that the page can show the spans of a saved run.
const spans = [];
startSentry({ ...process.env, FAULT_LINE_ENVIRONMENT: process.env.FAULT_LINE_ENVIRONMENT || 'development' }, {
  transport: options => {
    const base = Sentry.makeNodeTransport(options);
    return {
      send: envelope => { for (const [header, payload] of envelope[1]) if (header.type === 'span') spans.push(...payload.items); return base.send(envelope); },
      flush: timeout => base.flush(timeout),
    };
  },
});
for (const asked of process.argv.slice(2)) {
  const [repo, at = null] = asked.split('@');
  const [owner, name] = repo.split('/');
  let run = null;
  try {
    const personId = await busiest({ owner, repo: name }, at);
    await traced({}, () => runFor({ cfg: agentConfig(), ref: { owner, repo: name }, personId, at, signal: AbortSignal.timeout(280_000), write: m => { if (m.type === 'result') run = m.run; } }));
  } catch (e) { console.log(repo, 'failed:', e.code || e.name, e.message, e.traceId || ''); }
  await flushSentry(8000);
  if (!run) continue;
  const slug = `${owner}-${name}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  // The follow-up questions are recorded with the brief, so that they can be read without any quota.
  const cfg = agentConfig();
  const from = openFollow(cfg.secret, run.followToken);
  delete run.followToken; // signed for this recording only
  run.follows = [];
  for (const id of from ? Object.keys(FOLLOW_UPS) : []) {
    const follow = { id, question: FOLLOW_UPS[id], claims: from.claims, head: from.head, conversationId: from.conversationId };
    try {
      await traced({}, () => runFor({ cfg, ref: { owner, repo: name }, personId: from.personId, follow, signal: AbortSignal.timeout(200_000), write: m => { if (m.type === 'result') run.follows.push(m.run); } }));
    } catch (e) { console.log(repo, id, 'follow-up failed:', e.code || e.name, e.message); }
    await flushSentry(8000);
  }
  delete run.spans; // the whole trace goes in its own file below; each follow-up keeps its own
  writeFileSync(`${dir}${slug}.json`, `${JSON.stringify(run)}\n`);
  const tree = compactSpans(spans, run.traceId);
  writeFileSync(`${dir}${slug}.trace.json`, `${JSON.stringify(tree)}\n`);
  const entry = { slug, repo, person: run.person, claims: run.tally.kept + run.tally.thrownOut, backed: run.tally.kept, recordedAt: run.startedAt, spans: tree.length };
  const place = index.findIndex(e => e.slug === slug);
  if (place < 0) index.push(entry); else index[place] = entry;
  writeFileSync(indexPath, `${JSON.stringify(index, null, 1)}\n`);
  console.log(`saved ${slug}: ${entry.backed}/${entry.claims} claims, ${run.models.join(', ')}, trace ${run.traceId}; follow-ups ${run.follows.map(f => `${f.follow} ${f.tally.kept}/${f.tally.kept + f.tally.thrownOut}`).join(', ')}`);
}
process.exit(0);
