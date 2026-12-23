// The handover plan: for each folder where one person is the only author of files that matter, who should take over,
// which files to write down first, a short checklist, and why that person was flagged. Every number comes from the
// scan. The suggestions are a HEURISTIC starting point, not an instruction.
import { fileIndex, folderOf, importanceOf } from './repograph.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// What a team would cover first: source code (0), then tests (1), tooling and settings (2), then docs, examples and
// playgrounds (3). Going by the path is a HEURISTIC, like the file kinds themselves.
const EXTRA_DIRS = /(^|\/)(docs?|docs[_-]src|examples?|samples?|demos?|playgrounds?|benchmarks?|bench)\//i;
const PACKAGE_NAME = /(^|\/)(com|org|net|io)\/examples?(?=\/)/gi; // com/example/ is a Java package, not a folder of examples
// Tool folders count only at the top: deeper down, "tools" is often the product itself.
const TOOLING = /^(tools?|tooling|maint|ci|hack)\/|(^|\/)(scripts|\.[^/]+|migrations)(\/|$)|^script\/|\.config\.[cm]?[jt]s$/i;
export function tierOf(f) {
  if (f.k === 'docs' || EXTRA_DIRS.test(f.p.replace(PACKAGE_NAME, '$1$2'))) return 3;
  if (TOOLING.test(f.p)) return 2;
  if (f.k === 'test') return 1;
  return f.k === 'code' ? 0 : 2;
}

/**
 * personId: plan only for that person's sole files; otherwise for whoever holds most in each folder.
 * label(i): how to name person index i (anonymised label or display name).
 * effects: file index -> 'stalled' | 'delayed' when that person leaves, if the caller has simulated it.
 *
 * A folder has the tier of the best file held alone in it. Source code folders come first. After them, the folders
 * where something would stall come before those where nothing would, and each lot is in tier order. Within a tier:
 * most files of that tier stalling, then slowing down, then activity.
 */
export function handoverPlan(scan, { personId = null, maxFolders = 8, label = i => scan.people[i].label, effects = null } = {}) {
  const { authors, touched } = fileIndex(scan);
  const only = personId === null ? null : scan.people.findIndex(p => p.id === personId);
  if (personId !== null && only < 0) throw new Error(`Unknown person ${personId}`);
  const importers = new Map(); // file -> files that import it
  const neighbours = scan.files.map(() => new Set());
  for (const [from, to] of scan.deps || []) { if (!importers.has(to)) importers.set(to, []); importers.get(to).push(from); neighbours[from].add(to); neighbours[to].add(from); }
  for (const [a, b] of scan.co || []) { neighbours[a].add(b); neighbours[b].add(a); }

  const inFolder = new Map();
  scan.files.forEach((f, i) => { const d = folderOf(f.p); if (!inFolder.has(d)) inFolder.set(d, []); inFolder.get(d).push(i); });

  const folders = [];
  for (const [folder, list] of inFolder) {
    const held = new Map(); // person -> sole files in this folder
    for (const i of list) {
      if (authors[i].length !== 1) continue;
      const p = authors[i][0].p;
      if (only !== null && p !== only) continue;
      if (!held.has(p)) held.set(p, []);
      held.get(p).push(i);
    }
    if (!held.size) continue;
    const weigh = fs => fs.reduce((s, i) => s + importanceOf(scan.files[i]), 0);
    const [flagged, soleFiles] = [...held].sort((a, b) => weigh(b[1]) - weigh(a[1]) || b[1].length - a[1].length || a[0] - b[0])[0];
    const tier = Math.min(...soleFiles.map(i => tierOf(scan.files[i])));
    const core = soleFiles.filter(i => tierOf(scan.files[i]) === tier);
    const count = (fs, state) => fs.filter(i => effects?.get(i) === state).length;
    folders.push({
      folder, list, flagged, soleFiles, tier, risk: weigh(core), coreStalls: count(core, 'stalled'), coreSlows: count(core, 'delayed'),
      stalls: count(soleFiles, 'stalled'), slows: count(soleFiles, 'delayed'),
    });
  }
  const lot = f => (f.tier === 0 ? 0 : f.stalls ? 1 : 2);
  folders.sort((a, b) => lot(a) - lot(b) || a.tier - b.tier || b.coreStalls - a.coreStalls || b.coreSlows - a.coreSlows || b.risk - a.risk
    || b.soleFiles.length - a.soleFiles.length || (a.folder < b.folder ? -1 : 1));

  const items = folders.slice(0, maxFolders).map(x => describe(x, { scan, authors, touched, importers, neighbours, label, effects }));
  return {
    heuristic: true, personId, totalFolders: folders.length, soleFiles: folders.reduce((s, f) => s + f.soleFiles.length, 0), folders: items,
    // What the plan assumes happens: every listed file gets a second author, the suggested successor, or (to: null)
    // a new owner the team has to choose, also where the closest person barely knows the files.
    assignments: items.flatMap(f => f.fileIds.map(i => ({ file: i, from: f.flagged.index, to: f.successor && !f.successor.thin ? f.successor.index : null }))),
  };
}

/** What the folder's files held alone would do without that person, in words. */
function outlook(stalls, slows) {
  const down = `${slows} ${slows === 1 ? 'slows' : 'slow'} down`;
  if (!stalls) return slows ? `Without them, none of these would stall; ${down}` : null;
  return `Without them, ${stalls} of these ${stalls === 1 ? 'stalls' : 'stall'}${slows ? ` and ${down}` : ''}`;
}

function describe({ folder, list, flagged, soleFiles, stalls, slows }, { scan, authors, touched, importers, neighbours, label, effects }) {
  const person = scan.people[flagged];
  let mine = 0; let all = 0; let floor = false;
  for (const i of list) {
    all += scan.files[i].t; // every counted change, also by people the scan counts but does not list
    const theirs = authors[i].find(a => a.p === flagged) || touched[i].find(t => t.p === flagged);
    if (theirs) mine += theirs.dl;
    // Of those who have left, the scan lists only a few per file, and one of the others may be this person.
    else if (person.inactive && scan.files[i].u) floor = true;
  }
  const created = soleFiles.filter(i => scan.files[i].c === flagged).length;
  const why = [
    `Only author of ${soleFiles.length} of ${plural(list.length, 'file')} here (degree-of-authorship)`,
    effects ? outlook(stalls, slows) : null,
    created ? `Created ${created} of them` : null,
    all ? `Made ${floor ? 'at least ' : ''}${Math.round((100 * mine) / all)}% of the counted changes in this folder` : null,
    person.inactive ? `Inactive: no commit since ${person.last}` : null,
  ].filter(Boolean);

  // Successor: active people, ranked by how close they already are to the files at risk.
  const score = new Map(); // p -> { changed, changes, authored, linked }
  const get = p => { if (!score.has(p)) score.set(p, { changed: 0, changes: 0, authored: 0, linked: 0 }); return score.get(p); };
  for (const i of soleFiles) for (const t of touched[i]) if (t.p !== flagged) { const s = get(t.p); s.changed++; s.changes += t.dl; }
  for (const i of list) for (const a of authors[i]) if (a.p !== flagged && !soleFiles.includes(i)) get(a.p).authored++;
  const linkedFiles = new Set();
  for (const i of soleFiles) for (const n of neighbours[i]) if (!soleFiles.includes(n)) linkedFiles.add(n);
  for (const n of linkedFiles) for (const a of authors[n]) if (a.p !== flagged) get(a.p).linked++;
  const rank = [...score].filter(([p]) => !scan.people[p].inactive)
    .map(([p, s]) => ({ p, s, v: 3 * s.changes + 2 * s.authored + s.linked }))
    .filter(c => c.v > 0).sort((a, b) => b.v - a.v || a.p - b.p);
  const describeCandidate = c => c && ({
    index: c.p, id: scan.people[c.p].id, label: label(c.p),
    // Closest is not the same as ready: say so when they made at most two changes here and author nothing else in the folder.
    thin: !c.s.authored && c.s.changes <= 2,
    why: [
      c.s.changed ? `already changed ${plural(c.s.changed, 'of these files', 'of these files')} (${plural(c.s.changes, 'change')})` : null,
      c.s.authored ? `is an author of ${plural(c.s.authored, 'other file')} in this folder` : null,
      c.s.linked ? `is an author of ${plural(c.s.linked, 'file')} linked to these by imports or co-changes` : null,
    ].filter(Boolean),
  });
  const successor = describeCandidate(rank[0]) || null;
  const second = describeCandidate(rank[1]) || null;

  const ranked = [...soleFiles].sort((a, b) => tierOf(scan.files[a]) - tierOf(scan.files[b]) || (importers.get(b)?.length || 0) - (importers.get(a)?.length || 0) || scan.files[b].r - scan.files[a].r || scan.files[b].t - scan.files[a].t || a - b);
  const filesFirst = ranked.slice(0, 3).map(i => {
    const f = scan.files[i];
    const n = importers.get(i)?.length || 0;
    return { index: i, path: f.p, why: [n ? `imported by ${plural(n, 'file')}` : null, f.r ? `${plural(f.r, 'change')} in the last year` : `no change for ${plural(f.d, 'day')}`].filter(Boolean).join(', ') };
  });
  const first = filesFirst[0].path.split('/').pop();
  // Someone who barely knows the files is named as closest, but the checklist does not appoint them.
  const ready = successor && !successor.thin ? successor : null;
  const who = ready ? ready.label : 'the new owner';
  const holder = label(flagged);
  const where = folder === '(root)' ? 'the repository root' : `${folder}/`;
  const subject = ready ? ready.label : 'The new owner'; // at the start of a sentence; a name is left as it is
  const checklist = [
    person.inactive
      ? `Ask ${holder} for a one-off walkthrough if they can still be reached; if not, ${who} reads ${first} and writes down what is unclear.`
      : `${holder} walks ${who} through ${first} (record the call or write notes).`,
    `Write a short note in ${where} saying what these files do and what goes wrong with them.`,
    `${subject} makes one real change to ${first}${person.inactive ? '' : `, reviewed by ${holder}`}.`,
    `Add ${who} as a reviewer for ${where} (a CODEOWNERS line).`,
  ];
  return {
    folder, fileCount: list.length, fileIds: ranked, files: ranked.map(i => scan.files[i].p), stalls, slows,
    flagged: { index: flagged, id: person.id, label: label(flagged), inactive: person.inactive, why },
    successor, second, noSuccessorReason: successor ? null : 'No other active person has worked on these files or anything near them. Choose an owner and pair them with the flagged person.',
    filesFirst, checklist,
  };
}

// Folder and file names come from the repository: in Markdown `__init__.py` would turn bold and `<x>` would vanish.
const prose = s => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/[\\`*_[\]<>]/g, '\\$&');
function code(s) {
  const value = String(s).replace(/[\r\n]+/g, ' ');
  const longest = Math.max(0, ...(value.match(/`+/g) || []).map(ticks => ticks.length));
  const fence = '`'.repeat(longest + 1);
  return longest ? `${fence} ${value} ${fence}` : `${fence}${value}${fence}`;
}

/** summary: lines that go above the folders (what is at stake, where to start). */
export function planToMarkdown(plan, { repo = 'repository', asOf = '', summary = [] } = {}) {
  const out = [`# Handover plan: ${prose(repo)}`, '', `Based on git history up to ${asOf}. Heuristic suggestions, not instructions.`, 'Folders with source code come first, then tests, tooling and settings, docs and examples. Outside source code, folders where nothing would stall come last.', ''];
  if (summary.length) out.push(...summary.map(prose), '');
  for (const f of plan.folders) {
    out.push(`## ${f.folder === '(root)' ? '(repository root)' : `${prose(f.folder)}/`}`, '');
    // With names switched on, a label is whatever somebody typed into git.
    out.push(`**Flagged:** ${prose(f.flagged.label)}${f.flagged.inactive ? ' (inactive)' : ''}`, ...f.flagged.why.map(w => `- ${prose(w)}`), '');
    const heading = f.successor?.thin ? 'Closest active person, but they barely know these files' : 'Suggested successor';
    out.push(`**${heading}:** ${f.successor ? `${prose(f.successor.label)} (${prose(f.successor.why.join('; '))})` : prose(f.noSuccessorReason)}`);
    if (f.successor?.thin) out.push('Plan on pairing them closely, or choose someone else.');
    if (f.second) out.push(`**Also possible:** ${prose(f.second.label)}`);
    out.push('', '**Document first:**', ...f.filesFirst.map(x => `- ${code(x.path)} (${prose(x.why)})`), '', '**Checklist:**', ...f.checklist.map(c => `- [ ] ${prose(c)}`), '');
  }
  return out.join('\n');
}
