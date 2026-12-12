#!/usr/bin/env node
// Usage:
//   npm run simulate -- --remove priya            (person: id, "p-<key>", or first name / full name, case-insensitive)
//   npm run simulate -- --team payments           (team id or name)
//   npm run simulate -- --vendor lumen            (vendor id or name)
//   npm run simulate -- --rank                    (simulate every person, rank by impact)
//   add --json for machine-readable output, --seed N for another synthetic company, --config '{"rampUpDays":10}'
import { generateNorthwind, NORTHWIND_SEED } from './seed.js';
import { simulate, rankPeople, toJSON } from './cascade.js';
import { indexGraph } from './model.js';
import { resolveConfig } from './config.js';
import { resilience } from './metrics.js';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = k => args.includes(`--${k}`);

const graph = generateNorthwind({ seed: opt('seed') ? Number(opt('seed')) : NORTHWIND_SEED });
const config = opt('config') ? JSON.parse(opt('config')) : {};

const norm = s => String(s).toLowerCase().trim();
function find(list, q, prefix) {
  const n = norm(q);
  return list.find(x => norm(x.id) === n || norm(x.id) === `${prefix}-${n}`)
    || list.find(x => norm(x.name) === n)
    || list.find(x => norm(x.name).split(/\s+/)[0] === n)
    || list.find(x => norm(x.name).includes(n));
}

function die(msg) { console.error(msg); process.exit(2); }

const fmtDelay = a => (a.state === 'stalled' ? 'STALLED d0' : a.delayDays ? `+${a.delayDays}d` : '-');

function printScenario(r) {
  const s = r.summary;
  console.log(`Fault Line cascade: remove ${r.meta.scenario.label}`);
  console.log(`  ${r.meta.label}`);
  console.log('  HEURISTIC model, not a measurement. Assumptions: rampUpDays=%d, docLossDays=%d, docRampUpDays=%d, slack=%d, horizon=%dd.',
    r.meta.config.rampUpDays, r.meta.config.docLossDays, r.meta.config.docRampUpDays, r.meta.config.dependencySlackDays, r.meta.config.horizonDays);
  console.log(`  as of ${r.meta.asOf}; removed: ${r.meta.scenario.removedPeople.map(p => p.name).join(', ')}`);
  console.log('');
  console.log(`  stalled ${s.stalled} | delayed ${s.delayed} | at risk of missing due date ${s.atRisk} | weakened ${s.weakened} | orphaned docs ${s.orphanedDocs}`);
  console.log(`  scenario impact ${s.impactScore}/100 | resilience ${s.resilienceBefore} -> ${s.resilienceAfter}`);
  console.log('');
  const rows = r.affected.filter(a => a.state !== 'weakened');
  for (const a of rows) {
    const label = a.kind === 'work' ? a.name : `doc "${a.title}"`;
    const risk = a.atRisk ? `  AT RISK: misses due ${a.slipDate} (day ${a.slipsOnDay})${a.lateByDays != null ? `, ${a.lateByDays}d late` : ''}` : '';
    console.log(`  [${a.state.toUpperCase()}] ${label}  ${a.kind === 'work' ? fmtDelay(a) : ''}  crit ${a.criticality}${risk}`);
    if (a.kind === 'work') console.log(`      "${a.title}"`);
    console.log(`      why: ${a.reasons[0].text}`);
    console.log(`      chain: ${a.reasons[0].path.join(' <- ')}  via ${a.reasons[0].edges.join(', ')}`);
    if (a.backups.length) console.log(`      backup candidates: ${a.backups.map(b => `${b.name} (${b.score})`).join(', ')}`);
  }
  const weak = r.affected.filter(a => a.state === 'weakened');
  if (weak.length) console.log(`\n  + ${weak.length} weakened items (others still hold knowledge; no delay at knowledgeLossDays=${r.meta.config.knowledgeLossDays}).`);
}

if (flag('rank')) {
  const ranked = rankPeople(graph, { config });
  if (flag('json')) { console.log(JSON.stringify(ranked, null, 2)); process.exit(0); }
  const idx = indexGraph(graph, resolveConfig(config));
  console.log(`Fault Line: who would hurt most to lose? (${graph.meta.label})`);
  console.log(`HEURISTIC. Organisation resilience score: ${resilience(idx).score}/100\n`);
  console.log('  rank  person                 impact  stalled  delayed  atRisk  resilience after');
  ranked.forEach((p, i) => console.log(`  ${String(i + 1).padStart(4)}  ${p.name.padEnd(22)} ${String(p.impactScore).padStart(6)}  ${String(p.stalled).padStart(7)}  ${String(p.delayed).padStart(7)}  ${String(p.atRisk).padStart(6)}  ${String(p.resilienceAfter).padStart(16)}`));
  process.exit(0);
}

let remove;
if (opt('remove')) { const p = find(graph.people, opt('remove'), 'p'); if (!p) die(`No person matches "${opt('remove')}"`); remove = { type: 'person', id: p.id }; }
else if (opt('team')) { const t = find(graph.teams, opt('team'), 't'); if (!t) die(`No team matches "${opt('team')}"`); remove = { type: 'team', id: t.id }; }
else if (opt('vendor')) { const v = find(graph.vendors, opt('vendor'), 'v'); if (!v) die(`No vendor matches "${opt('vendor')}"`); remove = { type: 'vendor', id: v.id }; }
else die('Usage: npm run simulate -- --remove <person> | --team <team> | --vendor <vendor> | --rank  [--json] [--seed N] [--config JSON]');

const result = simulate(graph, { remove, config });
if (flag('json')) console.log(JSON.stringify(toJSON(result), null, 2));
else printScenario(result);
