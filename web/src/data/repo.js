// A scanned repository in the shape the dashboard draws. All numbers come from the scan and the engine.
import { toEngineGraph, repoSummary, fileIndex, folderOf, importanceOf, REPO_CONFIG } from '../../../scan/repograph.js';
import { handoverPlan, planToMarkdown } from '../../../scan/handover.js';
import { simulate } from '../../../app/src/engine/cascade.js';
import { indexGraph } from '../../../app/src/engine/model.js';
import { resolveConfig } from '../../../app/src/engine/config.js';
import { resilience } from '../../../app/src/engine/metrics.js';
import { num, plural, pct } from '../dom.js';

const CANDIDATES = 14;
const short = p => p.slice(p.lastIndexOf('/') + 1);

/** "113 files stall and 33 slow down", with the verbs agreeing for one file. */
export function effectsText(stalled, delayed) {
  const effects = [
    stalled ? `${plural(stalled, 'file')} ${stalled === 1 ? 'stalls' : 'stall'}` : null,
    delayed ? `${stalled ? num(delayed) : plural(delayed, 'file')} ${delayed === 1 ? 'slows' : 'slow'} down` : null,
  ].filter(Boolean);
  return effects.length ? effects.join(' and ') : 'no file stalls or slows';
}

/** Treemap groups: the first two folder levels. */
const groupOf = path => { const d = folderOf(path); return d === '(root)' ? '(root)' : d.split('/').slice(0, 2).join('/'); };

export function repoDataset(scan, { showNames = false, example = null } = {}) {
  const graph = toEngineGraph(scan, { showNames });
  const summary = repoSummary(scan);
  const { authors, touched } = fileIndex(scan);
  const cfg = resolveConfig(REPO_CONFIG);
  const label = i => (showNames && scan.people[i].name ? scan.people[i].name : scan.people[i].label);
  const indexOfId = new Map(scan.people.map((p, i) => [p.id, i]));
  const personOfKey = key => indexOfId.get(key.replace('person:', ''));

  const importers = scan.files.map(() => []);
  const imports = scan.files.map(() => []);
  for (const [a, b] of scan.deps || []) { imports[a].push(b); importers[b].push(a); }

  const groupsByName = new Map();
  scan.files.forEach((f, i) => {
    const g = groupOf(f.p);
    if (!groupsByName.has(g)) groupsByName.set(g, []);
    groupsByName.get(g).push({ id: `f${i}`, label: short(f.p), path: f.p, weight: Math.sqrt(1 + importanceOf(f)) });
  });
  const groups = [...groupsByName].map(([name, items]) => ({ name, items }));

  const cache = new Map();
  const scenario = key => {
    if (!cache.has(key)) cache.set(key, simulate(graph, { remove: { type: 'person', id: key.replace('person:', '') }, config: REPO_CONFIG }));
    return cache.get(key);
  };

  // People worth simulating: the ones who alone author the most active files. Others stay available in the picker.
  const candidates = summary.ranked.filter(r => r.sole > 0).slice(0, CANDIDATES);
  const rows = candidates.map(c => ({ key: `person:${c.id}`, label: label(c.p), inactive: c.inactive, sole: c.sole, last: scan.people[c.p].last, stalled: null, slowed: null }));
  let next = 0;
  const rankStep = () => {
    if (next >= rows.length) return false;
    const r = scenario(rows[next].key).summary;
    rows[next].stalled = r.stalled; rows[next].slowed = r.delayed;
    next++;
    return next < rows.length;
  };
  const sortRows = () => [...rows].sort((a, b) => ((b.stalled ?? 0) + (b.slowed ?? 0)) - ((a.stalled ?? 0) + (a.slowed ?? 0)) || b.sole - a.sole);
  // Open on someone who can still hand over, unless they hold far less than someone who has already gone quiet.
  const defaultKey = () => {
    const most = list => list.reduce((m, r) => (!m || r.sole > m.sole ? r : m), null);
    const active = most(rows.filter(r => !r.inactive));
    const gone = most(rows.filter(r => r.inactive));
    const pick = active && (!gone || active.sole >= 0.3 * gone.sole) ? active : gone;
    return pick?.key ?? (scan.people[0] ? `person:${scan.people[0].id}` : null);
  };

  const overview = id => {
    const a = authors[+id.slice(1)];
    if (!a.length) return 'none';
    if (a.length > 1) return 'shared';
    return scan.people[a[0].p].inactive ? 'gone' : 'sole';
  };

  const story = key => {
    const i = personOfKey(key);
    const p = scan.people[i];
    const s = scenario(key).summary;
    const sole = summary.soleByPerson[i].length;
    const what = effectsText(s.stalled, s.delayed);
    const lead = p.inactive ? `${label(i)} stopped committing on ${p.last}. Without them, ${what}.` : `If ${label(i)} leaves, ${what}.`;
    const rest = sole ? `${p.inactive ? 'That risk is already here: they are' : 'They are'} the only author of ${num(sole)} of ${plural(summary.files, 'file')}.` : 'Every file they author has another author.';
    return { lead, rest };
  };

  const stats = key => {
    const s = key ? scenario(key).summary : null;
    return [
      { value: summary.truckFactor, label: 'Truck factor', help: 'The fewest people whose departure leaves less than half of the files with any author.' },
      { value: pct(summary.soleShare), label: 'Files with one author', help: `${num(summary.soleFiles)} of ${num(summary.files)} files (degree-of-authorship).` },
      { value: num(summary.soleInactive), label: 'Held only by inactive people', help: 'Files whose only author has not committed for a year before the newest commit.' },
      { value: s ? s.resilienceBefore : resilience(indexGraph(graph, cfg)).score, after: s?.resilienceAfter, label: 'Resilience (0–100)', help: 'High means the active files are shared by several people. The second number is the score without this person.' },
    ];
  };

  /** itemId -> step in the failure animation: 0 = the person's own files, 1.. = files that import them. */
  const stepsOf = affected => {
    const out = new Map();
    for (const a of affected) {
      if (a.state === 'weakened') continue;
      out.set(a.id, { from: (a.reasons[0]?.path.length ?? 2) > 2 ? a.reasons[0].path[1] : null, state: a.state === 'stalled' ? 'stalled' : 'delayed', hop: Math.max(0, (a.reasons[0]?.path.length ?? 2) - 2), rank: a.criticality });
    }
    return out;
  };
  const hops = key => stepsOf(scenario(key).affected);
  /** The same departure, after each suggested successor has learned the listed files. */
  const hopsAfterPlan = (key, thePlan) => stepsOf(simulate(healed(thePlan.assignments), { remove: { type: 'person', id: key.replace('person:', '') }, config: REPO_CONFIG }).affected);

  const nameOfNode = id => (id.startsWith('f') ? scan.files[+id.slice(1)].p : label(indexOfId.get(id)));

  const explain = (row, key) => {
    const r = row.reasons[0];
    const who = label(personOfKey(key));
    if (!r) return '';
    if (r.kind === 'sole-holder') return `${who} is its only author, and nobody else active has changed it or anything linked to it.`;
    if (r.kind === 'ramp-up') return `${who} is its only author. ${row.backups[0] ? `${nameOfNode(row.backups[0].personId)} is closest to it` : 'Someone is close to it'}; taking it over is modelled as ${r.days} days.`;
    if (r.kind === 'knowledge-loss') return `${who} is one of its authors; the others remain.`;
    if (r.kind === 'blocked-by') return `It imports ${short(nameOfNode(r.path[1]))}, which is ${scenario(key).affected.find(a => a.id === r.path[1])?.state === 'stalled' ? 'stalled' : 'slowed'}. Modelled as ${r.days} days slower.`;
    return r.text;
  };

  const detail = (id, key) => {
    const i = +id.slice(1);
    const f = scan.files[i];
    const row = key ? scenario(key).affected.find(a => a.id === id) : null;
    const who = list => list.map(x => `${label(x.p)}${scan.people[x.p].inactive ? ' (inactive)' : ''}`);
    const chain = row ? row.reasons[0]?.path.map(nameOfNode) : null;
    return {
      title: short(f.p), path: f.p,
      link: scan.repo.owner ? `https://github.com/${scan.repo.owner}/${scan.repo.name}/blob/${scan.repo.branch || 'HEAD'}/${f.p.split('/').map(encodeURIComponent).join('/')}` : null,
      rows: [
        ['Authors', authors[i].length ? authors[i].map(a => `${label(a.p)}${scan.people[a.p].inactive ? ' (inactive)' : ''} · DOA ${a.doa.toFixed(2)} · ${plural(a.dl, 'change')}`) : ['No one qualifies: knowledge is spread']],
        ['Also changed it', touched[i].length ? who(touched[i]) : ['Nobody else']],
        ['Created by', [f.c >= 0 ? label(f.c) : 'Unknown (a bot or a merge commit)']],
        ['Changes', [`${plural(f.t, 'change')} in all, ${num(f.r)} in the last year, last one ${plural(f.d, 'day')} before the newest commit`]],
        ['Imports', [plural(imports[i].length, 'file')]],
        ['Imported by', [importers[i].length ? `${plural(importers[i].length, 'file')}: ${importers[i].slice(0, 4).map(j => short(scan.files[j].p)).join(', ')}${importers[i].length > 4 ? '…' : ''}` : '0 files']],
      ],
      state: row?.state ?? null,
      why: row ? explain(row, key) : null,
      chain,
    };
  };

  const plan = key => handoverPlan(scan, { personId: key ? key.replace('person:', '') : null, label, maxFolders: 60 });

  /** What the engine says if each listed successor became a second author of the listed files. */
  const healed = assignments => {
    const newOwner = 'new-owner';
    const extra = assignments.map((a, n) => ({ id: `heal${n}`, type: 'assignee', from: a.to === null ? newOwner : scan.people[a.to].id, to: `f${a.file}`, weight: authors[a.file].find(x => x.p === a.from)?.doa ?? 4 }));
    const people = assignments.some(a => a.to === null) ? [...graph.people, { id: newOwner, name: 'New owner' }] : graph.people;
    return { ...graph, people, edges: [...graph.edges, ...extra] };
  };
  const FIRST = 3;
  const impact = (key, thePlan) => {
    if (!thePlan.assignments.length) return null;
    const after = healed(thePlan.assignments);
    const res = g => resilience(indexGraph(g, cfg)).score;
    const out = { resilience: [res(graph), res(after)] };
    if (key) {
      const remove = { type: 'person', id: key.replace('person:', '') };
      const a = simulate(after, { remove, config: REPO_CONFIG }).summary;
      const b = scenario(key).summary;
      out.stalled = [b.stalled, a.stalled];
      out.slowed = [b.delayed, a.delayed];
      if (thePlan.folders.length > FIRST) {
        // What the riskiest few folders alone would achieve: the part a team can actually start with.
        const files = new Set(thePlan.folders.slice(0, FIRST).flatMap(f => f.fileIds));
        const some = simulate(healed(thePlan.assignments.filter(x => files.has(x.file))), { remove, config: REPO_CONFIG }).summary;
        out.first = { folders: FIRST, stalled: some.stalled };
      }
    }
    return out;
  };

  const notes = [
    `${num(scan.window.commits)} commits from ${scan.window.since} to ${scan.window.until}; ${plural(scan.window.merges, 'merge')} and ${plural(scan.window.bots, 'commit')} by bots and AI tools not counted.`,
    `${plural(summary.files, 'file')} analysed; ${num(scan.stats.filesIgnored + scan.stats.filesGenerated)} generated, vendored, test-data or changelog files left out${scan.stats.filesDropped ? `; ${num(scan.stats.filesDropped)} least active files not drawn` : ''}.`,
    scan.depsInfo ? `${plural(scan.depsInfo.edges, 'import link')} found in ${plural(scan.depsInfo.read, 'source file')}.` : 'Imports were not read.',
  ];

  const pathOf = id => scan.files[+id.slice(1)].p;

  return {
    pathOf, hopsAfterPlan, years: scan.years || [], kind: 'repo', key: `${scan.repo.owner}/${scan.repo.name}`, title: `${scan.repo.owner}/${scan.repo.name}`,
    private: !!scan.private,
    subtitle: example ? `Saved example · scanned ${example.scanned} · commit ${scan.repo.head}`
      : scan.private ? `Private repository · read into server memory for this scan, not stored · commit ${scan.repo.head}` : `Live scan · commit ${scan.repo.head}`,
    example, synthetic: false, notes, groups,
    people: rows.length ? rows : [], allPeople: scan.people.map((p, i) => ({ key: `person:${p.id}`, label: label(i), inactive: p.inactive })),
    rankStep, sortRows, defaultKey, scenario, story, stats, overview, hops, detail, plan, impact,
    nameFor: key => label(personOfKey(key)),
    markdown: thePlan => planToMarkdown(thePlan, { repo: `${scan.repo.owner}/${scan.repo.name}`, asOf: scan.window.asOf }),
    words: { item: 'file', items: 'files', stalled: 'Stalled', delayed: 'Slowed', unit: 'author' },
    legend: [['sole', 'one author'], ['gone', 'one author, inactive'], ['shared', 'two or more authors'], ['none', 'no clear author']],
    hasNames: scan.people.some(p => 'name' in p),
  };
}
