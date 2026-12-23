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
console.log('| Version | Input tokens | Output tokens | Agent time, s (waiting) | Model / tool calls | Unsupported, first try | Left out after retry | Successor named | Lines read | File citations below line 60 | Citations giving a reason |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const f of files) {
  const { rows } = JSON.parse(readFileSync(dir + f, 'utf8'));
  const ok = rows.filter(r => !r.failed);
  const s = key => sum(ok, key);
  console.log(`| ${f.replace('.json', '')}${ok.length < rows.length ? ` (${rows.length - ok.length} failed)` : ''} | ${or(s('inputTokens'))} | ${or(s('outputTokens'))} | ${(s('agentMs') / 1000).toFixed(1)} (${(s('waitMs') / 1000).toFixed(1)}) | ${s('modelCalls')} / ${s('toolCalls')} | ${ratio(s('unsupportedFirst'), s('claimsFirst'))} | ${ratio(s('unsupported'), s('claims'))} | ${ok.filter(r => r.successor).length} of ${ok.length} | ${or(s('linesRead'))} | ${ratio(s('belowLine60'), s('fileCitations'))} | ${or(s('whyCitations'))} |`);
}
console.log('\nTrace IDs (click, express, cobra):\n');
for (const f of files) {
  const { rows } = JSON.parse(readFileSync(dir + f, 'utf8'));
  console.log(`- ${f.replace('.json', '')}: ${rows.map(r => `\`${r.traceId || r.failed?.traceId || 'no trace'}\`${r.models && r.models.join() !== 'gemini-3.5-flash-lite' ? ` (${r.models.join(', ')})` : ''}`).join(', ')}`);
}
