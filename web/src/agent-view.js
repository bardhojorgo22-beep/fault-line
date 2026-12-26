// One run of the handover agent on screen: who is leaving, the note, what the AI could not back up, and every step it
// took. Saved runs and live ones use the same code.
import { h, append, replace, num, plural, reducedMotion, focusOn } from './dom.js';
import { FOLLOW_UPS } from '../../api/_lib/agent/questions.js';
import { week, whyRanked, standardQuestion, ownerPath, METHOD, READ } from './week.js';
import { doubtsFold, doubtsMarkdown, attribution, doubtPlace, shortQuestion, askThem } from './doubts-view.js';
import { traceView, spanTree, readingList } from './trace-view.js';
import { readerReasons, seconds } from './trace-rows.js';
import { struck, score, secondReading, firstDoubt, keySentence, forReader, breakable, refused, isBlank, sentBack, quotedBy } from './story.js';
import { project, inPlainWords } from './projects.js';

export { reading } from './trace-rows.js';

// Brackets would end a Markdown link early.
const enc = path => String(path).split('/').map(encodeURIComponent).join('/').replace(/\(/g, '%28').replace(/\)/g, '%29');
const repoUrl = run => `https://github.com/${run.repo.split('/').map(encodeURIComponent).join('/')}`;
const fileUrl = (run, path) => `${repoUrl(run)}/blob/${run.head}/${enc(path)}`;
const whereOf = c => (c.type === 'file' ? `${c.path}:${c.line}` : c.type === 'commit' ? `commit ${c.sha}` : c.path);
/** One of each place: a claim may quote the same line twice. */
const places = citations => [...new Map((citations || []).map(c => [whereOf(c), c])).values()];
function sourceLink(run, c) {
  const base = repoUrl(run);
  if (c.type === 'file') return `${fileUrl(run, c.path)}#L${c.line}`;
  if (c.type === 'commit') return `${base}/commit/${encodeURIComponent(c.sha)}`;
  return `${base}/commits/${run.head}/${enc(c.path)}`;
}
const outside = (href, ...children) => h('a', { href, target: '_blank', rel: 'noreferrer' }, ...children);

// A doubt found by the program stands in a comment or in a commit message.
const doubtLink = (run, d) => sourceLink(run, { ...d, type: d.type === 'commit' ? 'commit' : 'file' });

// Words for who did the second reading (secondReading in story.js).
const READERS = {
  other: { plan: 'A second model', note: null },
  partly: { plan: 'A second reading, partly by the same model,', note: 'Part of the second reading was done by the AI that had written the claims, in a separate request: the other was not available on the free tier.' },
  same: { plan: 'A second reading by the same model', note: 'The second reading was done by the same AI in a separate request: the other was not available on the free tier.' },
  unknown: { plan: 'A second reading', note: null },
};

/** Room for two columns, as in agent.css. What stands beside the note there is folded under it on a phone. */
export const isWide = () => window.matchMedia('(min-width: 901px)').matches;

/** Scrolls to a part of the page and puts the keyboard there. */
export const goTo = part => {
  if (!part) return;
  focusOn(part);
  part.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
};

/** Prose as the agent writes it, with `code` in backticks: those parts become code elements, as text, never as markup. */
export const proseParts = text => String(text ?? '').split(/`([^`\n]+)`/);
const prose = text => proseParts(text).map((part, i) => (i % 2 ? h('code', { class: 'ag-tick' }, part) : part));
// A quoted comment on screen: Python ones often double their backticks.
const quoted = text => prose(String(text).replace(/``([^`\n]+)``/g, '`$1`'));

/** A part that opens. title: its heading. count: what is in it, said while it is closed. */
const fold = (title, count, body, { part, open = false, level = 'h4' } = {}) => h('details', { class: 'ag-fold', open, dataset: part ? { part } : null },
  h('summary', null, h(level, null, title), count ? h('span', { class: 'ag-count' }, count) : null),
  h('div', { class: 'ag-fold-in' }, body));

/** "2026-12-23" -> "23 December 2026" */
export const longDate = iso => new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/* Who is leaving */

/** What the checks took away, in a few words, for the jump to it. */
export function removedLabel(run) {
  const out = refused(run).length;
  const back = sentBack(run);
  return out ? `What was taken out (${num(out)})` : back ? `What was sent back (${num(back)})` : 'What was checked';
}

/** jumps: [label, go] pairs. note: where this result came from. */
export function runHead(run, jumps, note = null) {
  const { name } = project(run.repo);
  return h('header', { class: 'ag-run-head' },
    h('h2', null, `What if ${run.person.replace(/ (?=\d+$)/, '\u00a0')} left ${name}?`), // the number stays beside its word
    h('p', { class: 'ag-run-facts' },
      `People here get a number, not a name. Going by ${name}’s history, nobody but ${run.person} knows ${num(run.soleFiles)} of its ${num(run.files)} ${run.filesDropped ? 'busiest ' : ''}files well${run.inactive ? ', and they are no longer active' : ''}.${run.holdings && run.holdings.alone < run.holdings.total ? ' That is an estimate: others have changed some of them too.' : ''}`,
      run.filesDropped ? ` The other ${num(run.filesDropped)} files were left out.` : null, note ? ` ${note}` : null),
    h('nav', { class: 'ag-jumps', 'aria-label': 'In this example' }, jumps.map(([label, go]) => h('button', { type: 'button', onClick: go }, label))));
}

/* The trace */

/**
 * The part with the waterfall. run: a finished run, or null while one is happening. spans: the run's, when there are any.
 * -> { el, main, steps, finish(run, spans), open() }
 */
export function traceCard(run, spans = null) {
  const main = traceView({ label: 'The run', live: !run, legend: true });
  const sum = h('span', { class: 'ag-wf-sum' }, run ? '' : 'Each step appears here as it happens.');
  const lines = h('div', { class: 'ag-lines' });
  const foot = h('div', { class: 'ag-card-foot' });
  const heading = h('h3', null, 'Every step it takes');
  const el = h('details', { class: 'ag-steps', id: 'steps', open: !run || isWide() },
    h('summary', null, heading, sum),
    h('div', { class: 'ag-card' }, main.replay, main.el, lines, foot));
  const card = {
    el, main, steps: 0,
    finish(done, list = done?.spans) {
      const shown = main.finish({ ...done, spans: list });
      card.steps = shown.rows;
      // Sentry is named only where there are its spans to show: a copy without it draws the agent's own steps.
      card.traced = !!(done && shown.spans);
      heading.textContent = card.traced ? 'Every step it took, as sent to Sentry' : 'Every step it took';
      if (!done) { sum.textContent = shown.rows ? 'As far as the run got.' : ''; return; }
      const tokens = done.usage ? `, ${num(done.usage.input + done.usage.output)} tokens` : '';
      sum.textContent = shown.spans
        ? `One trace: ${plural(shown.spans, 'span')} in ${seconds(shown.total)}${tokens}. Open a step to see inside it.`
        : `${plural(done.steps.length, 'step')} in ${seconds(done.ms)}${tokens}. Open a step to see inside it.`;
      replace(lines, list?.length ? readingList(list) : null);
      replace(foot,
        list?.length ? spanTree(list) : null,
        h('p', { class: 'mono muted ag-trace' }, `Sentry trace ${done.traceId}, ${done.models.join(', ')}`),
        sentryShot());
    },
    open() { el.open = true; goTo(el.querySelector('summary')); },
  };
  if (run) card.finish(run, spans || run.spans);
  return card;
}

/** A real Sentry screenshot, under the drawing of a trace. It is of another run than the one on screen, and says so. */
const sentryShot = () => {
  const src = '/sentry/overload-fallback.webp';
  return h('figure', { class: 'ag-shot' },
    h('figcaption', null, h('strong', null, 'In Sentry itself, a run looks like this.'), ' Not the run above: this one was started on the live site on 23 December 2026 (agent v40) and took 43 s from the click. Two model calls were overloaded (yellow), the agent waited, moved to another model, and its first filing was sent back (yellow).'),
    h('a', { href: src, target: '_blank', rel: 'noreferrer' },
      h('img', { loading: 'lazy', src, width: 1256, height: 668, alt: 'Sentry’s waterfall of one run, 28 spans in 43 seconds: tool calls and model calls, two of them marked for overload, a wait, the brief filed with a warning, the git check, the second reader, and a second filing.' })));
};

/* What the AI could not back up */

/** What a removed point rested on, then why that was not enough: the reader can judge the check for themselves. */
function rested(run, r) {
  const { quoted, why } = r;
  if (!quoted) return h('p', { class: 'ag-said' }, ...prose(why));
  const quote = h('code', { class: 'ag-quote' }, quoted.quote);
  if (quoted.missing) return h('p', { class: 'ag-said' }, 'It quoted ', quote, ' from ', outside(fileUrl(run, quoted.path), ...breakable(quoted.path)), ', and that text is not in the lines the AI had read.');
  return [
    h('p', { class: 'ag-src' }, 'It quoted ', quote, ' ', outside(quoted.line ? sourceLink(run, { type: 'file', ...quoted }) : fileUrl(run, quoted.path), ...breakable(quoted.line ? `${quoted.path}:${quoted.line}` : quoted.path))),
    h('p', { class: 'ag-said' }, ...prose(why)),
  ];
}

/**
 * Beside the note, or under it on a phone: how much held, then what was removed or sent back, in plain words.
 * openTurn(id): goes to a follow-up question and its answer.
 */
export function checksView(run, { openTurn = null } = {}) {
  const out = removedPoints(run);
  const featured = struck(run); // in the note, or else in the answer to a follow-up question
  const back = sentBack(run);
  const turns = (run.follows || []).map(t => [t, refused(t).length]).filter(([, n]) => n);
  const reading = secondReading(run);
  const read = run.checks.at(-1).support;
  const { kept: [big, rest], read: verdicts, back: sent } = score(run);
  const point = r => h('li', null, h('p', { class: 'ag-claimtext' }, h('s', null, ...prose(r.text))), rested(run, r));
  let title; let body;
  if (out.length) {
    title = `The AI could not back up ${plural(out.length, 'point')}, so ${out.length === 1 ? 'it was' : 'they were'} removed`;
    body = h('ul', { class: 'ag-removed' }, out.map(point));
  } else if (featured?.turn) {
    title = 'Nothing in the note had to be removed';
    body = [h('p', null, 'This point, in the answer to a follow-up question, was:'), h('ul', { class: 'ag-removed' }, point(featured))];
  } else if (back) {
    title = `${plural(back, 'point')} did not hold up at first and ${back === 1 ? 'was' : 'were'} sent back`;
    body = [h('p', null, 'The AI was told why, and wrote again. The reasons it was given:'),
      h('ul', { class: 'ag-sent-back' }, run.checks[0].reasons.filter(r => !isBlank(r)).map(r => h('li', null, ...prose(sentence(forReader(r))))))];
  } else {
    title = 'Nothing had to be removed';
    body = null;
  }
  return h('section', { class: 'ag-checks', id: 'checks' },
    h('h3', { class: 'ag-score' }, h('strong', null, big), ` ${rest}`),
    h('p', { class: 'ag-how-checked' }, ['A program looked up every quote.', verdicts, out.length ? sent : null, read ? 'A claim its quotes do not show is sent back or left out.' : null].filter(Boolean).join(' ')),
    read && READERS[reading].note ? h('p', { class: 'muted' }, READERS[reading].note) : null,
    h('h4', null, title), body,
    openTurn ? turns.map(([turn, n]) => h('button', { type: 'button', class: 'ag-see', onClick: () => openTurn(turn.follow) }, `${plural(n, 'point')} removed from the answer to a follow-up question`)) : null);
}
const sentence = t => t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');
const removedPoints = run => refused(run).map(r => ({ text: r.text, why: r.reasons.map(forReader).map(sentence).join(' '), quoted: quotedBy(r) }));

/* The note */

function evidence(run, c) {
  const where = whereOf(c);
  const what = c.type === 'file' ? h('code', null, c.quote) : c.type === 'commit' ? h('span', null, c.subject) : h('span', null, `${c.contributor} has changed this file`);
  return h('li', { class: `ag-proof ${c.type}` }, h('a', { href: sourceLink(run, c), target: '_blank', rel: 'noreferrer' }, ...breakable(where)), what);
}

/** How much evidence there is, in words: "3 quotes from the code and 1 from its history". */
function evidenceWords(citations) {
  const n = type => places(citations).filter(c => (type === 'other' ? !['file', 'commit'].includes(c.type) : c.type === type)).length;
  const [code, history, files] = [n('file'), n('commit'), n('other')];
  return [
    code ? `${plural(code, 'quote')} from the code` : null,
    history ? `${code ? num(history) : plural(history, 'quote')} from its history` : null,
    files ? `${plural(files, 'file')} they have changed` : null,
  ].filter(Boolean).join(' and ');
}
const evidenceFold = (run, citations) => (citations?.length ? h('details', { class: 'ag-evidence' },
  h('summary', null, 'Evidence: ', evidenceWords(citations)),
  h('ul', { class: 'ag-proofs', 'aria-label': 'Evidence' }, places(citations).map(c => evidence(run, c)))) : null);

const PARTLY = 'the quotes are about this, but it says more than they show.';
const claim = (run, text, citations, why, support, said) => h('li', { class: 'ag-claim' },
  h('p', null, ...prose(text)), why ? h('p', { class: 'muted' }, ...prose(why)) : null,
  support === 'partly' ? h('p', { class: 'ag-partly' }, `Backed only in part. Second reading: ${said || PARTLY}`) : null,
  evidenceFold(run, citations));

const claimList = (run, items, key, reasons) => (items.length
  ? h('ul', { class: 'ag-claims' }, items.map(x => claim(run, x[key], x.citations, x.why, x.support, reasons.get(x[key]))))
  : h('p', { class: 'muted' }, 'Nothing that passed the check.'));

/** A doubt the program found: the words, the place, and what to ask about it. run: a run, or what is known of one so far. */
function doubtLead(run, d) {
  const [before, key, after] = keySentence(d.quote);
  const words = inPlainWords(d.quote);
  return [
    words ? h('p', { class: 'ag-plain' }, h('strong', null, 'In plain words: '), words) : null,
    h('blockquote', null, ...quoted(before), h('mark', null, ...quoted(key)), ...quoted(after)),
    h('p', { class: 'ag-src' }, 'Found in ', outside(doubtLink(run, d), ...breakable(doubtPlace(d))), '. ', attribution(d)),
    h('p', { class: 'ag-then' }, h('strong', null, `${askThem(run)}: `), shortQuestion(d)),
  ];
}

/** While the agent is still at work: what needed no model. The first doubt or, with none, the file that ranks highest.
    early: { repo, head, person, inactive, doubt, file } */
export function earlyView(early) {
  const { doubt, file } = early;
  return h('section', { class: 'ag-early' },
    h('h3', null, 'Found already: one thing to ask'),
    doubt ? h('div', { class: 'ag-doubt-first' }, doubtLead(early, doubt)) : [
      h('p', null, 'Of the files only they wrote, ', outside(fileUrl(early, file.path), h('code', null, ...breakable(file.path))), ` ranks as the riskiest to lose: ${whyRanked(file).join('; ')}.`),
      h('p', { class: 'ag-then' }, h('strong', null, `${askThem(early)}: `), ...prose(standardQuestion(file.path)))]);
}

/** What to ask the person: first the program's question about a doubt it found, then the AI's. */
function askSection(run) {
  const d = firstDoubt(run);
  const asked = run.brief.questions;
  return h('section', { dataset: { part: 'ask' } },
    h('h4', null, run.inactive ? 'Ask them, if they can still be reached' : 'Ask them before they leave'),
    d ? h('p', { class: 'muted' }, `The first comes from a doubt a program found in ${d.type === 'commit' ? 'the project’s history' : 'the code'}.${asked.length ? ` The AI wrote the other ${asked.length === 1 ? 'one' : num(asked.length)}.` : ''}`) : null,
    d || asked.length ? h('ul', { class: 'ag-claims' }, d ? h('li', { class: 'ag-claim ag-doubt-first' }, doubtLead(run, d)) : null, asked.map(q => claim(run, q.question, q.citations, q.why))) : h('p', { class: 'muted' }, 'No question passed the check.'));
}

/** What the program itself counted about the suggested successor, in words. */
function overlapText(run, s) {
  const o = s?.overlap;
  if (!o) return '';
  return `Counted by the program: ${s.contributor} has changed ${o.files} of the ${o.of} ${o.of === 1 ? 'file' : 'files'} only ${run.person} wrote.${o.files * 4 < o.of ? ' Most of this code would be new to them.' : ''}`;
}

// The agent's suggestion had evidence that did not hold: the program names the person instead, and `reason` is its own
// sentence with its own count. The overlap would say the same again.
const BY_PROGRAM = 'The program named them, from its own count of who has changed these files: the AI gave no suggestion whose evidence held up.';
/** What stands under a suggested successor: whose suggestion it is, or what the program counted about them. */
const countedBy = (run, s) => (s.by === 'program' ? BY_PROGRAM : overlapText(run, s));

function successor(run) {
  const s = run.brief.successor;
  if (!s) return h('p', { class: 'muted' }, 'The AI’s suggestion did not pass the check, so there is none.');
  if (!s.contributor) return h('p', null, h('strong', null, 'Nobody yet. '), ...prose(s.reason));
  return h('ul', { class: 'ag-claims' }, h('li', { class: 'ag-claim' },
    h('p', null, h('strong', null, `${s.contributor}. `), ...prose(s.reason)), h('p', { class: 'muted ag-overlap' }, countedBy(run, s)), evidenceFold(run, s.citations)));
}

// Inline code that keeps the file's own backticks: the fence is one longer than the longest run inside.
const inlineCode = text => {
  const fence = '`'.repeat(Math.max(0, ...(String(text).match(/`+/g) || []).map(run => run.length)) + 1);
  return fence.length > 1 ? `${fence} ${text} ${fence}` : `\`${text}\``;
};

/** Text from a repository or the model, for the downloaded file: it cannot make a link, an image, HTML or a heading. Code in
    backticks stays code. */
const plain = text => proseParts(String(text ?? '').replace(/\s*[\r\n]+\s*/g, ' ')).map((part, i) => (i % 2 ? `\`${part}\`` : part.replace(/[\\`[\]<>]/g, '\\$&'))).join(''); // "\" and "`" too, or they undo the rest

/** Code of several lines, under the point of a list it belongs to: fenced, with its line breaks. */
const mdQuote = quote => {
  if (!quote.includes('\n')) return ` ${inlineCode(quote)}`;
  const fence = '`'.repeat(Math.max(3, ...(quote.match(/`+/g) || []).map(t => t.length + 1)));
  return ['', fence, ...quote.split('\n'), fence].join('\n    ');
};

const mdPath = path => inlineCode(String(path).replace(/[\r\n]+/g, ' '));

/** The ranking, the first week and reviewer lines, for the downloaded file. Empty for a run without a ranking. */
function takeoverMarkdown(run) {
  const plan = week(run);
  if (!plan) return [];
  const { person } = run;
  const held = run.holdings;
  const where = citations => places(citations).map(c => `[${plain(whereOf(c))}](${sourceLink(run, c)})`).join(', ');
  const said = c => `  - ${plain(c.claim)}${c.support === 'partly' ? ' _(the quotes show only part of this)_' : ''} (${where(c.citations)})`;
  const asked = q => `  - [ ] ${plain(q.question)} ${q.standard ? '_(a standard question from the program)_' : `(${where(q.citations)})`}`;
  const days = plan.days.flatMap((d, i) => [
    `### ${d.day}: read and ask`, '',
    ...d.files.map(f => `- [ ] Read ${mdPath(f.path)}${f.inBrief ? '' : ' (the note says nothing about this one)'}`),
    ...(d.claims.length ? ['- What the note says about them:', ...d.claims.map(said)] : []),
    ...(i === 0 && plan.rest.length ? ['- Also in the note, about other files or commits:', ...plan.rest.map(said)] : []),
    `- ${askWho(run)}, at the end of the day:`, ...d.asks.map(asked), '',
  ]);
  const { claim, path } = plan.change;
  const lines = held.files.filter(f => f.rank <= READ).map(f => ownerPath(f.path)).filter(Boolean);
  const fence = '`'.repeat(Math.max(3, ...lines.flatMap(l => (l.match(/`+/g) || []).map(t => t.length + 1))));
  return [
    `## What ${person} holds alone, riskiest first`, '',
    `A heuristic computed by the program from git history and imports. ${heldText(run)}`, '',
    ...held.files.filter(f => f.rank <= TOP).map(f => `${f.rank}. ${mdPath(f.path)}: ${whyRanked(f).join('; ')}.`), '',
    METHOD, '',
    '## A first week (put together by the program from that ranking and this note)', '',
    ...days,
    `### ${plan.change.day}: one small real change`, '',
    ...(claim ? [`- [ ] In ${mdPath(path)}, write a test that fails if this stops being true, or a comment beside the line if it cannot be tested. Look first for a test that already does.`, said(claim)]
      : [`- [ ] Make one small change in ${mdPath(path)} that you would make anyway, such as a missing test or a clearer comment.`]),
    `- [ ] ${reviewText(run)}`, '',
    `### ${plan.wrap.day}: close the gaps`, '',
    ...closing(run).map(line => `- [ ] ${line}`), '',
    ...(lines.length ? [
      '## CODEOWNERS', '',
      'Lines to start from, so that changes to these files ask for a review. Put a real handle where it says `@OWNER_HANDLE`, then remove the `#`.', '',
      fence, ...lines.map(l => `# ${l} @OWNER_HANDLE`), fence, '',
    ] : []),
  ];
}

export function markdown(run) {
  const cite = c => `  - [${plain(whereOf(c))}](${sourceLink(run, c)})${c.quote ? `:${mdQuote(c.quote)}` : c.subject ? `: ${plain(c.subject)}` : c.contributor ? `: ${c.contributor} has changed it` : ''}`;
  const part = (title, items, key) => [`## ${title}`, ...items.flatMap(x => [`- ${plain(x[key])}${x.support === 'partly' ? ' _(the quotes show only part of this)_' : ''}`, ...places(x.citations).map(cite)]), ''];
  const s = run.brief.successor;
  return [
    `# Handover note: ${run.person} of ${run.repo}`, '',
    `Commit ${run.head.slice(0, 7)}. ${run.person} is the only author of ${run.soleFiles} of ${run.files} files.`, '',
    plain(run.brief.summary), '',
    ...part('At risk', run.brief.at_risk, 'claim'), ...part('What the code does', run.brief.how_it_works, 'claim'), ...part('Ask before they leave', run.brief.questions, 'question'),
    ...doubtsMarkdown(run, { plain, code: inlineCode, link: doubtLink }),
    ...(run.answers || []).flatMap(a => part(a.question, [...a.brief.how_it_works, ...a.brief.at_risk], 'claim')),
    '## Who takes over', s?.contributor ? `- ${s.contributor}: ${plain(s.reason)}${countedBy(run, s) ? ` ${countedBy(run, s)}` : ''}` : `- Nobody yet. ${plain(s?.reason)}`, ...places(s?.citations).map(cite), '',
    ...takeoverMarkdown(run),
    `Each citation was checked against the repository by a program, which shows that the evidence is real.${run.checks.at(-1).support ? ` ${READERS[secondReading(run)].plan} then removed claims their quotes do not show; it can be wrong.` : ''} Written by an agent (${run.models.join(', ')}); Sentry trace ${run.traceId}.`, '',
  ].join('\n');
}

// Words the page and the downloaded file share.
const TOP = 12; // of the ranking, how much is listed
const askWho = run => (run.inactive ? `If ${run.person} can still be reached, ask them` : `Ask ${run.person}`);
const reviewText = run => (run.inactive ? 'Ask whoever reviews code here to check it.' : `Have ${run.person} review it.`);
function heldText(run) {
  const { total, alone, importsRead } = run.holdings;
  const others = !alone ? 'Someone else has changed each of them at least once.' : `Nobody else has ever changed ${alone === total ? (total === 1 ? 'it' : 'any of them') : `${num(alone)} of them`}.`;
  return `${run.person} is the only author of ${plural(total, 'file')}. ${others}${importsRead ? '' : ' Imports were only partly read here, so those counts may be low.'}`;
}
function closing(run) {
  const left = run.holdings.total - Math.min(READ, run.holdings.total);
  return [
    `${askWho(run)} about whatever is still open.`,
    'For each file you read, agree who is second and add them as a reviewer. The download has CODEOWNERS lines to start from.',
    'Write what you learned next to the code.',
    ...(left ? [`${plural(left, 'more file is', 'more files are')} held by ${run.person} alone: take the next ones from the ranking.`] : []),
  ];
}

const links = (run, citations) => h('span', { class: 'ag-cites' }, places(citations).map(c => h('a', { href: sourceLink(run, c), target: '_blank', rel: 'noreferrer' }, ...breakable(whereOf(c)))));
const pathLink = (run, path) => h('a', { class: 'ag-path', href: fileUrl(run, path), target: '_blank', rel: 'noreferrer' }, ...breakable(path));
const folderName = folder => (folder === '(root)' ? 'the top folder' : `${folder}/`);

/** For the person who takes the code over: what is riskiest, then what to do in the first week. */
function takeover(run) {
  const plan = week(run);
  if (!plan) return null;
  const held = run.holdings;
  const listed = held.files.filter(f => f.rank <= TOP);
  const row = f => h('li', { value: f.rank }, pathLink(run, f.path), h('span', { class: 'ag-why' }, whyRanked(f).join(', ')));
  const ranked = list => h('ol', { class: 'ag-rank' }, list.map(row));
  const label = text => h('p', { class: 'ag-label' }, text);
  const said = c => h('li', null, ...prose(c.claim), c.support === 'partly' ? h('span', { class: 'muted' }, ' (the quotes show only part of this)') : null, links(run, c.citations));
  const asked = q => h('li', null, ...prose(q.question), q.standard ? h('span', { class: 'muted' }, ' (a standard question from the program)') : links(run, q.citations));
  const day = (name, title, open, ...body) => h('details', { class: 'ag-day', open }, h('summary', null, h('span', null, h('strong', null, name), `: ${title}`)), ...body);
  const { claim, path } = plan.change;

  return fold('A first week for whoever takes over', 'what to read, ask and change', [
    h('p', { class: 'muted' }, 'Put together by the program from git history, imports and this note. No model wrote the order or the plan.'),
    plan.days.map((d, i) => day(d.day, `read ${plural(d.files.length, 'file')}, ask ${plural(d.asks.length, 'question')}`, i === 0,
      label('Read'),
      h('ul', null, d.files.map(f => h('li', null, pathLink(run, f.path), f.inBrief ? null : h('span', { class: 'muted' }, ' The note says nothing about this one.')))),
      d.claims.length ? [label('What the note says about them'), h('ul', null, d.claims.map(said))] : null,
      i === 0 && plan.rest.length ? [label('Also in the note, about other files or commits'), h('ul', null, plan.rest.map(said))] : null,
      label(`${askWho(run)}, at the end of the day`),
      h('ul', null, d.asks.map(asked)))),
    day(plan.change.day, 'make one small real change', false,
      claim
        ? [h('p', null, 'In ', pathLink(run, path), ', write a test that fails if this stops being true, or a comment beside the line if it cannot be tested. Look first for a test that already does.'), h('ul', null, said(claim))]
        : h('p', null, 'Make one small change in ', pathLink(run, path), ' that you would make anyway, such as a missing test or a clearer comment.'),
      h('p', null, reviewText(run))),
    day(plan.wrap.day, 'close the gaps', false, h('ul', null, closing(run).map(line => h('li', null, line)))),
    h('h5', null, `Why these files: what only ${run.person} holds, riskiest first`),
    h('p', null, heldText(run), held.folderCount > 1 ? ` Most are in ${held.folders.slice(0, 3).map(f => `${folderName(f.folder)} (${num(f.files)})`).join(', ')}.` : ''),
    ranked(listed.slice(0, READ)),
    listed.length > READ ? h('details', { class: 'ag-rest' }, h('summary', null, `Ranks ${listed[READ].rank} to ${listed.at(-1).rank}`), ranked(listed.slice(READ))) : null,
    h('details', { class: 'ag-rest' }, h('summary', null, 'How this is ranked (a heuristic)'), h('p', { class: 'muted' }, METHOD)),
  ], { part: 'week' });
}

/** Folded parts of the note are opened for paper, and folded again afterwards. A question not yet asked stays closed. */
let printing = false;
function unfoldForPrint() {
  if (printing) return;
  printing = true;
  let opened = [];
  window.addEventListener('beforeprint', () => {
    opened = [...document.querySelectorAll('.ag-note details:not([open])')].filter(d => !d.closest('.ag-follow'));
    for (const d of opened) d.open = true;
  });
  window.addEventListener('afterprint', () => { for (const d of opened) d.open = false; opened = []; });
}

function download(run) {
  const url = URL.createObjectURL(new Blob([markdown(run)], { type: 'text/markdown' }));
  const name = `handover-${run.repo.replace('/', '-')}-${run.person.replace(/\s+/g, '-').toLowerCase()}.md`;
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}

/* One more question */

/** What a follow-up question came to: the answer, then the steps behind it. trace: a trace view already filled, if there is one. */
function answerView(answer, note, trace = null) {
  const claims = [...answer.brief.how_it_works, ...answer.brief.at_risk];
  const out = refused(answer).length;
  if (!trace) { trace = traceView({ label: 'The steps behind this answer' }); trace.finish(answer); }
  return [
    claimList(answer, claims, 'claim', readerReasons(answer.spans, answer.brief)),
    out ? h('p', { class: 'muted' }, `${plural(out, 'point')} removed: the AI could not back ${out === 1 ? 'it' : 'them'} up.`) : null,
    h('details', { class: 'ag-rest ag-turn-steps' }, h('summary', null, `The ${plural(answer.steps.length, 'step')} behind this answer, ${seconds(answer.ms)}`),
      note ? h('p', { class: 'muted' }, note) : null, trace.replay, trace.el,
      h('p', { class: 'mono muted ag-trace' }, `Sentry trace ${answer.traceId}, the same conversation as the note`)),
  ];
}

/**
 * The fixed follow-up questions. Opening one shows its answer in place, with its steps under it.
 * follow: { ids, saved: Map id -> the recorded answer, ask(id, trace) -> Promise<{ run, note }> }. A question with a
 * recorded answer only opens; one without is a button that sets the agent to work, and says so.
 * -> { el, open(id) }
 */
function followUps(run, { ids, saved = new Map(), ask = null }) {
  const boxes = new Map();
  const slots = [];
  run.answers = []; // what has been read here goes into the download too
  const box = (id, body) => { const el = h('details', { class: 'ag-turn' }, h('summary', null, FOLLOW_UPS[id]), body); boxes.set(id, el); return el; };

  function recorded(id, answer) {
    const body = h('div', { class: 'ag-turn-in' });
    const el = box(id, body);
    el.addEventListener('toggle', () => {
      if (!el.open || body.childNodes.length) return;
      run.answers.push(answer);
      append(body, answerView(answer, 'Recorded with the live agent, as the note was.'));
    });
    return el;
  }

  function live(id) {
    const slot = h('div', null);
    const error = h('p', { class: 'form-error', role: 'alert' });
    const button = h('button', { type: 'button', class: 'quiet', onClick: async () => {
      error.textContent = '';
      for (const b of slots) b.disabled = true;
      const trace = traceView({ label: 'The steps behind this answer', live: true });
      const body = h('div', { class: 'ag-turn-in' }, h('p', { class: 'muted' }, 'The AI is answering. Its steps:'), trace.el);
      const el = box(id, body);
      el.open = true;
      replace(slot, el);
      const summary = el.querySelector('summary');
      focusOn(summary); // the button that was pressed is gone
      try {
        const { run: answer, note } = await ask(id, trace);
        run.answers.push(answer);
        // The trace moves under the answer: whoever has the keyboard in it goes to the question, the rest stay where they are.
        const inTrace = trace.el.contains(document.activeElement);
        trace.finish(answer);
        replace(body, answerView(answer, note, trace));
        if (inTrace) focusOn(summary);
        if (document.activeElement === summary) el.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      } catch (e) {
        trace.finish({});
        replace(slot, button, error);
        error.textContent = e.message;
        for (const b of slots) b.disabled = false; // before the focus moves: a disabled button cannot take it
        if ([summary, document.body].includes(document.activeElement)) button.focus({ preventScroll: true });
      } finally { for (const b of slots) b.disabled = false; }
    } }, FOLLOW_UPS[id]);
    slots.push(button);
    append(slot, [button, error]);
    return slot;
  }

  const items = ids.filter(id => Object.hasOwn(FOLLOW_UPS, id)).map(id => (saved.has(id) ? recorded(id, saved.get(id)) : live(id)));
  const el = h('section', { class: 'ag-follow', dataset: { part: 'follow' } }, h('h4', null, slots.length ? 'Ask the AI one more thing' : `${items.length === 1 ? 'One more answer' : 'More answers'} from the AI`),
    slots.length ? h('p', { class: 'muted' }, 'Each question sets it to work again, for about as long as before. The answer is checked in the same way.') : null, items);
  return { el, open(id) { const turn = boxes.get(id); if (!turn) return; turn.open = true; goTo(turn.querySelector('summary')); } };
}

/** The finished note. follow: what followUps takes, or null. -> { el, title, openTurn(id) or null } */
export function noteView(run, { follow = null, spans = run.spans } = {}) {
  const reasons = readerReasons(spans, run.brief);
  const { at_risk: risks, how_it_works: works, summary } = run.brief;
  unfoldForPrint();
  const more = follow && follow.ids.length ? followUps(run, follow) : null;
  const title = h('h3', null, 'The handover note');
  const about = h('p', { class: 'muted', role: 'status' }, 'The .md file is plain text, for keeping beside the code.');
  const el = h('article', { class: 'ag-note', id: 'note' },
    title,
    h('p', { class: 'ag-for' }, `For whoever takes over from ${run.person}. Written by an AI from `, outside(`${repoUrl(run)}/tree/${run.head}`, 'the project’s code and history'), '.'),
    h('p', { class: 'ag-printed' }, `${run.repo}, ${longDate(run.startedAt)}`), // on paper there is no page around the note to say so
    askSection(run),
    h('section', { dataset: { part: 'risk' } }, h('h4', null, 'What is at risk'), claimList(run, risks, 'claim', reasons)),
    h('div', { class: 'ag-folds' },
      takeover(run),
      fold('What the code does', plural(works.length, 'point'), [summary ? h('p', { class: 'ag-summary' }, ...prose(summary), h('span', { class: 'muted' }, ' (The AI’s own summary, not checked.)')) : null, claimList(run, works, 'claim', reasons)], { part: 'how' }),
      doubtsFold(run, { fold, link: doubtLink }),
      fold('Who could take over', run.brief.successor?.contributor || 'nobody yet', successor(run), { part: 'who' })),
    h('p', { class: 'ag-trust muted' }, 'A program looked up every quote in this note, so the quotes are real. The AI can still have understood them wrongly: open the evidence before you rely on a point.'),
    h('div', { class: 'ag-export' },
      h('button', { type: 'button', class: 'primary', onClick: () => window.print() }, 'Print or save as PDF'),
      h('button', { type: 'button', class: 'quiet', onClick: () => replace(about, `Your browser is saving ${download(run)}.`) }, 'Download as text (.md)'),
      about),
    more?.el);
  return { el, title, openTurn: more && more.open };
}

/** Put a run on the stage: who is leaving, the note, what was removed, and the steps. */
export function layout(stage, head, ...parts) {
  replace(stage, head, h('div', { class: 'ag-run' }, parts));
}
