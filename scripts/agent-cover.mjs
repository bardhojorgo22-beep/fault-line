// The cover of the post (docs/evidence/dev-cover.png, 1000x420, from post.html) and the link preview of the agent page
// (web/public/agent-og.png, 1200x630, from og.html). Every quote, question, claim and bar on the preview comes from the
// saved runs, and a bar is red only if its span says something was refused or failed there.
//
//   node scripts/agent-cover.mjs outdir      (writes post.html and og.html, and prints the size to screenshot each at)
//
// The question shown is the one the program asks about a doubt it found, never one of the model's: those are not judged.
import { readFileSync, writeFileSync } from 'node:fs';
import { keySentence } from '../web/src/story.js';
import { shortQuestion } from '../web/src/doubts-view.js';

const out = process.argv[2] || '.';
const json = name => JSON.parse(readFileSync(new URL(`../web/public/agent-runs/${name}.json`, import.meta.url), 'utf8'));
const tornado = json('tornadoweb-tornado');
const spans = json('tornadoweb-tornado.trace');
const fastify = json('fastify-fastify');

const need = (value, what) => { if (!value) throw new Error(`not in the saved runs: ${what}`); return value; };
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const doubt = need(tornado.doubts?.items?.[0], 'a doubt in the tornado run');
const [before, key, after] = keySentence(doubt.quote);
const refused = need(fastify.rejected.find(r => r.by === 'second reader'), 'a claim the second reader refused');
const why = need(/\((.*?)\)\. Quote the line/.exec(refused.reasons[0]), 'its reason')[1];

// A few of the run's spans, each on the run's own clock.
const total = need(spans.find(s => s.op === 'http.server'), 'the request span').ms;
const count = (s, name) => Number(s.attributes[name]) || 0;
const chats = spans.filter(s => s.op === 'gen_ai.chat');
const failed = need(chats.find(s => !s.ok), 'a failed model call');
const row = (label, span, colour) => ({ label, span: need(span, label), colour });
const verify = need(spans.find(s => s.op === 'fault_line.verify'), 'the first check');
const judge = need(spans.find(s => s.op === 'gen_ai.invoke_agent' && s.name.includes('support-judge')), 'the second reader');
const rows = [
  row('scan repository', spans.find(s => s.op === 'fault_line.scan'), '#8a97a0'),
  row('warning comments', spans.find(s => s.name === 'execute_tool caveats'), '#1d5aa6'),
  row('chat gemini', chats[0], '#15212b'),
  row(`chat: ${failed.attributes['error.type'] || 'failed'}`, failed, '#e0523a'),
  row(`check: ${count(verify, 'claims_unsupported')} refused`, verify, count(verify, 'claims_unsupported') ? '#e0523a' : '#1d7f4f'),
  row(`reader: ${count(judge, 'claims_not_shown') || 'none'} struck`, judge, count(judge, 'claims_not_shown') ? '#e0523a' : '#1d7f4f'),
].map(({ label, span, colour }) => {
  const left = Math.min(99.2, (span.at / total) * 100);
  return `<li><b>${label}</b><i><u style="left:${left.toFixed(2)}%;width:max(4px,${((span.ms / total) * 100).toFixed(2)}%);background:${colour}"></u></i></li>`;
}).join('');

const font = (family, name) => `@font-face{font-family:"${family}";font-weight:100 900;src:url(data:font/woff2;base64,${readFileSync(new URL(`../web/node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`, import.meta.url)).toString('base64')}) format("woff2")}`;
const fonts = font('Public', 'public-sans') + font('Brico', 'bricolage-grotesque') + font('Mono', 'jetbrains-mono');

const page = (height, pad) => `<!doctype html><meta charset="utf-8"><style>${fonts}
html,body{margin:0;padding:0}
#c{width:1000px;height:${height}px;box-sizing:border-box;background:#eef1f0;color:#15212b;font-family:Public,sans-serif;display:grid;grid-template-columns:380px minmax(0,1fr);gap:28px;padding:24px 28px 24px 32px;overflow:hidden}
.l{display:flex;flex-direction:column;justify-content:space-between;padding:10px 0}
.b{font:800 26px/1 Brico;letter-spacing:-.02em;display:flex;align-items:center;gap:3px}
h1{font:800 60px/1.02 Brico;letter-spacing:-.025em;margin:0 0 16px}
p{margin:0}
.l p{font-size:21px;line-height:1.4;color:#4c5a66;max-width:23ch}
.f,small{font:11px/1.5 Mono;color:#4c5a66}
.f{font-size:13px}
.r{background:#fff;border:1px solid #cfd8d6;padding:12px 18px;display:flex;flex-direction:column;justify-content:space-between;min-width:0}
small{display:block}
ol{list-style:none;margin:2px 0 0;padding:0}
li{display:grid;grid-template-columns:128px 1fr;align-items:center;gap:10px;padding:${pad}px 0}
li b{font:11px/1.25 Mono}
li i{position:relative;height:7px;background:#e2e8e6;display:block}
li u{position:absolute;top:0;bottom:0;border-radius:2px}
.k{border-left:4px solid #e8a317;padding-left:11px}
.k q{display:block;margin-top:1px;font-size:14px;line-height:1.38;quotes:none}
.k mark{background:#ffe09a;color:inherit;font:700 17px/1.2 Brico;padding:0 3px}
.a{margin-top:4px;font-size:13.5px;line-height:1.35}
.x{border-left:4px solid #e0523a;padding-left:11px;font-size:13px;line-height:1.3}
.x s{display:block;color:#4c5a66}
.x span{display:block;margin-top:2px;font-size:12px;color:#a32d18}
</style><div id="c"><div class="l"><div class="b"><span>Fault</span><svg viewBox="0 0 14 30" width="12" height="26"><path d="M9 0 4 11l6 4-7 15" fill="none" stroke="#15212b" stroke-width="2.4" stroke-linejoin="bevel"/></svg><span style="position:relative;top:3px">Line</span></div>
<div><h1>What leaves<br>with them?</h1><p>A handover agent that shows the line behind each claim.</p></div><div class="f">Traced with Sentry Agent Tracing</div></div>
<div class="r"><div><small>${esc(tornado.repo)}: some of the run’s ${spans.length} spans, on one clock</small><ol>${rows}</ol></div>
<div class="k"><small>A doubt left in the code · ${esc(doubt.path)}:${doubt.line}</small><q>${esc(before)}<mark>${esc(key)}</mark>${esc(after)}</q><p class="a"><strong>Ask them:</strong> ${esc(shortQuestion(doubt))}</p></div>
<div class="x"><small>${esc(fastify.repo)}: struck out by the second reader</small><s>${esc(refused.text)}</s><span>${esc(why)}</span></div></div></div>`;

// The article's own cover shows the failure its title names: trace 834a202fb6ea4a85821bc2f26f174117 (spf13/cobra, v41). Its
// filing's names and the check's counts are written out here as that trace has them
// (docs/evidence/sentry/new-17-filed-11-checked-4.png shows both).
const past = {
  repo: 'spf13/cobra',
  filed: [['"how_it_works', '4 items', true], ['"questions', '3 items', true], ['at_risk', '3 items', false], ['successor', '1 person', false]],
  counts: [['claims_total', 4], ['claims_with_evidence', 4], ['claims_unsupported', 0]],
};
const post = `<!doctype html><meta charset="utf-8"><style>${fonts}
html,body{margin:0;padding:0}
#c{width:1000px;height:420px;box-sizing:border-box;background:#eef1f0;color:#15212b;font-family:Public,sans-serif;display:grid;grid-template-columns:420px minmax(0,1fr);gap:28px;padding:24px 28px 24px 32px;overflow:hidden}
.l{display:flex;flex-direction:column;justify-content:space-between;padding:10px 0}
.b{font:800 26px/1 Brico;letter-spacing:-.02em;display:flex;align-items:center;gap:3px}
h1{font:800 50px/1.04 Brico;letter-spacing:-.025em;margin:0}
.f{font:13px/1.5 Mono;color:#4c5a66}
.r{background:#fff;border:1px solid #cfd8d6;padding:18px 22px;display:flex;flex-direction:column;justify-content:space-between;min-width:0}
small{display:block;font:12px/1.5 Mono;color:#4c5a66}
p{margin:4px 0 0;font-size:20px;line-height:1.35}
pre{margin:8px 0 0;background:#15212b;color:#eef1f0;font:700 25px/1.62 Mono;padding:12px 20px;position:relative}
pre mark{background:#e8a317;color:#15212b;border-radius:3px}
pre i{position:absolute;right:20px;font-style:normal;font-weight:400;color:#a9b7bd}
dl{margin:6px 0 0;display:grid;grid-template-columns:auto 1fr;gap:3px 18px;font:15px/1.4 Mono}
dt{color:#4c5a66}
dd{margin:0;font-weight:700;color:#1d7f4f}
</style><div id="c"><div class="l"><div class="b"><span>Fault</span><svg viewBox="0 0 14 30" width="12" height="26"><path d="M9 0 4 11l6 4-7 15" fill="none" stroke="#15212b" stroke-width="2.4" stroke-linejoin="bevel"/></svg><span style="position:relative;top:3px">Line</span></div>
<h1>11 claims<br>filed.<br>4 checked.<br>All green.</h1><div class="f">Traced with Sentry Agent Tracing</div></div>
<div class="r"><div><small>What the agent filed about ${esc(past.repo)} (submit_brief span)</small><pre>${past.filed.map(([k, n, odd]) => (odd ? `<mark>${esc(k[0])}</mark>${esc(k.slice(1))}` : ` ${esc(k)}`) + `<i>${esc(n)}</i>`).join('\n')}</pre></div>
<div><small>What the check counted (verify citations span)</small><dl>${past.counts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div></div></div>`;

// The preview is the same layout as the cover, taller, drawn at 1.2 to make 1200x630.
for (const [name, html, height, scale] of [['post', post, 420, 1], ['og', page(525, 4), 525, 1.2]]) {
  writeFileSync(`${out}/${name}.html`, html);
  console.log(name, 1000, height, scale);
}
