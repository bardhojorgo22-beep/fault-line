// "Doubts left in their files and commits", on the page and in the downloaded file. The doubts were found by scan/doubts.js, by the
// program: no model. The styles are in doubts.css, imported by the page's script, so that tests can import this in Node.
import { h, num, plural } from './dom.js';
import { SHOWN, KINDS } from '../../scan/doubts.js';

const TITLE = 'Doubts left in their files and commits';
const LABEL = { unknown: 'Not understood', workaround: 'Workaround', unfinished: 'Unfinished', todo: 'TODO' };
const COUNTED = { unknown: n => `${num(n)} not understood`, workaround: n => plural(n, 'workaround'), unfinished: n => `${num(n)} unfinished`, todo: n => plural(n, 'TODO') };

const method = person => `Found by the program, not the model: notes that admit something is not understood, is a workaround or is unfinished, in the comments of files ${person} is counted as the only author of, and in the messages of their own commits. A comment in such a file was not necessarily typed by them: others may have changed the file.`;

/** What was searched, in one sentence. */
function searched(doubts) {
  const { files, soleFiles, commits, partial } = doubts.read;
  return `Searched the comments in ${num(files)} of the ${plural(soleFiles, 'file')} only they wrote (the source files the scan reads${partial ? ', and only part of those here' : ''}) and ${plural(commits, 'commit message')} of theirs.`;
}

function summary(doubts) {
  if (!doubts.found) return `None found. ${searched(doubts)} That does not prove there are none: the search looks for set words.`;
  const counts = KINDS.filter(k => doubts.counts[k]).map(k => COUNTED[k](doubts.counts[k])).join(', ');
  return `${num(doubts.found)} found: ${counts}. ${searched(doubts)}`;
}

export const doubtPlace = d => (d.type === 'commit' ? `commit ${d.sha}` : `${d.path}:${d.line}`);
const where = doubtPlace;

/** Only what is known about who wrote it. */
export function attribution(d) {
  const who = d.type === 'commit' ? `From the message of a commit recorded under their name, ${d.date}. The code may have changed since.`
    : d.others ? `${d.others === 1 ? 'One other person has' : `${num(d.others)} other people have`} changed this file too, so first ask whether they wrote this.`
      : 'The history shows nobody else changing this file.';
  return d.edited ? `${who} A name in it was replaced.` : who;
}

/** The question without the place, where the place is already shown above it. */
export const shortQuestion = d => { const q = d.question.slice(d.question.lastIndexOf(': ') + 2); return q[0].toUpperCase() + q.slice(1); };
export const askThem = run => (run.inactive ? 'If they can still be reached, ask' : 'Ask them');

// A long path wraps after a folder or before the line number.
const breakable = text => text.split(/(?<=\/)|(?=:\d+$)/).flatMap((part, i) => (i ? [h('wbr'), part] : [part]));

/** All the doubts, as a fold of the note. fold: the note's own way of folding. link(run, citation) -> the address on GitHub
    at the recorded commit. null for a run saved without this search. */
export function doubtsFold(run, { fold, link }) {
  const doubts = run.doubts;
  if (!doubts) return null;
  const item = d => h('li', { class: `ag-doubt k-${d.kind}` },
    h('p', { class: 'ag-doubt-head' }, h('span', { class: 'ag-doubt-kind' }, LABEL[d.kind]),
      h('a', { href: link(run, d), target: '_blank', rel: 'noreferrer' }, ...breakable(where(d)))),
    h('blockquote', null, d.quote),
    h('p', { class: 'ag-doubt-who' }, attribution(d)),
    h('p', { class: 'ag-doubt-ask' }, h('strong', null, `${askThem(run)}: `), shortQuestion(d)));
  const list = items => h('ul', { class: 'ag-doubt-list' }, items.map(item));
  const shown = doubts.items.slice(0, SHOWN);
  const rest = doubts.items.slice(SHOWN);
  const unlisted = doubts.found - doubts.items.length;
  return fold(TITLE, doubts.found ? `${num(doubts.found)} found` : 'none found', h('div', { class: 'ag-doubts' },
    h('p', { class: 'muted' }, method(run.person)),
    h('p', null, summary(doubts)),
    shown.length ? list(shown) : null,
    rest.length ? h('details', { class: 'ag-rest' },
      h('summary', null, `${num(rest.length)} more`), list(rest),
      unlisted > 0 ? h('p', { class: 'muted' }, `The other ${num(unlisted)} are not listed: these are the first ${num(doubts.items.length)}, plain admissions first and TODOs last.`) : null) : null), { part: 'doubts' });
}

/** The same for the downloaded file. plain, code and link: the file's own ways of writing text, code and addresses. */
export function doubtsMarkdown(run, { plain, code, link }) {
  const doubts = run.doubts;
  if (!doubts) return [];
  const item = d => [
    `- [ ] **${LABEL[d.kind]}**, [${plain(where(d))}](${link(run, d)}): ${code(d.quote)}`,
    `  - ${askThem(run)}: ${plain(shortQuestion(d))} _(a question written by the program)_`,
    `  - ${plain(attribution(d))}`,
  ];
  const rest = doubts.items.slice(SHOWN);
  return [
    `## ${TITLE}`, '',
    method(run.person), '',
    summary(doubts), '',
    ...doubts.items.slice(0, SHOWN).flatMap(item),
    ...(rest.length ? ['', '### More of them', '', ...rest.flatMap(item)] : []),
    ...(doubts.items.length ? [''] : []),
  ];
}
