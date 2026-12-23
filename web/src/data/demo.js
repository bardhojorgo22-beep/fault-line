// The synthetic demo company (Tarnwick Labs) in the same shape. It runs entirely in the browser.
import { generateDemoCompany } from '../../../app/src/engine/seed.js';
import { briefing, storySentence, displayLabel } from '../../../app/src/engine/briefing.js';
import { simulate } from '../../../app/src/engine/cascade.js';
import { indexGraph } from '../../../app/src/engine/model.js';
import { resolveConfig } from '../../../app/src/engine/config.js';
import { computeCriticality, resilience } from '../../../app/src/engine/metrics.js';
import { healingPlan, applyHealing, healingImpact } from '../../../app/src/engine/heal.js';
import { ORG_NAME } from '../../../app/src/engine/org.js';
import { plural, num } from '../dom.js';

const PROJECTS = { PLAT: 'Platform', PAY: 'Payments', DATA: 'Data', MOB: 'Mobile', OPS: 'Customer Ops' };

export function demoDataset() {
  const graph = generateDemoCompany();
  const cfg = resolveConfig();
  const idx = indexGraph(graph, cfg);
  const crit = computeCriticality(idx);
  const b = briefing(graph);

  const removeOf = key => { const [type, id] = key.split(':'); return { type, id }; };
  const cache = new Map();
  const scenario = key => {
    if (!cache.has(key)) cache.set(key, simulate(graph, { remove: removeOf(key) }));
    return cache.get(key);
  };

  const groupsByName = new Map();
  const add = (group, item) => { if (!groupsByName.has(group)) groupsByName.set(group, []); groupsByName.get(group).push(item); };
  const groupName = k => (PROJECTS[k] ? `${k} · ${PROJECTS[k]}` : k);
  for (const w of graph.workItems) add(groupName(w.project), { id: w.id, label: w.key, path: `${w.key} ${w.title}`, weight: 1 + crit.get(w.id).score });
  for (const d of graph.docs) add(groupName(d.space), { id: d.id, label: d.title, path: d.title, weight: 1 + crit.get(d.id).score, doc: true });
  const groups = [...groupsByName].map(([name, items]) => ({ name, items }));

  const row = (type, x) => ({ key: `${type}:${x.id}`, label: displayLabel(type, x.label), inactive: false, stalled: x.s.stalled, slowed: x.s.delayed, missed: x.s.atRisk, group: type !== 'person' });
  const rows = [...b.people.slice(0, 8).map(x => row('person', x)), ...b.groups.slice(0, 2).map(x => row(x.type, x))];

  const overview = id => {
    if (idx.work.get(id)?.status === 'done') return 'done';
    const n = idx.contributorsOf(id).length;
    return n === 0 ? 'none' : n === 1 ? 'sole' : 'shared';
  };

  const story = key => {
    const r = scenario(key);
    const sc = r.meta.scenario;
    // The headline is the first sentence; the rest is detail.
    const [lead, ...more] = storySentence({ type: sc.type, label: sc.label }, r.summary).split(/(?<=\.)\s+(?=[A-Z0-9])/);
    return { lead, rest: [...more, `${plural(r.summary.orphanedDocs, 'page')} would be left with no author.`].join(' ') };
  };

  const base = resilience(idx, crit).score;
  /** The departure simulated again, once each suggested backup has learned their listed items. */
  const afterCache = new Map();
  const after = (key, p) => {
    if (!afterCache.has(key)) afterCache.set(key, simulate(applyHealing(graph, p.assignments), { remove: removeOf(key) }));
    return afterCache.get(key);
  };
  /** thePlan: given while the page shows the departure after the handover, so that the tiles agree with the map. */
  const stats = (key, thePlan = null) => {
    const s = !key ? null : thePlan?.assignments.length ? after(key, thePlan).summary : scenario(key).summary;
    return [
      { value: s ? num(s.stalled) : '0', label: 'Work items stalled', help: 'Nobody else has touched them or anything next to them.' },
      { value: s ? num(s.delayed) : '0', label: 'Delayed', help: 'A backup has to ramp up, or they wait on something that does.' },
      { value: s ? num(s.atRisk) : '0', label: 'Due dates missed', help: s?.firstMissedDue ? `The first on ${s.firstMissedDue}.` : '' },
      { value: base, after: s?.resilienceAfter, label: 'Resilience (0–100)', help: 'High means critical work is shared by several people.' },
    ];
  };

  const hops = key => {
    const out = new Map();
    for (const a of scenario(key).affected) {
      const state = a.state === 'orphaned-doc' ? 'stalled' : a.state;
      out.set(a.id, { from: (a.reasons[0]?.path.length ?? 2) > 2 ? a.reasons[0].path[1] : null, state, hop: state === 'weakened' ? 0 : Math.max(0, (a.reasons[0]?.path.length ?? 2) - 2), rank: a.criticality });
    }
    return out;
  };

  const hopsAfterPlan = (key, p) => {
    const out = new Map();
    for (const a of after(key, p).affected) {
      if (a.state === 'weakened') continue;
      out.set(a.id, { from: (a.reasons[0]?.path.length ?? 2) > 2 ? a.reasons[0].path[1] : null, state: a.state === 'delayed' ? 'delayed' : 'stalled', hop: Math.max(0, (a.reasons[0]?.path.length ?? 2) - 2), rank: a.criticality });
    }
    for (const a of p.assignments) if (!out.has(a.itemId)) out.set(a.itemId, { from: null, state: 'handed', hop: 0, rank: 0 });
    return out;
  };
  const handedTo = (id, p) => idx.people.get(p?.assignments.find(a => a.itemId === id)?.backupId)?.name ?? null;
  const afterStory = (key, p) => {
    const s = after(key, p).summary;
    const uncovered = p.folders.filter(f => !f.successor).reduce((n, f) => n + f.fileCount, 0);
    return {
      lead: `After the handover, ${plural(s.stalled, 'work item')} ${s.stalled === 1 ? 'stalls' : 'stall'}, ${num(s.delayed)} ${s.delayed === 1 ? 'is' : 'are'} delayed and ${num(s.atRisk)} ${s.atRisk === 1 ? 'misses its' : 'miss their'} due date.`,
      rest: [
        `The price: each suggested backup has to learn their listed items, ${plural(p.assignments.length, 'item')} in all.`,
        uncovered ? `${plural(uncovered, 'listed item')} with no obvious backup ${uncovered === 1 ? 'is' : 'are'} left as ${uncovered === 1 ? 'it is' : 'they are'}.` : null,
        s.orphanedDocs ? `${plural(s.orphanedDocs, 'page')} would still be left with no author.` : null,
      ].filter(Boolean).join(' '),
    };
  };
  const pathOf = id => (idx.work.get(id) ? `${idx.work.get(id).key} ${idx.work.get(id).title}` : idx.docs.get(id)?.title ?? id);

  const nameOf = id => idx.work.get(id)?.key ?? idx.docs.get(id)?.title ?? idx.people.get(id)?.name ?? id;

  const detail = (id, key) => {
    const w = idx.work.get(id);
    const d = idx.docs.get(id);
    const r = key ? scenario(key).affected.find(a => a.id === id) : null;
    const contributors = idx.contributorsOf(id).map(c => `${idx.people.get(c.personId).name} · ${[...new Set(c.edges.map(e => e.type))].join(', ')}`);
    return {
      title: w ? w.key : d.title, path: w ? w.title : `Page in ${d.space}`, link: null,
      rows: [
        ['Who has worked on it', contributors.length ? contributors : ['Nobody']],
        ...(w ? [['Status', [w.status.replace('_', ' ')]], ['Priority', [w.priority]], ['Due', [w.dueDate || 'No due date']]] : []),
      ],
      state: r ? (r.state === 'orphaned-doc' ? 'stalled' : r.state) : null,
      why: r ? r.reasons[0]?.text : null,
      chain: r?.reasons[0]?.path.map(nameOf) ?? null,
    };
  };

  const plan = key => {
    if (!key || !key.startsWith('person:')) return { heuristic: true, folders: [], assignments: [], totalFolders: 0, note: 'Pick a person to plan a handover. Team and vendor scenarios have no single handover.' };
    const h = healingPlan(graph, key.slice(7), { maxItems: 24 });
    const holder = h.name;
    const card = (backupName, items) => {
      const titles = items.map(i => (i.key ? `${i.key} ${i.title}` : i.title));
      return {
        folder: backupName ? `Hand to ${backupName}` : 'No obvious backup',
        files: titles, fileCount: items.length,
        flagged: { label: holder, inactive: false, why: [`Only person on ${plural(h.soleItems, 'item')}`] },
        successor: backupName ? { label: backupName, why: [`has worked next to ${plural(items.length, 'of these items', 'of these items')}`] } : null,
        second: null,
        noSuccessorReason: backupName ? null : 'Nobody has worked on anything next to these. Choose an owner.',
        filesFirst: items.slice(0, 3).map(i => ({ path: i.key ? `${i.key} ${i.title}` : i.title, why: `criticality ${i.criticality}` })),
        checklist: backupName
          ? [`${holder} walks ${backupName} through ${items[0].key || items[0].title}.`, 'Write down what is in their head on the linked page.', `${backupName} takes one of these items next, with ${holder} reviewing.`]
          : [`Pick an owner and pair them with ${holder} this week.`, 'Write down what is in their head on the linked page.'],
      };
    };
    const byId = new Map(h.items.map(i => [i.id, i]));
    const folders = h.byBackup.map(g => card(g.name, g.itemIds.map(id => byId.get(id))));
    if (h.noBackup.length) folders.push(card(null, h.noBackup.map(id => byId.get(id))));
    return { heuristic: true, folders, totalFolders: folders.length, assignments: h.items.filter(i => i.backup).map(i => ({ itemId: i.id, backupId: i.backup.personId })) };
  };

  const impact = (key, p) => {
    if (!key?.startsWith('person:') || !p.assignments.length) return null;
    const x = healingImpact(graph, key.slice(7), p.assignments);
    const res = g => resilience(indexGraph(g, cfg)).score;
    return { resilience: [res(graph), res(applyHealing(graph, p.assignments))], stalled: [x.before.stalled, x.after.stalled], slowed: [x.before.delayed, x.after.delayed], missed: [x.before.atRisk, x.after.atRisk] };
  };

  const markdown = p => [`# Handover plan (SYNTHETIC demo company ${ORG_NAME})`, '', ...p.folders.flatMap(f => [`## ${f.folder}`, ...f.files.map(t => `- ${t}`), '', ...f.checklist.map(c => `- [ ] ${c}`), ''])].join('\n');

  return {
    pathOf, hopsAfterPlan, handedTo, afterStory, isPage: id => idx.docs.has(id), definitions: null, kind: 'demo', key: 'demo', title: ORG_NAME,
    // Its dates are its own: without this line, "the first on ..." reads as a date already past.
    subtitle: `A fictional software company, as of ${graph.meta.asOf} · runs in your browser, no Atlassian account`, synthetic: true, example: null,
    notes: [`SYNTHETIC data: ${graph.people.length} people, ${graph.workItems.length} work items and ${graph.docs.length} pages, all invented, dated as of ${graph.meta.asOf}.`, 'This is the demo company of the original Jira app, with the same engine and the same numbers.'],
    groups, people: rows, allPeople: graph.people.map(p => ({ key: `person:${p.id}`, label: p.name, inactive: false })),
    rankStep: () => false, sortRows: () => rows, defaultKey: () => rows[0].key, scenario, story, stats, overview, hops, detail, plan, impact, markdown,
    nameFor: key => scenario(key).meta.scenario.label,
    words: { item: 'item', items: 'work items', stalled: 'Stalled', delayed: 'Delayed', unit: 'person' },
    legend: [['sole', 'one person'], ['shared', 'two or more'], ['done', 'finished']],
    hasNames: false,
  };
}
