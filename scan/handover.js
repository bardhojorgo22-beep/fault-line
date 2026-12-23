// The handover plan: for each folder where one person is the only author of files that matter, who should take over,
// which files to write down first, a short checklist, and why that person was flagged. Every number comes from the
// scan. The suggestions are a HEURISTIC starting point, not an instruction.
import { fileIndex, folderOf, importanceOf } from './repograph.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * personId: plan only for that person's sole files; otherwise for whoever holds most in each folder.
 * label(i): how to name person index i (anonymised label or display name).
 */
export function handoverPlan(scan, { personId = null, maxFolders = 8, label = i => scan.people[i].label } = {}) {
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
    folders.push({ folder, list, flagged, soleFiles, risk: weigh(soleFiles) });
  }
  folders.sort((a, b) => b.risk - a.risk || b.soleFiles.length - a.soleFiles.length || (a.folder < b.folder ? -1 : 1));

  const items = folders.slice(0, maxFolders).map(x => describe(x, { scan, authors, touched, importers, neighbours, label }));
  return {
    heuristic: true, personId, totalFolders: folders.length, soleFiles: folders.reduce((s, f) => s + f.soleFiles.length, 0), folders: items,
    // What the plan assumes happens: every listed file gets a second author, the suggested successor, or (to: null)
    // a new owner the team has to choose.
    assignments: items.flatMap(f => f.fileIds.map(i => ({ file: i, from: f.flagged.index, to: f.successor ? f.successor.index : null }))),
  };
}

function describe({ folder, list, flagged, soleFiles }, { scan, authors, touched, importers, neighbours, label }) {
  const person = scan.people[flagged];
  let mine = 0; let all = 0;
  for (const i of list) {
    for (const a of authors[i]) { all += a.dl; if (a.p === flagged) mine += a.dl; }
    for (const t of touched[i]) all += t.dl;
  }
  const created = soleFiles.filter(i => scan.files[i].c === flagged).length;
  const why = [
    `Only author of ${soleFiles.length} of ${plural(list.length, 'file')} here (degree-of-authorship)`,
    created ? `Created ${created} of them` : null,
    all ? `Made ${Math.round((100 * mine) / all)}% of the counted changes in this folder` : null,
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

  const ranked = [...soleFiles].sort((a, b) => (importers.get(b)?.length || 0) - (importers.get(a)?.length || 0) || scan.files[b].r - scan.files[a].r || scan.files[b].t - scan.files[a].t || a - b);
  const filesFirst = ranked.slice(0, 3).map(i => {
    const f = scan.files[i];
    const n = importers.get(i)?.length || 0;
    return { index: i, path: f.p, why: [n ? `imported by ${plural(n, 'file')}` : null, f.r ? `${plural(f.r, 'change')} in the last year` : `no change for ${plural(f.d, 'day')}`].filter(Boolean).join(', ') };
  });
  const first = filesFirst[0].path.split('/').pop();
  const who = successor ? successor.label : 'the new owner';
  const holder = label(flagged);
  const where = folder === '(root)' ? 'the repository root' : `${folder}/`;
  const checklist = [
    person.inactive
      ? `Ask ${holder} for a one-off walkthrough if they can still be reached; if not, ${who} reads ${first} and writes down what is unclear.`
      : `${holder} walks ${who} through ${first} (record the call or write notes).`,
    `Write a short note in ${where} saying what these files do and what goes wrong with them.`,
    `${who} makes one real change to ${first}${person.inactive ? '' : `, reviewed by ${holder}`}.`,
    `Add ${who} as a reviewer for ${where} (a CODEOWNERS line).`,
  ];
  return {
    folder, fileCount: list.length, fileIds: ranked, files: ranked.map(i => scan.files[i].p),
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

export function planToMarkdown(plan, { repo = 'repository', asOf = '' } = {}) {
  const out = [`# Handover plan: ${prose(repo)}`, '', `Based on git history up to ${asOf}. Heuristic suggestions, not instructions.`, ''];
  for (const f of plan.folders) {
    out.push(`## ${f.folder === '(root)' ? '(repository root)' : `${prose(f.folder)}/`}`, '');
    out.push(`**Flagged:** ${f.flagged.label}${f.flagged.inactive ? ' (inactive)' : ''}`, ...f.flagged.why.map(w => `- ${prose(w)}`), '');
    const heading = f.successor?.thin ? 'Closest active person, but they barely know these files' : 'Suggested successor';
    out.push(`**${heading}:** ${f.successor ? `${f.successor.label} (${prose(f.successor.why.join('; '))})` : prose(f.noSuccessorReason)}`);
    if (f.successor?.thin) out.push('Plan on pairing them closely, or choose someone else.');
    if (f.second) out.push(`**Also possible:** ${f.second.label}`);
    out.push('', '**Document first:**', ...f.filesFirst.map(x => `- ${code(x.path)} (${prose(x.why)})`), '', '**Checklist:**', ...f.checklist.map(c => `- [ ] ${prose(c)}`), '');
  }
  return out.join('\n');
}
