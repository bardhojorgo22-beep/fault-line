// One run of the handover agent on screen: who is leaving, the trace of what the agent did, what came of it, and then
// the brief with the evidence printed under each claim. Saved runs and live ones use the same code.
import { h, replace, num, plural, reducedMotion, focusOn } from './dom.js';
import { FOLLOW_UPS } from '../../api/_lib/agent/questions.js';
import { week, whyRanked, ownerPath, METHOD, READ } from './week.js';
import { doubtsSection, doubtsMarkdown, attribution, doubtPlace, shortQuestion, askThem } from './doubts-view.js';
import { traceView, spanTree, readingList } from './trace-view.js';
import { readerReasons, seconds } from './trace-rows.js';
import { struck, score, secondReading, firstDoubt, keySentence, forReader, breakable, refused, isBlank, lostAt } from './story.js';

export { reading } from './trace-rows.js';

// Brackets would end a Markdown link early.
const enc = path => String(path).split('/').map(encodeURIComponent).join('/').replace(/\(/g, '%28').replace(/\)/g, '%29');
const repoUrl = run => `https://github.com/${run.repo.split('/').map(encodeURIComponent).join('/')}`;
const fileUrl = (run, path) => `${repoUrl(run)}/blob/${run.head}/${enc(path)}`;
const whereOf = c => (c.type === 'file' ? `${c.path}:${c.line}` : c.type === 'commit' ? `commit ${c.sha}` : c.path);
/** One of each place: a claim may quote the same line twice. */
const places = citations => [...new Map((citations || []).map(c => [whereOf(c), c])).values()];
export function sourceLink(run, c) {
  const base = repoUrl(run);
  if (c.type === 'file') return `${fileUrl(run, c.path)}#L${c.line}`;
  if (c.type === 'commit') return `${base}/commit/${encodeURIComponent(c.sha)}`;
  return `${base}/commits/${run.head}/${enc(c.path)}`;
}
const outside = (href, ...children) => h('a', { href, target: '_blank', rel: 'noreferrer' }, ...children);

// A doubt found by the program stands in a comment or in a commit message.
const doubtLink = (run, d) => sourceLink(run, { ...d, type: d.type === 'commit' ? 'commit' : 'file' });

// Who did the second reading. A writer that runs out of quota mid-run can end up reading its own claims, so counting the
// models used is not enough. Runs recorded before this was noted can only say that there was a second reading.
const READERS = {
  other: { plan: 'A second model', note: null },
  partly: { plan: 'A second reading, partly by the same model,', note: 'Part of the second reading was done by the model that had written the claims, in a separate request: the other was not available on the free tier.' },
  same: { plan: 'A second reading by the same model', note: 'The second reading was done by the same model in a separate request: the other was not available on the free tier.' },
  unknown: { plan: 'A second reading', note: null },
};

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

/* Who is leaving */

export function runHead(run, ctx) {
  return h('header', { class: 'ag-run-head' },
    h('h2', null, `If ${run.person} leaves ${run.repo}`),
    // On a narrow screen the column beside the trace comes after it: what the checks made of the run is said here first.
    h('div', { class: 'ag-gist ag-narrow' }, verdict(run, ctx)),
    h('p', { class: 'ag-run-facts' }, `By the git history, they alone count as author of ${plural(run.soleFiles, 'file')} out of ${num(run.files)}${run.filesDropped ? ` analysed (the most active; ${num(run.filesDropped)} others were left out)` : ''}.`,
      // Left off the narrowest screens, so that the trace starts higher up.
      h('span', { class: 'ag-aside' }, ` Last commit ${run.lastCommit}${run.inactive ? ', over a year before the newest one' : ''}. People are numbered, not named.`)));
}

/* The trace */

/**
 * The card with the waterfall. run: a finished run, or null while one is happening. spans: the run's, when there are any.
 * -> { el, main, finish(run, spans), addTurn(turn), turn(question), openTurn(id) }
 */
export function traceCard(run, spans = null) {
  const main = traceView({ label: 'The run', live: !run, legend: true });
  const sum = h('p', { class: 'ag-wf-sum' }, run ? '' : 'Each step appears here as it happens.');
  const lines = h('div', { class: 'ag-lines' });
  const turns = h('div', { class: 'ag-turns' });
  const foot = h('div', { class: 'ag-card-foot' });
  const heading = h('h3', { id: 'trace-h' }, 'What the agent does, step by step');
  const el = h('section', { class: 'ag-card', 'aria-labelledby': 'trace-h' },
    h('div', { class: 'ag-card-head' }, heading, main.replay, sum),
    main.el, lines, turns, foot);
  const opened = new Map();

  function finish(done, list = done?.spans) {
    const shown = main.finish({ ...done, spans: list });
    // Sentry is named only where there are its spans to show: a copy without it draws the agent's own steps.
    heading.textContent = done && shown.spans ? 'Every step it took, as sent to Sentry' : 'What the agent did, step by step';
    if (!done) { sum.textContent = shown.rows ? 'As far as the run got.' : ''; return; }
    const tokens = done.usage ? ` · ${num(done.usage.input + done.usage.output)} tokens` : '';
    sum.textContent = shown.spans
      ? `One Sentry trace: ${plural(shown.spans, 'span')} in ${seconds(shown.total)}${tokens}. Open a step to see inside it.`
      : `${plural(done.steps.length, 'step')} in ${seconds(done.ms)}${tokens}. Open a step to see inside it.`;
    replace(lines, list?.length ? readingList(list) : null);
    replace(foot,
      list?.length ? spanTree(list) : null,
      h('p', { class: 'mono muted ag-trace' }, `Sentry trace ${done.traceId}, ${done.models.join(', ')}`));
  }

  /** One more turn of the same conversation: a follow-up question, with its own small trace. */
  function turnView(id, question, head, view) {
    const summary = h('summary', null, h('strong', null, 'Follow-up turn'), `: “${question}”`, head);
    const box = h('details', { class: 'ag-turn' }, summary, view.replay, view.el);
    turns.append(box);
    opened.set(id, box);
    return box;
  }
  // The same count as under the turn's answer: everything either check threw out.
  const outcome = turn => {
    const out = refused(turn).length;
    return h('span', { class: 'ag-turn-note' }, ` · ${seconds(turn.ms)}${out ? ` · ${plural(out, 'claim')} thrown out` : ''}`);
  };
  function addTurn(turn) {
    const view = traceView({ label: 'The follow-up turn' });
    view.finish(turn);
    return turnView(turn.follow, turn.question, outcome(turn), view);
  }

  if (run) { finish(run, spans || run.spans); for (const turn of run.follows || []) addTurn(turn); }
  return {
    el, main, finish, addTurn,
    /** A turn that is about to happen. -> a trace view to fill, with .done(turn) */
    liveTurn(id, question) {
      const view = traceView({ label: 'The follow-up turn', live: true });
      const note = h('span', { class: 'ag-turn-note' }, ' · running');
      opened.get(id)?.remove();
      const box = turnView(id, question, note, view);
      box.open = true;
      return { ...view, done(turn) { view.finish(turn || {}); note.replaceWith(turn ? outcome(turn) : h('span', { class: 'ag-turn-note' }, ' · did not finish')); } };
    },
    openTurn(id) {
      const box = opened.get(id);
      if (!box) return;
      box.open = true;
      goTo(box.querySelector('summary'));
    },
  };
}

/* How Sentry shows it */

/** A real Sentry screenshot, under the drawing of a trace. It is of another run than the one on screen, and says so. */
export const sentryShot = () => {
  const src = '/sentry/overload-fallback.webp';
  return h('figure', { class: 'ag-shot' },
    h('figcaption', null, h('strong', null, 'In Sentry itself, a run looks like this.'), ' Not the run above: this one was started on the live site on 23 December 2026 (agent v40) and took 43 s from the click. Two model calls were overloaded (yellow), the agent waited, moved to another model, and its first filing was sent back (yellow).'),
    h('a', { href: src, target: '_blank', rel: 'noreferrer' },
      h('img', { loading: 'lazy', src, width: 1256, height: 668, alt: 'Sentry’s waterfall of one run, 28 spans in 43 seconds: tool calls and model calls, two of them marked for overload, a wait, the brief filed with a warning, the git check, the second reader, and a second filing.' })));
};

/* What came of it */

// What to ask is the program's question about a doubt it found, never one of the model's: those are not judged, and one
// can have the sense of its own quote backwards.
function doubtPick(run, show) {
  const d = firstDoubt(run);
  if (!d) {
    if (!run.doubts) return null;
    const asked = run.brief.questions?.length;
    return h('section', { class: 'ag-pick ag-pick-doubt' },
      h('h3', null, 'No doubt found in their files'),
      h('p', { class: 'ag-src' }, 'The program found no admitted doubt in their comments or commit messages. That does not prove there is none: it looks for set words.'),
      asked ? h('button', { type: 'button', class: 'ag-see', onClick: () => show('ask') }, `${plural(asked, 'question')} from the agent, in the brief`) : null);
  }
  const [before, key, after] = keySentence(d.quote);
  return h('section', { class: 'ag-pick ag-pick-doubt' },
    h('h3', null, 'A doubt left in the code'),
    h('blockquote', null, ...quoted(before), h('mark', null, ...quoted(key)), ...quoted(after)),
    h('p', { class: 'ag-src' }, outside(doubtLink(run, d), ...breakable(doubtPlace(d))), ' ', attribution(d)),
    h('p', { class: 'ag-then' }, h('strong', null, `${askThem(run)}: `), shortQuestion(d)),
    run.doubts.found > 1 ? h('button', { type: 'button', class: 'ag-see', onClick: () => show('doubts') }, `All ${num(run.doubts.found)} doubts found`) : null);
}

function struckPick(run, show, showTurn, reasons) {
  const out = struck(run);
  if (!out) {
    const [claim, why] = reasons.size ? [...reasons][0] : [];
    const partly = score(run).detail;
    return h('section', { class: 'ag-pick ag-pick-struck calm' },
      h('h3', null, claim ? 'Shown only in part' : [run, ...(run.follows || [])].some(t => refused(t).length) ? 'Checked twice' : 'Nothing was struck out'),
      claim ? [h('p', { class: 'ag-claimtext' }, ...prose(claim)), h('p', { class: 'ag-said' }, h('strong', null, 'Second reader: '), why)]
        : h('p', { class: 'ag-src' }, partly || 'Every citation held up.'));
  }
  return h('section', { class: 'ag-pick ag-pick-struck' },
    h('h3', null, out.by === 'reader' ? 'Struck out by the second reader' : 'Thrown out by the git check'),
    h('p', { class: 'ag-claimtext' }, h('s', null, ...prose(out.text))),
    rested(run, out),
    out.turn ? h('p', { class: 'ag-src' }, 'In a follow-up turn of the same conversation.') : null,
    out.turn ? h('button', { type: 'button', class: 'ag-see', onClick: () => showTurn(out.turn.follow) }, 'See that turn’s trace')
      : refused(run).length > 1 ? h('button', { type: 'button', class: 'ag-see', onClick: () => show('out') }, `All ${refused(run).length} thrown out`) : null);
}

/** What the thrown-out claim rested on, then why that was not enough: the reader can judge the check for themselves. */
function rested(run, out) {
  const q = out.quoted;
  if (!q) return h('p', { class: 'ag-said' }, out.why);
  const quote = h('code', { class: 'ag-quote' }, q.quote);
  if (q.missing) return h('p', { class: 'ag-said' }, 'It quoted ', quote, ' from ', outside(fileUrl(run, q.path), ...breakable(q.path)), ', and that text is not in the lines the agent had read.');
  return [
    h('p', { class: 'ag-src' }, 'It quoted ', quote, ' ', outside(q.line ? sourceLink(run, { type: 'file', ...q }) : fileUrl(run, q.path), ...breakable(q.line ? `${q.path}:${q.line}` : q.path))),
    h('p', { class: 'ag-said' }, out.why),
  ];
}

/** The reason to believe the rest: how much passed, and one claim that did not. The page says it beside the trace on a
    wide screen and above it on a narrow one. */
function verdict(run, { show, showTurn, spans = run.spans }, detail = false) {
  const { kept: [big, rest], detail: more } = score(run);
  return [
    h('p', { class: 'ag-score' }, h('strong', null, big), ' ', rest),
    detail && more ? h('p', { class: 'ag-score-more' }, more) : null,
    struckPick(run, show, showTurn, readerReasons(spans, run.brief)),
  ];
}

// A column held on screen while the trace beside it is read. Only while it fits: what hangs below the window could not be
// scrolled to.
let unwatch = null;
function holdWhileItFits(column) {
  unwatch?.();
  const fit = () => column.classList.toggle('ag-stick', column.offsetHeight + 24 <= window.innerHeight);
  const size = new ResizeObserver(fit);
  size.observe(column);
  window.addEventListener('resize', fit);
  unwatch = () => { size.disconnect(); window.removeEventListener('resize', fit); };
}

/** The column beside the trace. show(part) goes to a part of the brief; showTurn(id) to a follow-up's trace. */
export function storyColumn(run, ctx) {
  const column = h('aside', { class: 'ag-story', 'aria-label': 'What came of the run' },
    h('div', { class: 'ag-wide' }, verdict(run, ctx, true)),
    doubtPick(run, ctx.show),
    h('button', { type: 'button', class: 'quiet ag-read', onClick: () => ctx.show('top') }, 'Read the whole brief'));
  holdWhileItFits(column);
  return column;
}

function evidence(run, c) {
  const where = whereOf(c);
  const what = c.type === 'file' ? h('code', null, c.quote) : c.type === 'commit' ? h('span', null, c.subject) : h('span', null, `${c.contributor} has changed this file`);
  return h('li', { class: `ag-proof ${c.type}` }, h('a', { href: sourceLink(run, c), target: '_blank', rel: 'noreferrer' }, ...breakable(where)), what);
}

const PARTLY = 'Second reader: the quotes are about this, but the claim says more than they show.';
const claim = (run, text, citations, why, support, said) => h('li', { class: 'ag-claim' },
  h('p', null, ...prose(text)), why ? h('p', { class: 'muted' }, ...prose(why)) : null,
  support === 'partly' ? h('p', { class: 'ag-partly' }, said ? `Shown only in part. Second reader: ${said}` : PARTLY) : null,
  h('ul', { class: 'ag-proofs', 'aria-label': 'Evidence' }, places(citations).map(c => evidence(run, c))));

function section(run, title, items, key, part, reasons) {
  const body = items.length ? h('ul', { class: 'ag-claims' }, items.map(x => claim(run, x[key], x.citations, x.why, x.support, reasons.get(x[key])))) : h('p', { class: 'muted' }, 'Nothing that passed the check.');
  return h('section', { dataset: { part } }, h('h3', null, title), body);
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
  return h('ul', { class: 'ag-claims' }, h('li', { class: 'ag-claim' }, h('p', null, h('strong', null, `${s.contributor}. `), ...prose(s.reason)), h('ul', { class: 'ag-proofs', 'aria-label': 'Evidence' }, places(s.citations).map(c => evidence(run, c))), h('p', { class: 'muted ag-overlap' }, countedBy(run, s))));
}

function thrownOut(run) {
  const first = run.checks[0];
  const retried = run.checks.length > 1;
  const list = items => h('ul', { class: 'ag-rejected' }, items);
  const out = refused(run);
  if (out.length) {
    return h('section', { class: 'ag-thrown' }, h('h3', null, `Thrown out by the check (${out.length})`),
      list(out.map(r => h('li', null, h('s', null, ...prose(r.text)), h('span', null, ...prose(r.reasons.map(forReader).join(' ')))))));
  }
  const firstCount = lostAt(first);
  if (retried && firstCount) {
    return h('section', { class: 'ag-thrown' }, h('h3', null, `The checks rejected ${plural(firstCount, 'claim')} on the first try`),
      h('p', { class: 'muted' }, 'The agent was told why and filed again. The reasons it was given:'),
      list(first.reasons.filter(r => !isBlank(r)).map(r => h('li', null, h('span', null, ...prose(forReader(r)))))));
  }
  return h('section', { class: 'ag-thrown' }, h('h3', null, 'Nothing was thrown out'), h('p', { class: 'muted' }, 'Every citation held up on the first try.'));
}

// Inline code that keeps the file's own backticks: the fence is one longer than the longest run inside.
export const inlineCode = text => {
  const fence = '`'.repeat(Math.max(0, ...(String(text).match(/`+/g) || []).map(run => run.length)) + 1);
  return fence.length > 1 ? `${fence} ${text} ${fence}` : `\`${text}\``;
};

/** Text from a repository or the model, for the downloaded file: it cannot make a link, an image, HTML or a heading. Code in
    backticks stays code. */
const plain = text => proseParts(String(text ?? '').replace(/\s*[\r\n]+\s*/g, ' ')).map((part, i) => (i % 2 ? `\`${part}\`` : part.replace(/[\\`[\]<>]/g, '\\$&'))).join(''); // "\" and "`" too, or they undo the rest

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
    ...d.files.map(f => `- [ ] Read ${mdPath(f.path)}${f.inBrief ? '' : ' (the brief says nothing about this one)'}`),
    ...(d.claims.length ? ['- What the brief says about them:', ...d.claims.map(said)] : []),
    ...(i === 0 && plan.rest.length ? ['- Also in the brief, about other files or commits:', ...plan.rest.map(said)] : []),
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
    '## A first week (put together by the program from that ranking and the brief)', '',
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
  const cite = c => `  - [${plain(whereOf(c))}](${sourceLink(run, c)})${c.quote ? `: ${inlineCode(c.quote)}` : c.subject ? `: ${plain(c.subject)}` : c.contributor ? `: ${c.contributor} has changed it` : ''}`;
  const part = (title, items, key) => [`## ${title}`, ...items.flatMap(x => [`- ${plain(x[key])}${x.support === 'partly' ? ' _(the quotes show only part of this)_' : ''}`, ...places(x.citations).map(cite)]), ''];
  const s = run.brief.successor;
  return [
    `# Handover brief: ${run.person} of ${run.repo}`, '',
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
  const row = f => h('li', { value: f.rank }, pathLink(run, f.path), h('span', { class: 'ag-why' }, whyRanked(f).join(' · ')));
  const ranked = list => h('ol', { class: 'ag-rank' }, list.map(row));
  const label = text => h('p', { class: 'ag-label' }, text);
  const said = c => h('li', null, ...prose(c.claim), c.support === 'partly' ? h('span', { class: 'muted' }, ' (the quotes show only part of this)') : null, links(run, c.citations));
  const asked = q => h('li', null, ...prose(q.question), q.standard ? h('span', { class: 'muted' }, ' (a standard question from the program)') : links(run, q.citations));
  const day = (name, title, open, ...body) => h('details', { class: 'ag-day', open }, h('summary', null, h('strong', null, name), `: ${title}`), ...body);
  const { claim, path } = plan.change;

  return h('section', { class: 'ag-takeover' },
    h('h3', null, 'If you are taking this over'),
    h('p', { class: 'muted' }, 'Put together by the program from git history, imports and the claims above. No model wrote the order or the plan.'),
    h('h4', null, `What only ${run.person} holds, riskiest first`),
    h('p', null, heldText(run), held.folderCount > 1 ? ` Most are in ${held.folders.slice(0, 3).map(f => `${folderName(f.folder)} (${num(f.files)})`).join(', ')}.` : ''),
    ranked(listed.slice(0, READ)),
    listed.length > READ ? h('details', { class: 'ag-rest' }, h('summary', null, `Ranks ${listed[READ].rank} to ${listed.at(-1).rank}`), ranked(listed.slice(READ))) : null,
    h('details', { class: 'ag-rest' }, h('summary', null, 'How this is ranked (a heuristic)'), h('p', { class: 'muted' }, METHOD)),
    h('h4', null, 'Your first week'),
    plan.days.map((d, i) => day(d.day, `read ${plural(d.files.length, 'file')}, ask ${plural(d.asks.length, 'question')}`, i === 0,
      label('Read'),
      h('ul', null, d.files.map(f => h('li', null, pathLink(run, f.path), f.inBrief ? null : h('span', { class: 'muted' }, ' The brief says nothing about this one.')))),
      d.claims.length ? [label('What the brief says about them'), h('ul', null, d.claims.map(said))] : null,
      i === 0 && plan.rest.length ? [label('Also in the brief, about other files or commits'), h('ul', null, plan.rest.map(said))] : null,
      label(`${askWho(run)}, at the end of the day`),
      h('ul', null, d.asks.map(asked)))),
    day(plan.change.day, 'make one small real change', false,
      claim
        ? [h('p', null, 'In ', pathLink(run, path), ', write a test that fails if this stops being true, or a comment beside the line if it cannot be tested. Look first for a test that already does.'), h('ul', null, said(claim))]
        : h('p', null, 'Make one small change in ', pathLink(run, path), ' that you would make anyway, such as a missing test or a clearer comment.'),
      h('p', null, reviewText(run))),
    day(plan.wrap.day, 'close the gaps', false, h('ul', null, closing(run).map(line => h('li', null, line)))));
}

/** Folded parts are opened for paper, and folded again afterwards. */
let printing = false;
function unfoldForPrint() {
  if (printing) return;
  printing = true;
  let opened = [];
  window.addEventListener('beforeprint', () => {
    opened = [...document.querySelectorAll('.ag-takeover details:not([open]), .ag-doubts details:not([open])')];
    for (const d of opened) d.open = true;
  });
  window.addEventListener('afterprint', () => { for (const d of opened) d.open = false; opened = []; });
}

function download(run) {
  const url = URL.createObjectURL(new Blob([markdown(run)], { type: 'text/markdown' }));
  const a = h('a', { href: url, download: `handover-${run.repo.replace('/', '-')}-${run.person.replace(/\s+/g, '-').toLowerCase()}.md` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** One follow-up answer, with its evidence. The trace of the turn that wrote it is up in the trace card. */
function answerView(answer, note, showTurn) {
  const claims = [...answer.brief.how_it_works, ...answer.brief.at_risk];
  const reasons = readerReasons(answer.spans, answer.brief);
  return h('article', { class: 'ag-answer' },
    h('h4', null, answer.question),
    note ? h('p', { class: 'muted' }, note) : null,
    claims.length ? h('ul', { class: 'ag-claims' }, claims.map(x => claim(answer, x.claim, x.citations, x.why, x.support, reasons.get(x.claim)))) : h('p', { class: 'muted' }, 'Nothing that passed the check.'),
    refused(answer).length ? h('p', { class: 'muted' }, `${plural(refused(answer).length, 'claim')} thrown out by the checks.`) : null,
    h('p', { class: 'mono muted ag-trace' }, `Sentry trace ${answer.traceId}, the same conversation as the brief`),
    showTurn ? h('button', { type: 'button', class: 'ag-see', onClick: () => showTurn(answer.follow) }, 'See this turn’s trace') : null);
}

/**
 * The fixed follow-up questions. follow: { ids, ask(id) -> Promise<{ run, note }> }; saved runs answer at once from the
 * recording, live ones run the agent again.
 */
function followUps(run, follow, showTurn) {
  const answers = h('div', null);
  const status = h('p', { class: 'ag-doing', role: 'status' });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const buttons = follow.ids.filter(id => Object.hasOwn(FOLLOW_UPS, id)).map(id => h('button', { type: 'button', class: 'quiet', onClick: async event => {
    const chosen = event.currentTarget;
    const open = buttons.filter(b => !b.disabled);
    for (const b of open) b.disabled = true;
    error.textContent = '';
    status.textContent = 'The agent is answering…';
    try {
      const { run: answer, note } = await follow.ask(id);
      (run.answers ||= []).push(answer); // so that the download has it too
      const view = answerView(answer, note, showTurn);
      answers.append(view);
      status.textContent = ''; // before scrolling: emptying it afterwards would move what was just brought into view
      focusOn(view.querySelector('h4'));
      // The newest answer is below the buttons and the ones before it: on a small screen it would otherwise arrive unseen.
      view.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      for (const b of open) b.disabled = b === chosen;
    } catch (e) {
      error.textContent = e.message;
      for (const b of open) b.disabled = false;
      // Disabling the pressed button dropped the keyboard: give it back, so that it can be pressed again.
      if ([chosen, document.body].includes(document.activeElement)) chosen.focus({ preventScroll: true });
    } finally { status.textContent = ''; }
  } }, FOLLOW_UPS[id]));
  run.answers = [];
  return h('section', { class: 'ag-follow', dataset: { part: 'follow' } }, h('h3', null, 'Ask the agent one more thing'),
    h('p', { class: 'muted' }, 'Fixed questions, whose answers are written down in the code and its history. Each answer is another turn of the same conversation, checked the same way.'),
    h('div', { class: 'ag-follow-q' }, buttons), status, error, answers);
}

/** The finished brief, with a list of its parts beside it. -> an element with .show(part) */
export function briefView(run, note, { follow = null, showTurn = null, spans = run.spans } = {}) {
  const reasons = readerReasons(spans, run.brief);
  const support = run.checks.at(-1).support; // null or missing: no second reader on this run
  const handover = takeover(run);
  if (handover) handover.dataset.part = 'week';
  unfoldForPrint();
  const doubts = doubtsSection(run, { link: doubtLink });
  if (doubts) doubts.dataset.part = 'doubts';
  const out = thrownOut(run);
  out.dataset.part = 'out';
  const outCount = out.querySelectorAll('li').length;
  const following = follow && follow.ids.length ? followUps(run, follow, showTurn) : null;
  const title = h('h2', null, 'The brief');
  const article = h('article', { class: 'ag-brief' },
    title,
    h('p', { class: 'subtitle' }, `${run.person} of ${run.repo} at commit ${run.head.slice(0, 7)}. “Only author” means nobody else has done enough of a file to count as knowing it; others may still have made small edits.`),
    note ? h('p', { class: 'banner' }, note) : null,
    support && READERS[secondReading(run)].note ? h('p', { class: 'muted ag-trace' }, READERS[secondReading(run)].note) : null,
    run.brief.summary ? h('p', { class: 'ag-summary' }, ...prose(run.brief.summary), h('span', { class: 'muted' }, ' (The agent’s own summary, not checked.)')) : null,
    section(run, 'What is at risk', run.brief.at_risk, 'claim', 'risk', reasons),
    section(run, 'What the code does', run.brief.how_it_works, 'claim', 'how', reasons),
    section(run, 'Ask them before they leave', run.brief.questions, 'question', 'ask', reasons),
    doubts,
    h('section', { dataset: { part: 'who' } }, h('h3', null, 'Who should take over'), successor(run)),
    out,
    handover,
    following,
    h('p', { class: 'ag-export', dataset: { part: 'export' } },
      h('button', { type: 'button', class: 'primary', onClick: () => download(run) }, 'Download the brief'),
      h('button', { type: 'button', class: 'quiet', onClick: () => window.print() }, 'Print or save as PDF')),
    h('button', { type: 'button', class: 'ag-see', onClick: () => goTo(document.querySelector('.ag-ask')) }, 'Choose another run'));

  const show = part => goTo(part === 'top' ? title : article.querySelector(`[data-part="${part}"] > h3`));
  const entry = (part, label, count) => h('li', null, h('button', { type: 'button', class: 'ag-see', onClick: () => show(part) }, label, count === undefined ? null : h('span', { class: 'ag-count' }, ` ${num(count)}`)));
  const el = h('div', { class: 'ag-brief-grid' },
    h('nav', { class: 'ag-toc', 'aria-label': 'In this brief' },
      h('p', null, 'In this brief'),
      h('ul', null,
        entry('risk', 'At risk', run.brief.at_risk.length),
        entry('how', 'What the code does', run.brief.how_it_works.length),
        entry('ask', 'Ask them', run.brief.questions.length),
        doubts ? entry('doubts', 'Doubts', run.doubts.found) : null,
        entry('who', 'Who takes over'),
        entry('out', 'Thrown out', outCount),
        handover ? entry('week', 'Ranking and first week') : null,
        following ? entry('follow', 'Ask one more thing') : null,
        h('li', null, h('button', { type: 'button', class: 'ag-see', onClick: () => download(run) }, 'Download')))),
    article);
  el.show = show;
  return el;
}

/** Put a run in the stage: who is leaving, then the trace with what came of it, then the brief. */
export function layout(stage, head, over, brief = null) {
  replace(stage, head, over, brief);
}
