// An independent reading of finished briefs: how many claims do their own quotes show? The grader is a Gemini model that
// the agent itself never uses as writer's first choice or as judge, so a change made to satisfy the agent's judge is
// still measured by someone else. It is a model's opinion; read the items too.
//
//   set -a; . ~/.config/fault-line/agent.env; set +a
//   node scripts/agent-grade.mjs <label> run.json [run.json ...]     writes docs/agent-evals/grade-<label>.json
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeSupport, itemsOf } from '../api/_lib/agent/support.js';

export const GRADER = 'gemini-3.6-flash';

/** brief -> { grader, shown, partly, notShown, items } , or { grader, failed } when the grader could not be asked. */
export async function grade(brief, { key = process.env.GEMINI_API_KEY, model = GRADER } = {}) {
  const items = itemsOf(brief);
  const ask = () => judgeSupport(items, { model, key, timeoutMs: 120000 });
  try {
    const { verdicts } = await ask().catch(async () => { await new Promise(r => setTimeout(r, 20000)); return ask(); });
    const count = v => verdicts.filter(x => x?.verdict === v).length;
    return {
      grader: model, shown: count('shown'), partly: count('partly'), notShown: count('not_shown'), notGraded: verdicts.filter(x => !x).length,
      items: items.map((x, i) => ({ section: x.section, text: x.text, quotes: x.citations.map(c => c.quote || c.subject || c.path), verdict: verdicts[i]?.verdict ?? null, why: verdicts[i]?.why ?? null })),
    };
  } catch (e) { return { grader: model, failed: e.code || e.name, items: items.map(x => ({ section: x.section, text: x.text, quotes: x.citations.map(c => c.quote || c.subject || c.path) })) }; }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [label, ...files] = process.argv.slice(2);
  const runs = [];
  for (const file of files) {
    const run = JSON.parse(readFileSync(file, 'utf8'));
    const g = await grade(run.brief);
    runs.push({ file: basename(file), repo: run.repo, agentVersion: run.agentVersion, traceId: run.traceId, ...g });
    console.log(basename(file), g.failed ? `not graded: ${g.failed}` : `shown ${g.shown}, partly ${g.partly}, not shown ${g.notShown}`);
    await new Promise(r => setTimeout(r, 13000)); // the grader allows 5 requests a minute
  }
  const out = fileURLToPath(new URL(`../docs/agent-evals/grade-${label}.json`, import.meta.url));
  writeFileSync(out, `${JSON.stringify({ label, gradedAt: new Date().toISOString(), runs }, null, 1)}\n`);
  console.log(`wrote docs/agent-evals/grade-${label}.json`);
}
