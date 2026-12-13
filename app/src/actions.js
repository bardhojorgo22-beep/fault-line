// One action set, used by BOTH the Rovo agent and the MCP server (same manifest `action` modules).
// Each handler returns { dataset, notice, text, data }: `text` is what an agent should read and relay;
// `data` is the structured version for clients that want it. Payloads stay small on purpose.
import { simulate, rankPeople, resilience, indexGraph, resolveConfig, computeCriticality, itemKnowledge, backupCandidates, toJSON, briefing, PLAIN } from './engine/index.js';
import { loadGraph, UserFacingError } from './service.js';
import { ORG_NAME, ORG_ALIASES } from './engine/index.js';
import { publishFindings } from './graphwrite.js';
import { dueRiskText } from './engine/duewording.js';

// Every answer opens with the dataset it used and one line on how to switch (Rovo may pick a dataset itself).
export const DATASET_LINE = {
  demo: `Dataset: the demo company (${ORG_NAME}, SYNTHETIC). For this site's own data instead, ask again and say "this site".`,
  site: 'Dataset: this site (real data, read-only snapshot). For the demo company instead, ask again and say "demo company".',
};
const NOTICE = {
  demo: `SYNTHETIC demo data (the fictional software company "${ORG_NAME}"; every person and item is invented). The model is a HEURISTIC, not a measurement.`,
  site: 'Real data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.',
};
const MAX_ITEMS = 10;
// What Fault Line can write, in the answers where someone will ask "can you fix it?" next.
export const ACT_LINE = 'To act on this: on the Fault Line page, Heal, then Suggest handovers, creates unassigned handover tasks after you confirm. On this site\'s own data I can also publish these findings to the Teamwork Graph, after you confirm. Fault Line never reassigns work or edits work items.';

// ---------- lookup helpers ----------
const norm = s => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
function matchOne(list, q, what) {
  const n = norm(q);
  if (!n) throw new UserError(`Please name a ${what}.`);
  const exact = list.filter(x => norm(x.name) === n || norm(x.id) === n);
  const first = list.filter(x => norm(x.name).split(' ')[0] === n);
  const partial = list.filter(x => norm(x.name).includes(n));
  const hits = exact.length ? exact : first.length ? first : partial;
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw new UserError(`"${q}" matches several: ${hits.slice(0, 8).map(h => h.name).join(', ')}. Which one?`);
  return null;
}
export class UserError extends Error {}

function resolveTarget(graph, target, targetType) {
  const t = norm(targetType);
  const tries = t === 'team' ? ['team'] : t === 'vendor' ? ['vendor'] : t === 'person' ? ['person'] : ['person', 'team', 'vendor'];
  for (const type of tries) {
    const list = type === 'person' ? graph.people : type === 'team' ? graph.teams || [] : graph.vendors || [];
    const hit = matchOne(list, String(target).replace(/^(the\s+)?(team|vendor)\s+/i, ''), type);
    if (hit) return { type, id: hit.id };
  }
  const known = graph.people.slice(0, 12).map(p => p.name).join(', ');
  throw new UserError(`Nobody called "${target}" in this dataset. Some people: ${known}${graph.people.length > 12 ? ', ...' : ''}.${(graph.teams || []).length ? ` Teams: ${graph.teams.map(x => x.name).join(', ')}.` : ''}`);
}

function findItem(graph, q) {
  const n = norm(q);
  const w = graph.workItems.find(x => norm(x.key) === n) || graph.workItems.find(x => norm(x.title) === n);
  if (w) return w.id;
  const d = graph.docs.find(x => norm(x.title) === n) || graph.docs.filter(x => norm(x.title).includes(n)).at(0);
  if (d) return d.id;
  throw new UserError(`No work item or page matches "${q}". Use a work item key such as ${graph.workItems[0]?.key || 'ABC-1'}.`);
}

// ---------- formatting ----------
function namer(graph) {
  const byId = new Map([...graph.people, ...graph.workItems.map(w => ({ id: w.id, name: w.key })), ...graph.docs.map(d => ({ id: d.id, name: `page "${d.title}"` }))].map(x => [x.id, x.name]));
  const edgeType = new Map(graph.edges.map(e => [e.id, e.type]));
  return {
    name: id => byId.get(id) || id,
    chain: r => r.path.map((id, i) => (i === 0 ? byId.get(id) : `<-[${edgeType.get(r.edges[i - 1])}]- ${byId.get(id)}`)).join(' '),
  };
}
function itemLine(a, nm) {
  const when = a.kind !== 'work' ? 'orphaned page' : a.state === 'stalled' ? 'STALLED from day 0' : a.delayDays ? `delayed ${a.delayDays} days` : 'weakened, no delay';
  const risk = a.atRisk ? `; ${dueRiskText(a)}` : '';
  const title = a.kind === 'work' ? `${a.name} "${a.title}"` : `page "${a.title}"`;
  return `- ${title}: ${when}${risk}. Why: ${a.reasons[0].text}. Chain: ${nm.chain(a.reasons[0])}.`;
}

// ---------- actions ----------
// Who is asking. The platform's principal comes first; Rovo also repeats it in payload.context.
// Without an identity, site data is never returned (loadGraph refuses).
export function callerOf(payload, context) {
  return { accountId: context?.principal?.accountId || payload?.context?.accountId || null };
}

async function simulateCore({ target, targetType, dataset }, caller) {
  const { graph, dataset: ds, acl, notes } = await loadGraph(dataset, caller);
  const remove = resolveTarget(graph, target, targetType);
  const r = simulate(graph, { remove });
  return { graph, ds, r, acl, notes };
}

export async function simulateOutageAction(payload, context) {
  return run(async () => {
    const { graph, ds, r, notes } = await simulateCore({ target: payload?.target ?? payload?.personName, targetType: payload?.targetType, dataset: payload?.dataset }, callerOf(payload, context));
    const nm = namer(graph);
    const s = r.summary;
    const shown = r.affected.filter(a => a.state !== 'weakened').slice(0, MAX_ITEMS);
    const text = [
      `Scenario: ${r.meta.scenario.label} becomes unavailable (removed: ${r.meta.scenario.removedPeople.map(p => p.name).join(', ')}).`,
      `Result: ${s.stalled} stalled, ${s.delayed} delayed, ${s.atRisk} at risk of missing a due date, ${s.orphanedDocs} orphaned pages, ${s.weakened} weakened. Scenario impact ${s.impactScore}/100. Resilience score ${s.resilienceBefore} -> ${s.resilienceAfter}.`,
      `Assumptions: backup ramp-up ${r.meta.config.rampUpDays} days, orphaned page costs ${r.meta.config.docLossDays} days, dependency slack ${r.meta.config.dependencySlackDays} days.`,
      shown.length ? `Most severe ${shown.length} of ${r.affected.length} affected:` : 'Nothing stalls or slips in this scenario: everything this person touched is shared with others.',
      ...shown.map(a => itemLine(a, nm)),
      ACT_LINE,
    ].join('\n');
    return reply(ds, text, { summary: s, scenario: r.meta.scenario, affected: toJSON(shown).map(slim) }, notes);
  });
}

export async function whoCanCoverAction(payload, context) {
  return run(async () => {
    const { graph, dataset: ds, notes } = await loadGraph(payload?.dataset, callerOf(payload, context));
    const cfg = resolveConfig();
    const idx = indexGraph(graph, cfg);
    const nm = namer(graph);
    const q = payload?.item ?? payload?.target;
    let ids;
    let excluded;
    let heading;
    const person = (() => { try { return matchOne(graph.people, q, 'person'); } catch { return null; } })();
    if (person && !graph.workItems.some(w => norm(w.key) === norm(q))) {
      const crit = computeCriticality(idx);
      const all = [...idx.work.keys(), ...idx.docs.keys()].filter(id => crit.get(id).score > 0 && itemKnowledge(idx, id).sole && itemKnowledge(idx, id).topPersonId === person.id)
        .sort((a, b) => crit.get(b).score - crit.get(a).score || (a < b ? -1 : 1));
      ids = all.slice(0, MAX_ITEMS);
      excluded = new Set([person.id]);
      heading = all.length
        ? `${person.name} is the only contributor on ${all.length} open item(s) and page(s)${all.length > ids.length ? `; the ${ids.length} most critical are shown` : ''}. Backup candidates for each:`
        : `${person.name} is not the only contributor on any open item. No backups needed.`;
    } else {
      const id = findItem(graph, q);
      const k = itemKnowledge(idx, id);
      ids = [id];
      excluded = new Set(idx.contributorsOf(id).map(c => c.personId));
      heading = `${nm.name(id)} has ${k.contributors} contributor(s): ${idx.contributorsOf(id).map(c => `${nm.name(c.personId)} (${c.score})`).join(', ') || 'none'}. People nearby who could learn it:`;
    }
    const rows = ids.map(id => ({ id, name: nm.name(id), candidates: backupCandidates(idx, id, excluded).map(c => ({ personId: c.personId, name: nm.name(c.personId), score: c.score, via: c.via.slice(0, 2).map(v => nm.name(v.itemId)) })) }));
    const text = [heading, ...rows.map(r => `- ${r.name}: ${r.candidates.length ? r.candidates.map(c => `${c.name} (score ${c.score}, knows ${c.via.join(', ')})`).join('; ') : 'NOBODY nearby: this would stall.'}`),
      'Backup candidates are people who worked on neighbouring items (dependencies, related items, linked pages). Score = their contribution there.', ACT_LINE].join('\n');
    return reply(ds, text, { items: rows }, notes);
  });
}

export async function explainImpactAction(payload, context) {
  return run(async () => {
    const { graph, ds, r, notes } = await simulateCore(payload || {}, callerOf(payload, context));
    const nm = namer(graph);
    const id = findItem(graph, payload?.item);
    const a = r.affected.find(x => x.id === id);
    if (!a) return reply(ds, `${nm.name(id)} is not affected when ${r.meta.scenario.label} is unavailable: ${r.meta.scenario.label} did not contribute to it, or to anything it depends on.`, { affected: false }, notes);
    const text = [
      itemLine(a, nm),
      `All reasons (${a.reasons.length}):`,
      ...a.reasons.map((x, i) => `${i + 1}. ${x.text} (${x.days === Infinity ? 'stalls' : `${x.days} days`}). Chain: ${nm.chain(x)}.`),
      a.backups.length
        ? `Backup candidates: ${a.backups.map(b => `${b.name} (${b.score})`).join(', ')}.`
        : a.reasons[0].kind === 'blocked-by'
          ? `Its own contributors are still available: it is waiting on ${nm.name(a.reasons[0].path[1])}. Covering the item at the end of the chain (${nm.name(a.reasons[0].path.at(-2))}) unblocks it.`
          : 'No backup candidate was found next to this item.',
      `Criticality ${a.criticality} (priority + due-date urgency + work waiting on it).`,
    ].join('\n');
    return reply(ds, text, { item: slim(toJSON(a)) }, notes);
  });
}

export async function findFragileSpotsAction(payload, context) {
  return run(async () => {
    const { graph, dataset: ds, notes } = await loadGraph(payload?.dataset, callerOf(payload, context));
    const idx = indexGraph(graph, resolveConfig());
    const res = resilience(idx);
    // Same module and numbers as the page's Briefing (engine/briefing.js).
    const b = briefing(graph);
    const ranked = b.people.slice(0, 5).map(p => ({ personId: p.id, name: p.label, ...p.s }));
    const nm = namer(graph);
    const text = [
      b.story,
      `${b.why} ${b.whyDetail}`,
      b.rows.length ? `Who your team can least afford to lose (${PLAIN.ranking.charAt(0).toLowerCase()}${PLAIN.ranking.slice(1, -1)}):` : '',
      ...b.rows.map((r, i) => `${i + 1}. ${r.label}: ${r.line} (${r.affected} ${PLAIN.affected}).`),
      `Resilience: ${res.score}/100. ${PLAIN.resilience}`,
      'Most fragile items:',
      ...res.topCosts.slice(0, 5).map(c => `- ${nm.name(c.id)}: ${c.why}${c.holder ? ` (${nm.name(c.holder)})` : ''}; criticality ${c.criticality}.`),
    ].filter(Boolean).join('\n');
    return reply(ds, text, { resilience: res.score, story: b.story, briefing: b.rows.map(r => ({ type: r.type, label: r.label, line: r.line, affected: r.affected, ...r.s })), people: ranked, items: res.topCosts.slice(0, 5) }, notes);
  });
}

export async function publishFindingsAction(payload, context) {
  return run(async () => {
    if (normDataset(payload?.dataset) === 'demo') throw new UserError('Findings can only be published for this site\'s own data (the demo dataset has no real work items to link to). Ask with dataset "site" after a scan.');
    // Computed on what the PUBLISHER can see; each finding is then readable only by people who can see every item it mentions.
    const { graph, ds, r, acl, notes } = await simulateCore({ ...(payload || {}), dataset: 'site' }, callerOf(payload, context));
    const out = await publishFindings(graph, r, acl);
    return reply(ds, out.text, out, notes);
  });
}
const normDataset = d => (['demo', 'synthetic', 'sample', ...ORG_ALIASES].includes(String(d || '').toLowerCase().trim()) ? 'demo' : d);

// ---------- plumbing ----------
function slim(a) {
  return { id: a.id, key: a.kind === 'work' ? a.name : undefined, title: a.title, state: a.state, delayDays: a.delayDays, atRisk: a.atRisk, slipDate: a.slipDate, reason: a.reasons?.[0]?.text, path: a.reasons?.[0]?.path };
}
function reply(dataset, text, data, notes = []) {
  const extra = notes.length ? `\n\nNote: ${notes.join(' ')}` : '';
  return { dataset, notice: NOTICE[dataset], text: `${DATASET_LINE[dataset]}\n${NOTICE[dataset]}\n\n${text}${extra}`, data, notes };
}
async function run(fn) {
  try { return await fn(); } catch (e) {
    if (e instanceof UserError || e instanceof UserFacingError) return { error: e.message };
    console.error('action failed', e);
    return { error: 'Fault Line hit an internal error. Please try again; if it repeats, the app logs have details.' };
  }
}
