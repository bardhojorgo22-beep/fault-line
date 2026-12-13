// "Load demo data": creates the SYNTHETIC demo company as real Jira issues (and optional Confluence pages),
// step by step. Who may do it is checked AS THE USER (they must be allowed to create work items in the chosen
// project); the writes themselves run as the app (so no extra per-user consent is needed, and the app account,
// which the scan never counts as a knowledge holder, is the reporter).
// Never runs on its own: only the confirmed UI action starts it. "Remove demo data" deletes exactly what this
// created, and only items that still carry the synthetic label / marker.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { generateDemoCompany, seedPlan, ORG_NAME, SYN_LABEL, SYN_PROP } from './engine/index.js';
import { getSettings } from './service.js';

const JOB = 'seed:job';
const PER_STEP = { issues: 30, links: 24, status: 24, docs: 6, remove: 30 };
export class SeedError extends Error {}

async function call(product, path, { method = 'GET', body, as = 'app' } = {}) {
  const u = as === 'user' ? api.asUser() : api.asApp();
  const opts = { method, headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) };
  const res = product === 'jira' ? await u.requestJira(path, opts) : await u.requestConfluence(path, opts);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { ok: res.ok, status: res.status, json, text: text.slice(0, 400) };
}
const today = () => new Date().toISOString().slice(0, 10);
const planFor = job => seedPlan(generateDemoCompany(), { today: job.today });
const adf = paragraphs => ({ type: 'doc', version: 1, content: paragraphs.map(t => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });

/** What the confirmation panel shows: the targets the user may pick, and exactly what will be created. */
export async function seedOptions() {
  const job = await kvs.get(JOB);
  const projects = await creatableProjects();
  let spaces = { ok: false, json: null };
  try { spaces = await call('confluence', route`/wiki/api/v2/spaces?limit=50&type=global&status=current`, { as: 'user' }); } catch (e) { if (e?.name === 'NEEDS_AUTHENTICATION_ERR') throw e; /* no Confluence */ }
  const plan = seedPlan(generateDemoCompany(), { today: today() });
  return {
    org: ORG_NAME,
    job: job ? publicJob(job) : null,
    projects,
    spaces: (spaces.json?.results || []).map(s => ({ id: s.id, key: s.key, name: s.name })),
    counts: { issues: plan.issues.length, links: plan.links.length, pages: plan.docs.length, fictionalPeople: new Set(plan.issues.flatMap(i => i.property.contributors.map(c => c.id))).size },
    label: SYN_LABEL,
  };
}

// Only projects the signed-in user may create work items in (`action=create`, read AS THE USER), all pages of them.
const MAX_PROJECTS = 500;
async function creatableProjects() {
  const out = [];
  for (let startAt = 0; startAt < MAX_PROJECTS; startAt += 50) {
    const r = await call('jira', route`/rest/api/3/project/search?action=create&maxResults=50&startAt=${startAt}&orderBy=name`, { as: 'user' });
    if (!r.ok) throw new SeedError(`Could not list your projects (${r.status}).`);
    const vals = r.json?.values || [];
    out.push(...vals.map(p => ({ id: p.id, key: p.key, name: p.name, style: p.style })));
    if (r.json?.isLast !== false || !vals.length) break;
  }
  return out;
}

// Second, explicit check at start time: the user holds CREATE_ISSUES in exactly this project.
async function userCanCreateIn(projectKey) {
  const r = await call('jira', route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=CREATE_ISSUES`, { as: 'user' });
  return !!(r.ok && r.json?.permissions?.CREATE_ISSUES?.havePermission);
}

function publicJob(j) {
  const plan = planFor(j);
  return {
    org: j.org || null, projectName: j.projectName || null,
    status: j.status, phase: j.phase, projectKey: j.projectKey, spaceKey: j.spaceKey || null, startedAt: j.startedAt, finishedAt: j.finishedAt || null,
    progress: {
      issues: { done: Object.keys(j.created).length, total: plan.issues.length },
      links: { done: j.linksDone, total: plan.links.length },
      status: { done: j.statusDone, total: plan.issues.filter(i => i.status !== 'todo').length },
      pages: { done: Object.keys(j.pages).length, total: j.spaceId ? plan.docs.length : 0 },
      removed: j.removed || 0, removedItems: j.removedItems || 0, removedPages: j.removedPages || 0,
    },
    warnings: j.warnings.slice(-8), error: j.error || null,
  };
}

/** Start: requires the explicit confirmation flag AND the counts the user was shown. */
export async function seedStart({ projectKey, spaceId, confirm, expectIssues }, accountId) {
  if (confirm !== true) throw new SeedError('Nothing was created: the confirmation is missing.');
  const existing = await kvs.get(JOB);
  if (existing && existing.status !== 'removed') throw new SeedError(`Demo data was already loaded in ${existing.projectKey} (${existing.status}). Remove it first.`);
  const plan = seedPlan(generateDemoCompany(), { today: today() });
  if (expectIssues !== plan.issues.length) throw new SeedError('The confirmation does not match what would be created. Reload the page and try again.');
  if (!projectKey) throw new SeedError('Nothing was created: choose a project first.');
  const opts = await seedOptions();
  const project = opts.projects.find(p => p.key === projectKey);
  if (!project || !(await userCanCreateIn(project.key))) throw new SeedError('You cannot create work items in that project (or it does not exist). Pick another one.');
  const space = spaceId ? opts.spaces.find(s => s.id === String(spaceId)) : null;
  if (spaceId && !space) throw new SeedError('That Confluence space was not found. Pick another one, or none.');
  const types = await call('jira', route`/rest/api/3/issue/createmeta/${project.key}/issuetypes?maxResults=50`);
  const list = types.json?.issueTypes || types.json?.values || [];
  const type = list.find(t => !t.subtask && /^task$/i.test(t.name)) || list.find(t => !t.subtask && t.hierarchyLevel === 0) || list.find(t => !t.subtask);
  if (!type) throw new SeedError(`No usable work type found in ${project.key} (${types.status}).`);
  const pr = await call('jira', route`/rest/api/3/priority/search?maxResults=50`);
  const priorityIds = Object.fromEntries((pr.json?.values || []).map(p => [p.name, p.id]));
  const job = {
    status: 'running', phase: 'issues', today: today(), startedBy: accountId || null, startedAt: new Date().toISOString(),
    org: ORG_NAME, projectKey: project.key, projectId: project.id, projectName: project.name, issueTypeId: type.id, spaceId: space?.id || null, spaceKey: space?.key || null,
    priorityIds, dropFields: [], created: {}, linksDone: 0, linkSwap: null, statusDone: 0, pages: {}, parentPageId: null, warnings: [],
  };
  await kvs.set(JOB, job);
  return publicJob(job);
}

/** One bounded step (well under the 25 s resolver limit). The page calls this until status is done. */
export async function seedStep() {
  const job = await kvs.get(JOB);
  if (!job) throw new SeedError('No demo data job.');
  if (job.status !== 'running' && job.status !== 'removing') return publicJob(job);
  if (job.inFlight && Date.now() - job.inFlight < 30000) return publicJob(job); // another tab is stepping
  job.inFlight = Date.now();
  await kvs.set(JOB, job);
  try {
    if (job.status === 'removing') await removeStep(job);
    else if (job.phase === 'issues') await issuesStep(job);
    else if (job.phase === 'links') await linksStep(job);
    else if (job.phase === 'status') await statusStep(job);
    else if (job.phase === 'docs') await docsStep(job);
  } catch (e) {
    if (e?.name === 'NEEDS_AUTHENTICATION_ERR') { delete job.inFlight; await kvs.set(JOB, job); throw e; }
    job.status = 'failed';
    job.error = String(e.message || e).slice(0, 300);
  }
  delete job.inFlight;
  await kvs.set(JOB, job);
  return publicJob(job);
}

async function issuesStep(job) {
  const plan = planFor(job);
  const todo = plan.issues.filter(i => !job.created[i.ref]).slice(0, PER_STEP.issues);
  if (!todo.length) { job.phase = 'links'; return; }
  const body = drop => ({
    issueUpdates: todo.map(i => {
      const fields = {
        project: { id: job.projectId }, issuetype: { id: job.issueTypeId }, summary: i.summary,
        description: adf(i.description), labels: i.labels,
        ...(i.duedate ? { duedate: i.duedate } : {}),
        ...(job.priorityIds[i.priority] ? { priority: { id: job.priorityIds[i.priority] } } : {}),
      };
      for (const f of drop) delete fields[f];
      return { fields, properties: [{ key: SYN_PROP, value: i.property }] };
    }),
  });
  let res = await call('jira', route`/rest/api/3/issue/bulk`, { method: 'POST', body: body(job.dropFields) });
  const badFields = new Set();
  for (const e of res.json?.errors || []) for (const f of Object.keys(e.elementErrors?.errors || {})) badFields.add(f);
  const droppable = [...badFields].filter(f => ['priority', 'duedate', 'labels', 'description'].includes(f) && !job.dropFields.includes(f));
  if (droppable.length && !(res.json?.issues || []).length) {
    // The project's create screen lacks these fields: retry without them (the property still carries the values).
    job.dropFields.push(...droppable);
    job.warnings.push(`The project does not accept ${droppable.join(', ')} on create; the simulated values are kept in the issue property.`);
    res = await call('jira', route`/rest/api/3/issue/bulk`, { method: 'POST', body: body(job.dropFields) });
  }
  if (job.dropFields.includes('labels')) throw new SeedError('This project does not accept labels, so demo data could not be marked as synthetic. Nothing more was created; pick another project.');
  const made = res.json?.issues || [];
  made.forEach((m, n) => { job.created[todo[n].ref] = { id: m.id, key: m.key }; });
  if (!made.length) throw new SeedError(`Jira did not create the issues (${res.status}): ${JSON.stringify(res.json?.errors?.[0]?.elementErrors || res.text).slice(0, 220)}`);
  if (made.length < todo.length) job.warnings.push(`${todo.length - made.length} issue(s) in one batch were not created.`);
}

async function linksStep(job) {
  const plan = planFor(job);
  const batch = plan.links.slice(job.linksDone, job.linksDone + PER_STEP.links);
  if (!batch.length) { job.phase = 'status'; return; }
  const k = ref => job.created[ref]?.key;
  const mk = (l, swap) => {
    const [a, b] = [k(l.from), k(l.to)];
    if (!a || !b) return Promise.resolve({ ok: true, skipped: true });
    const name = l.type === 'blocks' ? 'Blocks' : 'Relates';
    return call('jira', route`/rest/api/3/issueLink`, { method: 'POST', body: { type: { name }, ...(swap ? { inwardIssue: { key: a }, outwardIssue: { key: b } } : { outwardIssue: { key: a }, inwardIssue: { key: b } }) } });
  };
  let start = 0;
  if (job.linkSwap === null) {
    // Calibrate the direction once: create the first "blocks" link, read it back, fix it if reversed.
    const first = batch.find(l => l.type === 'blocks' && k(l.from) && k(l.to));
    if (first) {
      await mk(first, false);
      const got = await call('jira', route`/rest/api/3/issue/${k(first.from)}?fields=issuelinks`);
      const link = (got.json?.fields?.issuelinks || []).find(x => x.type?.name === 'Blocks' && (x.outwardIssue?.key === k(first.to) || x.inwardIssue?.key === k(first.to)));
      if (!link) throw new SeedError('Could not read back the first dependency link.');
      job.linkSwap = !(link.outwardIssue?.key === k(first.to)); // outwardIssue on the blocker = "blocks" it
      if (job.linkSwap) { await call('jira', route`/rest/api/3/issueLink/${link.id}`, { method: 'DELETE' }); await mk(first, true); }
      job.warnings.push(`Link direction checked on ${k(first.from)} -> ${k(first.to)}: ${job.linkSwap ? 'reversed and fixed' : 'as expected'}.`);
      batch.splice(batch.indexOf(first), 1);
      start = 1;
    }
  }
  const results = [];
  for (let i = 0; i < batch.length; i += 6) results.push(...(await Promise.all(batch.slice(i, i + 6).map(l => mk(l, job.linkSwap)))));
  const failed = results.filter(r => !r.ok);
  if (failed.length) job.warnings.push(`${failed.length} link(s) failed (${failed[0].status}).`);
  job.linksDone += batch.length + start;
}

async function statusStep(job) {
  const plan = planFor(job);
  const moving = plan.issues.filter(i => i.status !== 'todo' && job.created[i.ref]);
  const batch = moving.slice(job.statusDone, job.statusDone + PER_STEP.status);
  if (!batch.length) { job.phase = job.spaceId ? 'docs' : 'done'; if (!job.spaceId) finish(job); return; }
  let missed = 0;
  await Promise.all(batch.map(async i => {
    const want = i.status === 'done' ? 'done' : 'indeterminate';
    const tr = await call('jira', route`/rest/api/3/issue/${job.created[i.ref].id}/transitions`);
    const t = (tr.json?.transitions || []).find(x => x.to?.statusCategory?.key === want);
    if (!t) { missed++; return; }
    const r = await call('jira', route`/rest/api/3/issue/${job.created[i.ref].id}/transitions`, { method: 'POST', body: { transition: { id: t.id } } });
    if (!r.ok) missed++;
  }));
  if (missed) job.warnings.push(`${missed} issue(s) could not be moved to their simulated status in this workflow; Fault Line uses the simulated status from the issue property.`);
  job.statusDone += batch.length;
}

async function docsStep(job) {
  const plan = planFor(job);
  const { siteUrl } = await getSettings();
  if (!job.parentPageId) {
    const r = await call('confluence', route`/wiki/api/v2/pages`, { method: 'POST', body: { spaceId: job.spaceId, status: 'current', title: `${ORG_NAME} demo pages (synthetic)`, body: { representation: 'storage', value: `<p><strong>SYNTHETIC demo data</strong> created by Fault Line for the fictional software company ${ORG_NAME}. Nothing here is real. Remove it with "Remove demo data" on the Fault Line page.</p>` } } });
    if (!r.ok) { job.warnings.push(`Confluence pages were skipped: could not create the parent page (${r.status}).`); job.phase = 'done'; finish(job); return; }
    job.parentPageId = r.json.id;
    await call('confluence', route`/wiki/api/v2/pages/${r.json.id}/properties`, { method: 'POST', body: { key: SYN_PROP, value: { v: 1, org: ORG_NAME, parent: true, contributors: [] } } });
    return;
  }
  const batch = plan.docs.filter(d => !job.pages[d.ref]).slice(0, PER_STEP.docs);
  if (!batch.length) { job.phase = 'done'; finish(job); return; }
  for (const d of batch) {
    const r = await call('confluence', route`/wiki/api/v2/pages`, { method: 'POST', body: { spaceId: job.spaceId, parentId: job.parentPageId, status: 'current', title: d.title, body: { representation: 'storage', value: d.body } } });
    if (!r.ok) { job.warnings.push(`Page "${d.title}" was not created (${r.status}).`); job.pages[d.ref] = 'failed'; continue; }
    job.pages[d.ref] = r.json.id;
    await call('confluence', route`/wiki/api/v2/pages/${r.json.id}/properties`, { method: 'POST', body: { key: SYN_PROP, value: d.property } });
    const url = `${siteUrl || ''}/wiki/spaces/${job.spaceKey}/pages/${r.json.id}`;
    await Promise.all(d.links.filter(ref => job.created[ref]).map(ref =>
      call('jira', route`/rest/api/3/issue/${job.created[ref].key}/remotelink`, { method: 'POST', body: { object: { url, title: d.title } } })));
  }
}

function finish(job) { job.status = 'done'; job.finishedAt = new Date().toISOString(); }

/** Start removal: deletes ONLY what this job created that still carries the synthetic label / marker. */
export async function seedRemoveStart({ confirm }) {
  if (confirm !== true) throw new SeedError('Nothing was removed: the confirmation is missing.');
  const job = await kvs.get(JOB);
  if (!job || job.status === 'removed') throw new SeedError('There is no demo data to remove.');
  // Seed-time notes ("Link direction checked …") do not belong in the removal result.
  job.status = 'removing'; job.removed = 0; job.removedItems = 0; job.removedPages = 0; job.warnings = []; job.error = null;
  await kvs.set(JOB, job);
  return publicJob(job);
}

async function removeStep(job) {
  const left = Object.entries(job.created).slice(0, PER_STEP.remove);
  if (left.length) {
    const keys = left.map(([, v]) => v.key);
    const jql = `key in (${keys.join(',')}) AND labels = "${SYN_LABEL}"`;
    const found = await call('jira', route`/rest/api/3/search/jql?jql=${jql}&fields=labels&maxResults=100`);
    if (!found.ok) throw new SeedError(`Could not check the demo issues before deleting (${found.status}).`);
    const ok = new Set((found.json?.issues || []).filter(i => (i.fields?.labels || []).includes(SYN_LABEL)).map(i => i.key));
    for (let i = 0; i < left.length; i += 6) {
      await Promise.all(left.slice(i, i + 6).map(async ([ref, v]) => {
        if (ok.has(v.key)) {
          const r = await call('jira', route`/rest/api/3/issue/${v.id}?deleteSubtasks=false`, { method: 'DELETE' });
          if (!r.ok && r.status !== 404) {
            // Retried on the next step (a 403 can be temporary); after 3 refusals the item is left and reported.
            v.tries = (v.tries || 0) + 1;
            if (v.tries < 3) return;
            job.warnings.push(`${v.key} was not deleted (${r.status}).`);
          } else {
            job.removed++; job.removedItems = (job.removedItems || 0) + 1;
          }
        } else job.warnings.push(`${v.key} was left alone: it no longer carries the synthetic label.`);
        delete job.created[ref];
      }));
    }
    return;
  }
  const pages = [...Object.entries(job.pages).filter(([, id]) => id !== 'failed'), ...(job.parentPageId ? [['parent', job.parentPageId]] : [])].slice(0, PER_STEP.remove);
  if (pages.length) {
    for (const [ref, id] of pages) {
      const p = await call('confluence', route`/wiki/api/v2/pages/${id}/properties?key=${SYN_PROP}`);
      if ((p.json?.results || [])[0]?.value?.org) {
        // Moves the page to the space's trash (recoverable), not a purge.
        const r = await call('confluence', route`/wiki/api/v2/pages/${id}`, { method: 'DELETE' });
        if (!r.ok && r.status !== 404) job.warnings.push(`Page ${id} was not removed (${r.status}).`); else { job.removed++; job.removedPages = (job.removedPages || 0) + 1; }
      } else if (p.status !== 404) job.warnings.push(`Page ${id} was left alone: its synthetic marker is missing.`);
      if (ref === 'parent') job.parentPageId = null; else delete job.pages[ref];
    }
    return;
  }
  job.status = 'removed';
  job.finishedAt = new Date().toISOString();
}
