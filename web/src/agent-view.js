// One run of the handover agent on screen: its steps as a small trace (what ran, when, for how long), the brief with the
// evidence printed under each claim, and what the check threw out. Saved runs and live ones use the same code.
import { h, replace, num, plural, reducedMotion, focusOn } from './dom.js';
import { FOLLOW_UPS } from '../../api/_lib/agent/questions.js';
import { week, whyRanked, ownerPath, METHOD, READ } from './week.js';
import { doubtsSection, doubtsMarkdown } from './doubts-view.js';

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

// A doubt found by the program stands in a comment or in a commit message.
const doubtLink = (run, d) => sourceLink(run, { ...d, type: d.type === 'commit' ? 'commit' : 'file' });

const seconds = ms => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

function stepText(step) {
  if (step.kind === 'model') return ['Model call', step.detail?.replace(/^asked for /, 'asked for ') || step.label];
  // A long tool name may wrap, but only after an underscore.
  if (step.kind === 'tool') { const [name, ...rest] = step.label.split(' '); return [name.replace(/_/g, '_\u200b'), [rest.join(' '), step.detail].filter(Boolean).join(': ')]; }
  return [step.label, step.detail || ''];
}
const KIND = { model: 'model', tool: 'tool', check: 'check', wait: 'wait', switch: 'switch' };
// Said in words beside the red, for anyone who cannot tell the colours apart. A check that "errored" turned some claims
// down; the one exception is a second reader that never answered.
export const failedWord = step => (step.kind === 'check' && !step.label.endsWith('unavailable') ? 'some rejected' : 'failed');

// Who did the second reading. A writer that runs out of quota mid-run can end up reading its own claims, so counting the
// models used is not enough. Runs recorded before this was noted can only say that there was a second reading.
const READERS = {
  other: { plan: 'A second model', note: null },
  partly: { plan: 'A second reading, partly by the same model,', note: 'Part of the second reading was done by the model that had written the claims, in a separate request: the other was not available on the free tier.' },
  same: { plan: 'A second reading by the same model', note: 'The second reading was done by the same model in a separate request: the other was not available on the free tier.' },
  unknown: { plan: 'A second reading', note: null },
};
function secondReading(run) {
  const known = run.checks.filter(c => c.support && 'sameModel' in c.support).map(c => c.support.sameModel);
  if (!known.length) return run.models.length === 1 ? 'same' : 'unknown';
  return known.every(Boolean) ? 'same' : known.some(Boolean) ? 'partly' : 'other';
}

/** Scrolls to a part of the page and puts the keyboard there. */
const goTo = part => {
  if (!part) return;
  focusOn(part);
  part.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
};

/** Prose as the agent writes it, with `code` in backticks: those parts become code elements, as text, never as markup. */
export const proseParts = text => String(text ?? '').split(/`([^`\n]+)`/);
const prose = text => proseParts(text).map((part, i) => (i % 2 ? h('code', { class: 'ag-tick' }, part) : part));

/** A box that scrolls by itself has to take the keyboard, or what is below its edge cannot be read without a mouse. Only
    while it does scroll: otherwise it would be a stop with nothing to do. */
function keyboardScroll(box) {
  if (box.scrollHeight > box.clientHeight + 1) box.tabIndex = 0;
  else if (box.getAttribute('tabindex') === '0') box.removeAttribute('tabindex');
}

/** The run's steps against its own clock. Returns { el, add(step), doing(text), finish(totalMs) }. */
export function timeline(title = 'How it got there', { key = true } = {}) {
  const list = h('ol', { class: 'ag-steps' });
  const pending = h('p', { class: 'ag-doing', role: 'status' }); // emptied, never hidden, so a screen reader hears what appears in it
  const el = h('div', { class: 'ag-timeline', role: 'group', 'aria-label': title },
    h('h2', null, title),
    // On a narrow screen the steps are below the brief.
    !key ? null : h('button', { type: 'button', class: 'ag-see ag-narrow ag-back', onClick: e => goTo(e.target.closest('.ag-grid')?.querySelector('.ag-brief')) }, 'Back to the brief'),
    !key ? null : h('ul', { class: 'ag-key', 'aria-label': 'Step kinds' },
      ...[['model', 'Model call'], ['tool', 'Tool call'], ['check', 'Check passed'], ['bad', 'Rejected or failed'], ['wait', 'Waiting for the rate limit']].map(([k, label]) => h('li', null, h('span', { class: `ag-swatch k-${k}` }), label))),
    list, pending);
  // In a short window the panel scrolls, and has nothing in it that would take the keyboard there. The window can change
  // height, and the list grows as the run goes on.
  const fit = new ResizeObserver(() => keyboardScroll(el));
  fit.observe(el);
  fit.observe(list);
  const rows = [];
  let total = 1;
  let tick;
  const still = () => { clearInterval(tick); pending.textContent = ''; };
  const place = ({ step, bar }) => {
    const ms = step.ms || 0;
    const start = Math.max(0, (step.at || 0) - ms);
    bar.style.left = `${Math.min(99, (start / total) * 100)}%`;
    bar.style.width = `${Math.max(0.8, Math.min(100, (ms / total) * 100))}%`;
  };
  return {
    el,
    add(step) {
      still();
      total = Math.max(total, step.at || 0);
      const [title, detail] = stepText(step);
      const bar = h('i', { class: `ag-bar k-${step.status === 'error' ? 'bad' : KIND[step.kind] || 'tool'}` });
      list.append(h('li', { class: step.status === 'error' ? 'bad' : null },
        h('span', { class: 'ag-step-name' }, title, step.status === 'error' ? [' ', h('span', { class: 'ag-failed' }, h('span', { 'aria-hidden': 'true' }, '✕ '), failedWord(step))] : null),
        h('span', { class: 'ag-track', 'aria-hidden': 'true' }, bar),
        h('span', { class: 'ag-ms' }, step.ms === undefined ? '' : seconds(step.ms)),
        detail ? h('span', { class: 'ag-detail' }, detail) : null,
        step.tokens ? h('span', { class: 'ag-detail' }, `${num(step.tokens.input)} tokens in, ${num(step.tokens.output)} out`) : null));
      rows.push({ step, bar });
      rows.forEach(place);
    },
    doing(text) {
      const line = `${text}…`;
      if (pending.firstChild?.nodeValue === line) return; // the same wait: keep counting
      still();
      // A slow model can be silent for half a minute. The seconds show the page has not hung; a screen reader is not
      // told each one.
      const count = h('span', { 'aria-hidden': 'true' });
      pending.append(line, count);
      const since = Date.now();
      tick = setInterval(() => {
        const s = Math.round((Date.now() - since) / 1000);
        if (s >= 4) count.textContent = ` ${s} s`;
        if (!pending.isConnected) clearInterval(tick);
      }, 1000);
    },
    finish(ms) { still(); total = Math.max(total, ms || 0); rows.forEach(place); },
  };
}

// A long path wraps after a folder or before the line number, not inside a name or a number.
const breakable = text => text.split(/(?<=\/)|(?=:\d+$)/).flatMap((part, i) => (i ? [h('wbr'), part] : [part]));

function evidence(run, c) {
  const where = whereOf(c);
  const what = c.type === 'file' ? h('code', null, c.quote) : c.type === 'commit' ? h('span', null, c.subject) : h('span', null, `${c.contributor} has changed this file`);
  return h('li', { class: `ag-proof ${c.type}` }, h('a', { href: sourceLink(run, c), target: '_blank', rel: 'noreferrer' }, ...breakable(where)), what);
}

const PARTLY = 'Second reader: the quotes are about this, but the claim says more than they show.';
const claim = (run, text, citations, why, support) => h('li', { class: 'ag-claim' },
  h('p', null, ...prose(text)), why ? h('p', { class: 'muted' }, ...prose(why)) : null,
  support === 'partly' ? h('p', { class: 'ag-partly' }, PARTLY) : null,
  h('ul', { class: 'ag-proofs', 'aria-label': 'Evidence' }, citations.map(c => evidence(run, c))));

function section(run, title, items, key) {
  if (!items.length) return h('section', null, h('h3', null, title), h('p', { class: 'muted' }, 'Nothing that passed the check.'));
  return h('section', null, h('h3', null, title), h('ul', { class: 'ag-claims' }, items.map(x => claim(run, x[key], x.citations, x.why, x.support))));
}

/** What the program itself counted about the suggested successor, in words. */
function overlapText(run, s) {
  const o = s?.overlap;
  if (!o) return '';
  return `Counted by the program: ${s.contributor} has changed ${o.files} of the ${o.of} ${o.of === 1 ? 'file' : 'files'} only ${run.person} wrote.${o.files * 4 < o.of ? ' Most of this code would be new to them.' : ''}`;
}

function successor(run) {
  const s = run.brief.successor;
  if (!s) return h('p', { class: 'muted' }, 'The agent’s suggestion did not pass the check, so there is none.');
  if (!s.contributor) return h('p', null, h('strong', null, 'Nobody yet. '), ...prose(s.reason));
  return h('ul', { class: 'ag-claims' }, h('li', { class: 'ag-claim' }, h('p', null, h('strong', null, `${s.contributor}. `), ...prose(s.reason)), h('ul', { class: 'ag-proofs', 'aria-label': 'Evidence' }, s.citations.map(c => evidence(run, c))), s.overlap ? h('p', { class: 'muted ag-overlap' }, overlapText(run, s)) : null));
}

// The reasons were written for the agent. A reader needs what was wrong, not how it was told to repair it.
const forReader = reason => reason
  .replace(/a second reader says the quoted text does not show this \((.*?)\)\. Quote the line that does it.*$/s, (_, why) => `Second reader: ${why.replace(/\.$/, '')}.`)
  .replace(/\. A commit citation quotes the subject;.*$/s, '.');

function thrownOut(run) {
  const first = run.checks[0];
  const retried = run.checks.length > 1;
  const list = items => h('ul', { class: 'ag-rejected' }, items);
  if (run.rejected.length) {
    return h('section', { class: 'ag-thrown' }, h('h3', null, `Thrown out by the check (${run.rejected.length})`),
      list(run.rejected.map(r => h('li', null, h('s', null, ...prose(r.text || '(no text)')), h('span', null, ...prose(r.reasons.map(forReader).join(' ')))))));
  }
  const firstCount = first.rejected + (first.support?.notShown || 0);
  if (retried && firstCount) {
    return h('section', { class: 'ag-thrown' }, h('h3', null, `The checks rejected ${plural(firstCount, 'claim')} on the first try`),
      h('p', { class: 'muted' }, 'The agent was told why and filed again. The reasons it was given:'),
      list(first.reasons.map(r => h('li', null, h('span', null, ...prose(forReader(r)))))));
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
  const part = (title, items, key) => [`## ${title}`, ...items.flatMap(x => [`- ${plain(x[key])}${x.support === 'partly' ? ' _(the quotes show only part of this)_' : ''}`, ...x.citations.map(cite)]), ''];
  const s = run.brief.successor;
  return [
    `# Handover brief: ${run.person} of ${run.repo}`, '',
    `Commit ${run.head.slice(0, 7)}. ${run.person} is the only author of ${run.soleFiles} of ${run.files} files.`, '',
    plain(run.brief.summary), '',
    ...part('At risk', run.brief.at_risk, 'claim'), ...part('What the code does', run.brief.how_it_works, 'claim'), ...part('Ask before they leave', run.brief.questions, 'question'),
    ...doubtsMarkdown(run, { plain, code: inlineCode, link: doubtLink }),
    ...(run.answers || []).flatMap(a => part(a.question, [...a.brief.how_it_works, ...a.brief.at_risk], 'claim')),
    '## Who takes over', s?.contributor ? `- ${s.contributor}: ${plain(s.reason)}${s.overlap ? ` ${overlapText(run, s)}` : ''}` : `- Nobody yet. ${plain(s?.reason)}`, ...(s?.citations || []).map(cite), '',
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

const attribute = value => h('dd', null, typeof value === 'string' ? value : JSON.stringify(value));

/** The spans of a saved run as the agent sent them to Sentry, loaded when opened. A visitor cannot see our Sentry project. */
const SPAN_KIND = { 'gen_ai.chat': 'model', 'gen_ai.decide': 'model', 'gen_ai.execute_tool': 'tool', 'gen_ai.invoke_agent': 'agent', 'fault_line.verify': 'check', 'fault_line.wait': 'wait' };
const spanKind = s => (s.ok ? SPAN_KIND[s.op] || 'other' : 'bad');
// The attributes worth reading without opening the span, under the names Sentry files them by.
const AT_A_GLANCE = ['claims_total', 'claims_with_evidence', 'claims_unsupported', 'claims_shown', 'claims_partly_shown', 'claims_not_shown', 'gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens', 'error.type'];
const glance = s => AT_A_GLANCE.filter(k => s.attributes[k] !== undefined && (s.op !== 'gen_ai.invoke_agent' || k.startsWith('claims_')))
  .map(k => `${k.replace('gen_ai.usage.', '')} ${typeof s.attributes[k] === 'number' ? num(s.attributes[k]) : s.attributes[k]}`).join(', ');

const FAILURE = { daily_quota: 'out of free requests for the day', rate_limit: 'too many requests that minute', overloaded: 'overloaded', timeout: 'no answer in time', network: 'unreachable' };

/** The few things a reader looks for in a trace, counted from the run's own spans. */
export function reading(spans) {
  const byId = new Map(spans.map(s => [s.id, s]));
  const asked = spans.filter(s => s.op === 'gen_ai.chat' || s.op === 'gen_ai.decide'); // recordings before v37 read with chat
  const chats = asked.filter(s => !s.attributes['fault_line.request.cancelled']); // the slower of two identical requests
  const reads = chats.filter(s => s.op === 'gen_ai.decide' || byId.get(s.parent)?.name?.includes('support-judge'));
  const writes = chats.filter(s => !reads.includes(s));
  const tools = spans.filter(s => s.op === 'gen_ai.execute_tool' && !s.name.endsWith('submit_brief'));
  const checks = spans.filter(s => s.op === 'fault_line.verify');
  const judges = spans.filter(s => s.op === 'gen_ai.invoke_agent' && s.name.includes('support-judge'));
  const agent = spans.find(s => s.op === 'gen_ai.invoke_agent' && !s.name.includes('support-judge'));
  const ms = list => list.reduce((n, s) => n + s.ms, 0);
  const counted = (list, key) => list.reduce((n, s) => n + (Number(s.attributes[key]) || 0), 0);
  const lines = [];
  if (agent && writes.length) lines.push(`Writing took ${seconds(ms(writes))} of the agent’s ${seconds(agent.ms)}, in ${plural(writes.length, 'model call')}; the slowest took ${seconds(Math.max(...writes.map(s => s.ms)))}. ${plural(tools.length, 'tool call')} took ${seconds(ms(tools))} in all.`);
  if (checks.length) {
    const rejected = counted(checks, 'claims_unsupported');
    lines.push(`${checks.length > 1 ? `Over ${checks.length} filings, the` : 'The'} program’s check rejected ${rejected ? plural(rejected, 'claim') : 'no claims'}${judges.length ? ` and the second reader ${num(counted(judges, 'claims_not_shown'))}, which took ${seconds(ms(reads))} to read` : ''}.`);
  }
  const failed = chats.filter(s => !s.ok);
  if (failed.length) lines.push(`${plural(failed.length, 'model call')} failed (${[...new Set(failed.map(s => FAILURE[s.attributes['error.type']] || 'an error'))].join(', ')}), and the run carried on.`);
  const again = asked.filter(s => s.attributes['fault_line.request.second']).length;
  if (again) lines.push(`${plural(again, 'request')} got no answer in the usual time and ${again > 1 ? 'were' : 'was'} sent a second time.`);
  const waits = spans.filter(s => s.op === 'fault_line.wait');
  if (waits.length) lines.push(`It waited ${seconds(ms(waits))} for the free tier’s limits.`);
  return lines;
}

function spanTree({ url, count }) {
  const body = h('div', null, h('p', { class: 'muted' }, 'Loading…'));
  const el = h('details', { class: 'ag-spans' }, h('summary', null, `See the ${count} spans sent to Sentry for this run`), body);
  let asked = false;
  el.addEventListener('toggle', async () => {
    if (!el.open || asked) return;
    asked = true;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const spans = await res.json();
      const byId = new Map(spans.map(s => [s.id, s]));
      const depth = s => { let n = 0; for (let p = byId.get(s.parent); p && n < 6; p = byId.get(p.parent)) n++; return n; };
      const total = Math.max(1, ...spans.map(s => s.at + s.ms));
      const track = s => {
        const bar = h('i', { class: `ag-bar k-${spanKind(s)}` });
        bar.style.left = `${Math.min(99.4, (s.at / total) * 100)}%`;
        bar.style.width = `${Math.max(0.6, Math.min(100, (s.ms / total) * 100))}%`;
        return h('span', { class: 'ag-track', 'aria-hidden': 'true' }, bar);
      };
      replace(body,
        h('ul', { class: 'ag-reading', 'aria-label': 'What this trace shows' }, reading(spans).map(line => h('li', null, line))),
        h('p', { class: 'muted' }, `In the order they started, on one clock of ${seconds(total)}. Open a span to read its attributes; long values are cut here. These are the values as sent: Sentry’s scrubbing can blank or drop some of them when it stores them.`),
        h('ol', null, spans.map(s => {
          const head = [h('code', null, s.op), h('span', null, s.name), h('span', { class: 'ag-ms' }, seconds(s.ms)), s.ok ? null : h('span', { class: 'ag-failed' }, 'error'), glance(s) ? h('span', { class: 'ag-glance' }, glance(s)) : null, track(s)];
          const entries = Object.entries(s.attributes);
          // A long value scrolls in its own box; how long it is shows only once the span is open.
          const reach = e => { if (e.currentTarget.open) e.currentTarget.querySelectorAll('dd').forEach(keyboardScroll); };
          return h('li', { class: `ag-depth-${depth(s)}` }, entries.length
            ? h('details', { ontoggle: reach }, h('summary', null, head), h('dl', null, entries.flatMap(([k, x]) => [h('dt', null, k), attribute(x)])))
            : h('p', null, head));
        })));
    } catch { asked = false; replace(body, h('p', { class: 'muted' }, 'The spans of this run could not be loaded.')); }
  });
  return el;
}

/** One follow-up answer, with its evidence and the trace of the turn that wrote it. */
function answerView(answer, note) {
  const claims = [...answer.brief.how_it_works, ...answer.brief.at_risk];
  return h('article', { class: 'ag-answer' },
    h('h4', null, answer.question),
    note ? h('p', { class: 'muted' }, note) : null,
    claims.length ? h('ul', { class: 'ag-claims' }, claims.map(x => claim(answer, x.claim, x.citations, x.why, x.support))) : h('p', { class: 'muted' }, 'Nothing that passed the check.'),
    answer.rejected.length ? h('p', { class: 'muted' }, `${plural(answer.rejected.length, 'claim')} thrown out by the checks.`) : null,
    h('p', { class: 'mono muted ag-trace' }, `Sentry trace ${answer.traceId}, the same conversation as the brief`));
}

/**
 * The fixed follow-up questions. follow: { ids, ask(id) -> Promise<{ run, note }> }; saved runs answer at once from the
 * recording, live ones run the agent again.
 */
function followUps(run, follow) {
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
      const view = answerView(answer, note);
      answers.append(view);
      focusOn(view.querySelector('h4'));
      for (const b of open) b.disabled = b === chosen;
    } catch (e) {
      error.textContent = e.message;
      for (const b of open) b.disabled = false;
      // Disabling the pressed button dropped the keyboard: give it back, so that it can be pressed again.
      if ([chosen, document.body].includes(document.activeElement)) chosen.focus({ preventScroll: true });
    } finally { status.textContent = ''; }
  } }, FOLLOW_UPS[id]));
  run.answers = [];
  return h('section', { class: 'ag-follow' }, h('h3', null, 'Ask the agent one more thing'),
    h('p', { class: 'muted' }, 'Fixed questions, whose answers are written down in the code and its history. Each answer is another turn of the same conversation, checked the same way.'),
    h('div', { class: 'ag-follow-q' }, buttons), status, error, answers);
}

/** The finished brief. */
export function briefView(run, note, { spans = null, follow = null } = {}) {
  const total = run.checks.at(-1).claims;
  const backed = run.checks.at(-1).accepted;
  const support = run.checks.at(-1).support; // null or missing: no second reader on this run
  const stat = (value, label) => h('div', null, h('dt', null, label), h('dd', null, value)); // shown number first
  const time = stat(seconds(run.ms), run.waitMs ? `agent time, ${seconds(run.waitMs)} of it waiting` : 'agent time');
  const tokens = num(run.usage.input + run.usage.output);
  // On a narrow screen the steps come after the whole brief, so there is a way down to them.
  const toSteps = h('button', {
    type: 'button', class: 'ag-see ag-narrow',
    onClick: e => goTo(e.target.closest('.ag-grid')?.querySelector('.ag-timeline')),
  }, 'See the steps it took');
  const handover = takeover(run);
  unfoldForPrint();
  const leftOut = run.rejected.length ? h('button', {
    type: 'button', class: 'ag-see',
    onClick: e => goTo(e.target.closest('.ag-brief').querySelector('.ag-thrown')),
  }, `See the ${run.rejected.length} left out`) : null;
  return h('article', { class: 'ag-brief' },
    h('h2', null, `${run.person} of ${run.repo}`),
    h('p', { class: 'subtitle' }, `The only author of ${plural(run.soleFiles, 'file')} out of ${num(run.files)}${run.filesDropped ? ` analysed (the most active; ${num(run.filesDropped)} others were left out)` : ''}, at commit ${run.head.slice(0, 7)}. Last commit ${run.lastCommit}${run.inactive ? ', over a year before the newest one' : ''}.`),
    note ? h('p', { class: 'banner' }, note) : null,
    h('dl', { class: 'ag-stats' },
      run.tally ? stat(`${run.tally.kept} of ${run.tally.kept + run.tally.thrownOut}`, [support ? 'claims and questions passed the checks' : 'claims backed by git', leftOut]) : stat(`${backed} of ${total}`, 'claims backed by git'),
      ...(support
        ? [stat(`${run.tally?.shown ?? support.shown} of ${(run.tally?.shown ?? support.shown) + (run.tally?.partly ?? support.partly)}`, 'claims fully shown by their quotes'), time, stat(tokens, `tokens, in ${run.usage.calls} model and ${run.toolCalls} tool calls`)]
        : [time, stat(`${run.usage.calls} / ${run.toolCalls}`, 'model / tool calls'), stat(tokens, 'tokens')])),
    h('p', { class: 'mono muted ag-trace' }, `Sentry trace ${run.traceId}, ${run.models.join(', ')}`),
    handover ? h('button', { type: 'button', class: 'ag-see', onClick: () => goTo(handover) }, 'Taking this over? See the risk ranking and a first week') : null,
    toSteps,
    support && READERS[secondReading(run)].note ? h('p', { class: 'muted ag-trace' }, READERS[secondReading(run)].note) : null,
    spans ? spanTree(spans) : null,
    run.brief.summary ? h('p', { class: 'ag-summary' }, ...prose(run.brief.summary), h('span', { class: 'muted' }, ' (The agent’s own summary, not checked.)')) : null,
    section(run, 'What is at risk', run.brief.at_risk, 'claim'),
    section(run, 'What the code does', run.brief.how_it_works, 'claim'),
    section(run, 'Ask them before they leave', run.brief.questions, 'question'),
    doubtsSection(run, { link: doubtLink }),
    h('section', null, h('h3', null, 'Who should take over'), successor(run)),
    thrownOut(run),
    handover,
    follow && follow.ids.length ? followUps(run, follow) : null,
    h('p', { class: 'ag-export' },
      h('button', { type: 'button', class: 'primary', onClick: () => download(run) }, 'Download the brief'),
      h('button', { type: 'button', class: 'quiet', onClick: () => window.print() }, 'Print or save as PDF')),
    h('button', { type: 'button', class: 'ag-see ag-narrow', onClick: () => goTo(document.querySelector('.ag-ask')) }, 'Choose another run'));
}

/** Put a run's two panels in the stage. The brief comes first in the page, as it does on a narrow screen, so that the
    keyboard and a screen reader meet it first; on a wide screen the style sheet puts the steps to its left. */
export function layout(stage, steps, brief) {
  replace(stage, h('div', { class: 'ag-grid' }, brief, steps));
}
