// Production 2.4.0 text fixes (agent judge test, 2026-12-13): real data is never called fictional, every agent answer
// names its dataset, and the agent's instructions cover writes, releases, pronouns and off-topic requests.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateDemoCompany, SITE_MIXED_NOTE, SITE_MIXED_SHORT } from '../engine/index.js';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const graph = generateDemoCompany();
let served = { dataset: 'demo', graph, notes: [] };
mock.module(new URL('../service.js', import.meta.url).href, {
  namedExports: { loadGraph: async () => served, UserFacingError: class extends Error {} },
});
mock.module(new URL('../graphwrite.js', import.meta.url).href, { namedExports: { publishFindings: async () => ({}) } });
const { findFragileSpotsAction, simulateOutageAction, whoCanCoverAction, DATASET_LINE, ACT_LINE } = await import('../actions.js');

const SOURCES = ['../service.js', '../actions.js', '../engine/adapter.js', '../engine/org.js', '../../static/app/src/main.js', '../../static/app/index.html', '../../manifest.yml', '../../../README.md'];

test('no text calls the people of real data fictional (the old wordings are gone everywhere)', () => {
  for (const p of SOURCES) {
    const s = read(p);
    assert.ok(!s.includes('the people named in them are fictional'), `${p}: old agent note`);
    assert.ok(!s.includes('demo issues (fictional people)'), `${p}: old banner`);
  }
});

test('the mixed-site note says the data is real and only the labelled demo items are fictional', () => {
  assert.match(SITE_MIXED_NOTE, /^This site's data is real\./);
  assert.match(SITE_MIXED_NOTE, /only those items and the simulated people on them are fictional; everyone and everything else is real/);
  assert.match(SITE_MIXED_NOTE, /fault-line-synthetic/);
  // The agent note, the scan label and the page banner all use this one sentence.
  assert.match(read('../service.js'), /notes\.push\(SITE_MIXED_NOTE\)/);
  assert.match(read('../engine/adapter.js'), /Live data from this site \(read-only\)\. \$\{SITE_MIXED_NOTE\}/);
  // Banner: the short form right after "real data" (so one line never cuts it), the full sentence as its tooltip.
  assert.match(read('../../static/app/src/main.js'), /This site: <b>real data<\/b>\$\{S\.graph\.meta\?\.syntheticItems \? ` · <span title="\$\{esc\(SITE_MIXED_NOTE\)\}">\$\{esc\(SITE_MIXED_SHORT\)\}<\/span>`/);
  assert.match(SITE_MIXED_SHORT, /only those and their people are fictional\.$/);
  assert.ok(SITE_MIXED_SHORT.length <= 110, `short form is ${SITE_MIXED_SHORT.length} chars`);
});

test('the demo company still says SYNTHETIC clearly (page and agent)', async () => {
  served = { dataset: 'demo', graph, notes: [] };
  const out = await findFragileSpotsAction({ dataset: 'demo' }, {});
  assert.ok(out.text.startsWith(`${DATASET_LINE.demo}\nSYNTHETIC demo data`), out.text.slice(0, 200));
  assert.match(read('../../static/app/src/main.js'), /<b>SYNTHETIC<\/b> demo data: \$\{esc\(ORG_NAME\)\}, a fictional software company\. Every person and item is invented\./);
});

test('every agent answer opens with the dataset it used and how to switch', async () => {
  served = { dataset: 'demo', graph, notes: [] };
  const demo = await simulateOutageAction({ target: 'Priya Raman' }, {});
  assert.ok(!demo.error, demo.error);
  assert.equal(demo.text.split('\n')[0], DATASET_LINE.demo);
  assert.match(DATASET_LINE.demo, /^Dataset: the demo company .*SYNTHETIC.*say "this site"/);
  served = { dataset: 'site', graph, notes: [SITE_MIXED_NOTE] };
  const site = await findFragileSpotsAction({}, {});
  assert.equal(site.text.split('\n')[0], DATASET_LINE.site);
  assert.match(DATASET_LINE.site, /^Dataset: this site \(real data, read-only snapshot\)\..*say "demo company"/);
  assert.ok(site.text.split('\n')[1].startsWith('Real data from this site'));
  assert.ok(site.text.includes(`Note: ${SITE_MIXED_NOTE}`));
});

test('agent instructions: dataset left empty for "my team", writes stated, no releases, pronouns, off-topic', () => {
  const m = read('../../manifest.yml');
  assert.match(m, /Words like "my team", "we", "our" or "us" do NOT name a dataset/);
  assert.match(m, /Start your answer with that "Dataset:" line word for word/);
  assert.equal((m.match(/description: Leave EMPTY unless the user names a dataset in so many words\./g) || []).length, 4, 'all four read actions');
  assert.match(m, /Never call real people or real items fictional or synthetic\./);
  assert.match(m, /What Fault Line can write: .*handover tasks.*publish-findings.*Both only after the user confirms\. Never say you are read-only\./);
  assert.match(m, /Fault Line has no release or version data\..*"\[PLAT-1\]", is part of the title, not a project or a release\./);
  assert.match(m, /Refer to people by name or "they"; never guess anyone's pronouns\. This includes the fictional demo people: never write he, she, his, him or her about anyone\./);
  assert.match(m, /When asked to fix or act on a risk, name both writes and how to start them\./);
  assert.match(m, /decline in one sentence and offer one Fault Line question instead\./);
});

test('header tagline says work, not releases (the app reads no releases or versions)', () => {
  const html = read('../../static/app/index.html');
  assert.match(html, /<span class="tagline">See which work depends on one person, before they're out\.<\/span>/);
  assert.ok(!/releases/i.test(html));
  // The scan reads no Jira releases: no fixVersions field and no project versions endpoint.
  // (Confluence page /versions are read, but only for who edited a page.)
  const scan = read('../scanstep.js') + read('../engine/adapter.js');
  assert.ok(!/fixVersions|project\/[^`]*\/versions|\/rest\/api\/3\/version/.test(scan));
});

test('"can you fix it?": the outage and backup answers name what Fault Line can write', async () => {
  assert.match(ACT_LINE, /Heal, then Suggest handovers, creates unassigned handover tasks after you confirm/);
  assert.match(ACT_LINE, /publish these findings to the Teamwork Graph, after you confirm/);
  assert.ok(!/read-only/i.test(ACT_LINE));
  served = { dataset: 'demo', graph, notes: [] };
  const sim = await simulateOutageAction({ target: 'Priya Raman' }, {});
  const cover = await whoCanCoverAction({ target: 'Priya Raman' }, {});
  for (const out of [sim, cover]) { assert.ok(!out.error, out.error); assert.ok(out.text.includes(ACT_LINE)); }
});

test('no dialog claims nobody is notified (the code does not turn Jira notifications off)', () => {
  for (const p of ['../../static/app/src/seed.js', '../../static/app/src/heal.js']) {
    const s = read(p);
    assert.ok(!/notified/.test(s), p);
    assert.match(s, /Nobody is assigned/);
  }
});
