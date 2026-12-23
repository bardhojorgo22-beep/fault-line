// Turns docs/agent-evals/*.json into the before/after table in AGENT_LOG.md, so no number is added up by hand.
// Usage: node scripts/agent-eval-table.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../docs/agent-evals/', import.meta.url));
const files = readdirSync(dir).filter(f => /^v\d+(-\w+)?\.json$/.test(f))
  .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]) || a.length - b.length);
const n = x => x.toLocaleString('en-US');
const sum = (rows, key) => (rows.every(r => typeof r[key] === 'number') ? rows.reduce((t, r) => t + r[key], 0) : null);
const or = (v, show = n) => (v === null ? 'not measured' : show(v));
const ratio = (a, b) => (a === null || b === null ? 'not measured' : `${a} of ${b}`);

console.log('Totals over the three repositories (one run each per row):\n');
// Claims left in the finished brief. Before v16 it follows from the last filing: what git accepted, less what the second reader refused.
const lastAttempt = r => Math.max(0, ...(r.reasons || []).map(x => Number(/^attempt (\d+)/.exec(x)?.[1] || 0)));
const inBrief = r => r.kept ?? (r.claims - r.unsupported - ((r.reasons || []).filter(x => x.startsWith(`attempt ${lastAttempt(r)}:`) && x.includes('a second reader says')).length));
console.log('| Version | Input tokens | Output tokens | Agent time, s (waiting) | Model / tool calls | Unsupported, first try | Left out after retry | Successor named | Claims in the briefs | Lines read | File citations below line 60 | Citations giving a reason |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const f of files) {
  const { rows } = JSON.parse(readFileSync(dir + f, 'utf8'));
  const ok = rows.filter(r => !r.failed);
  const s = key => sum(ok, key);
  console.log(`| ${f.replace('.json', '')}${ok.length < rows.length ? ` (${rows.length - ok.length} failed)` : ''} | ${or(s('inputTokens'))} | ${or(s('outputTokens'))} | ${(s('agentMs') / 1000).toFixed(1)} (${(s('waitMs') / 1000).toFixed(1)}) | ${s('modelCalls')} / ${s('toolCalls')} | ${ratio(s('unsupportedFirst'), s('claimsFirst'))} | ${ratio(s('unsupported'), s('claims'))} | ${ok.filter(r => r.successor).length} of ${ok.length} | ${ok.reduce((n, r) => n + inBrief(r), 0)} | ${or(s('linesRead'))} | ${ratio(s('belowLine60'), s('fileCitations'))} | ${or(s('whyCitations'))} |`);
}
console.log('\nTrace IDs (click, express, cobra):\n');
for (const f of files) {
  const { rows } = JSON.parse(readFileSync(dir + f, 'utf8'));
  console.log(`- ${f.replace('.json', '')}: ${rows.map(r => `\`${r.traceId || r.failed?.traceId || 'no trace'}\`${r.models && r.models.join() !== 'gemini-3.5-flash-lite' ? ` (${r.models.join(', ')})` : ''}`).join(', ')}`);
}

// The outside grader (a model the agent does not use): does each claim's own quotes show it? Claims only, not questions.
const graded = [];
for (const f of readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
  const data = JSON.parse(readFileSync(dir + f, 'utf8'));
  const sets = data.runs ? data.runs : (data.rows || []).map(r => r.graded).filter(Boolean);
  const items = sets.filter(x => !x.failed).flatMap(x => x.items || []).filter(i => i.section !== 'questions' && i.verdict);
  if (!items.length) continue;
  const count = v => items.filter(i => i.verdict === v).length;
  graded.push(`| ${f.replace(/\.json$/, '')} | ${sets.filter(x => !x.failed).length} of ${sets.length} | ${items.length} | ${count('shown')} | ${count('partly')} | ${count('not_shown')} |`);
}
console.log('\nClaims (not questions) read by the outside grader, `gemini-3.6-flash`:\n');
console.log('| Set | Briefs graded | Claims | Shown by their quotes | Partly | Not shown |\n|---|---|---|---|---|---|');
console.log(graded.join('\n'));
