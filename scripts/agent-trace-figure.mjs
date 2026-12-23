// A picture of one saved run's trace, for readers without access to the Sentry project: every span the SDK sent, on one
// clock, with a note on the first span of each kind worth pointing at. The notes are chosen from what is in the trace.
// It is a drawing of the data, not a Sentry screenshot, and says so.
//
//   node scripts/agent-trace-figure.mjs pallets-click out.svg      (prints the size to render it at)
import { readFileSync, writeFileSync } from 'node:fs';

const [slug = 'pallets-click', out = 'trace.svg'] = process.argv.slice(2);
const dir = new URL('../web/public/agent-runs/', import.meta.url);
const run = JSON.parse(readFileSync(new URL(`${slug}.json`, dir), 'utf8'));
const spans = JSON.parse(readFileSync(new URL(`${slug}.trace.json`, dir), 'utf8'));

const W = 1100, LABEL = 24, BAR = 600, BARW = 390, MS = W - 24;
const total = Math.max(...spans.map(s => s.at + s.ms));
const byId = new Map(spans.map(s => [s.id, s]));
const depth = s => (byId.has(s.parent) ? 1 + depth(byId.get(s.parent)) : 0);
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = v => Number(v).toLocaleString('en-US');
const time = ms => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : ms < 1 ? '<1 ms' : `${Math.round(ms)} ms`); // as on the page

const colour = s => (!s.ok ? '#d6452b' : s.op === 'gen_ai.chat' || s.op === 'gen_ai.decide' ? '#16212b' : s.op === 'gen_ai.execute_tool' ? '#2b64a8' : s.op === 'fault_line.verify' ? '#2f7d5a' : s.op === 'fault_line.wait' ? '#c99a2e' : '#8a9aa3');

/** The attributes worth reading at a glance, by their real names. */
function glance(s) {
  const a = s.attributes || {};
  const keys = ['gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens', 'claims_total', 'claims_with_evidence', 'claims_unsupported', 'claims_shown', 'claims_partly_shown', 'claims_not_shown', 'error.type'];
  return keys.filter(k => a[k] !== undefined && !(k.startsWith('gen_ai.usage') && s.op !== 'gen_ai.chat' && s.op !== 'gen_ai.decide'))
    .map(k => `${k.replace('gen_ai.usage.', '')} ${typeof a[k] === 'number' ? n(a[k]) : a[k]}`).join('   ');
}

const firstChat = spans.findIndex(s => s.op === 'gen_ai.chat');
const NOTES = [
  [s => !byId.has(s.parent), 'One trace holds the request, the repository scan, the agent and both checks.'],
  [s => s.name.includes('handover-agent'), 'The agent. Its span carries the run’s totals.'],
  [(s, i) => s.op === 'gen_ai.execute_tool' && i < firstChat, 'Facts are fetched from git before the model is asked anything.'],
  [s => s.op === 'fault_line.wait', 'Every wait, for a rate limit or before a retry, is a span of its own, so a slow run explains itself.'],
  [s => s.name.includes('submit_brief') && !s.ok, 'A claim was refused, so this filing is marked failed and goes back once.'],
  [s => s.op === 'fault_line.verify', 'A program checks every citation against the repository.'],
  [s => s.name.includes('support-judge'), 'A second agent reads each claim beside its quotes.'],
  [s => (s.op === 'gen_ai.chat' || s.op === 'gen_ai.decide') && !s.ok, 'A model call failed. error.type is on the span, and the run carries on.'],
];
const used = new Set();

let y = 92;
const rows = [];
spans.forEach((s, i) => {
  const x = LABEL + depth(s) * 22;
  const attrs = glance(s);
  const notes = NOTES.flatMap(([match, text], k) => (!used.has(k) && match(s, i) ? (used.add(k), [text]) : []));
  const height = 30 + (attrs ? 19 : 0) + notes.length * 23;
  const bx = BAR + (s.at / total) * BARW;
  rows.push(`<line x1="24" y1="${y}" x2="${W - 24}" y2="${y}" stroke="#dbe2e0"/>`,
    `<text x="${x}" y="${y + 21}" class="name"><tspan class="op">${esc(s.op)}</tspan><tspan dx="10">${esc(s.name)}</tspan></text>`,
    `<rect x="${BAR}" y="${y + 11}" width="${BARW}" height="10" rx="2" fill="#e6ecea"/>`,
    `<rect x="${bx.toFixed(1)}" y="${y + 11}" width="${Math.max(3, (s.ms / total) * BARW).toFixed(1)}" height="10" rx="2" fill="${colour(s)}"/>`,
    `<text x="${MS}" y="${y + 21}" class="ms">${esc(time(s.ms))}</text>`);
  if (attrs) rows.push(`<text x="${x}" y="${y + 40}" class="attr">${esc(attrs)}</text>`);
  notes.forEach((text, k) => {
    const ny = y + 30 + (attrs ? 19 : 0) + k * 23;
    rows.push(`<rect x="${x}" y="${ny}" width="3" height="17" fill="#c99a2e"/>`, `<text x="${x + 11}" y="${ny + 14}" class="note">${esc(text)}</text>`);
  });
  y += height + 4;
});

const H = y + 48;
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>text{font-family:'Segoe UI',system-ui,sans-serif;fill:#16212b}.title{font-size:28px;font-weight:700}.sub{font-size:16px;fill:#4a5a63}
.name{font-size:16px}.op{font-family:Consolas,ui-monospace,monospace;font-size:13px;fill:#5c6c75}.ms{font-size:14px;text-anchor:end;fill:#4a5a63}
.attr{font-family:Consolas,ui-monospace,monospace;font-size:13.5px;fill:#4a5a63}.note{font-size:15px;font-weight:600;fill:#6d5210}</style>
<rect width="${W}" height="${H}" fill="#f6f8f7"/>
<text x="24" y="44" class="title">One handover, as Sentry receives it</text>
<text x="24" y="72" class="sub">${esc(run.repo)}: ${spans.length} spans on one clock of ${esc(time(total))}. Red is a refusal or a failure.</text>
${rows.join('\n')}
<text x="24" y="${H - 18}" class="sub">Drawn from the spans the SDK sent for trace ${esc(run.traceId)}. Not a Sentry screenshot.</text>
</svg>
`);
console.log(`${W},${H}`);
