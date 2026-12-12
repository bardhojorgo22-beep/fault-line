// Healing loop (stretch): after a person APPROVES specific handovers in the page, create one Jira task per handover.
// Rules:
//  - only on "This site" data, only for work items the caller can see, and only for handovers the engine itself proposes
//    for that person on the caller's view (recomputed here; the page cannot ask for anything else);
//  - the caller must have CREATE_ISSUES in that work item's project (checked as the user); the write is done as the app;
//  - nobody is assigned or @mentioned (no notifications to people who did not ask); the backup is named in the text;
//  - every task carries the label fault-line-healing (and fault-line-synthetic when the work item is synthetic),
//    is linked "relates to" the work item, and is recorded so "Remove handover tasks" can delete exactly these.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { healingPlan, SYN_LABEL } from './engine/index.js';
import { loadGraph } from './service.js';

export const HEAL_LABEL = 'fault-line-healing';
const MAX = 12;
const LOG = 'heal:created';
export class HealError extends Error {}

async function call(path, { method = 'GET', body, as = 'app' } = {}) {
  const u = as === 'user' ? api.asUser() : api.asApp();
  const res = await u.requestJira(path, { method, headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { ok: res.ok, status: res.status, json, text: text.slice(0, 300) };
}
const para = t => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });

export async function healCreate({ personId, handovers, confirm }, accountId) {
  if (confirm !== true) throw new HealError('Not confirmed.');
  if (!accountId) throw new HealError('No signed-in user.');
  const list = (Array.isArray(handovers) ? handovers : []).slice(0, MAX);
  if (!list.length) throw new HealError('No handovers selected.');
  const { graph } = await loadGraph('site', { accountId });
  const plan = healingPlan(graph, personId);
  const proposed = new Map(plan.items.filter(i => i.backup && i.kind === 'work').map(i => [i.id, i]));
  const work = new Map(graph.workItems.map(w => [w.id, w]));
  const results = [];
  const canCreate = new Map();
  for (const { itemId, backupId } of list) {
    const it = proposed.get(itemId);
    if (!it || it.backup.personId !== backupId) { results.push({ itemId, ok: false, error: 'not a proposed handover' }); continue; }
    const w = work.get(itemId);
    const issueId = itemId.replace(/^w-/, '');
    const project = w.project;
    if (!canCreate.has(project)) {
      const p = await call(route`/rest/api/3/mypermissions?projectKey=${project}&permissions=CREATE_ISSUES`, { as: 'user' });
      canCreate.set(project, !!p.json?.permissions?.CREATE_ISSUES?.havePermission);
    }
    if (!canCreate.get(project)) { results.push({ itemId, key: w.key, ok: false, error: `you cannot create work items in ${project}` }); continue; }
    const types = (await call(route`/rest/api/3/project/${project}`)).json?.issueTypes || [];
    const type = types.find(t => !t.subtask && /^task$/i.test(t.name)) || types.find(t => !t.subtask);
    if (!type) { results.push({ itemId, key: w.key, ok: false, error: 'no usable work type' }); continue; }
    const fields = {
      project: { key: project }, issuetype: { id: type.id },
      summary: `Handover: ${w.key} from ${plan.name} to ${it.backup.name}`.slice(0, 250),
      labels: [HEAL_LABEL, ...(w.synthetic ? [SYN_LABEL] : [])],
      description: { type: 'doc', version: 1, content: [
        para(`Fault Line found that only ${plan.name} holds the knowledge for ${w.key} "${w.title}".`),
        para(`Proposed backup: ${it.backup.name}, who works on related items (${it.backup.via.slice(0, 3).map(v => work.get(v)?.key || v).join(', ')}).`),
        para('Suggested handover: a short walkthrough, notes on the work item, and the backup reviewing the next change.'),
        para('This is a HEURISTIC suggestion, approved in Fault Line by the person who created this task. Nobody was assigned automatically.'),
        ...(w.synthetic ? [para('The work item is SYNTHETIC demo data; the people named are fictional.')] : []),
      ] },
    };
    const c = await call(route`/rest/api/3/issue`, { method: 'POST', body: { fields } });
    if (!c.ok) { results.push({ itemId, key: w.key, ok: false, error: `create failed (${c.status})` }); continue; }
    const l = await call(route`/rest/api/3/issueLink`, { method: 'POST', body: { type: { name: 'Relates' }, inwardIssue: { key: c.json.key }, outwardIssue: { id: issueId } } });
    results.push({ itemId, key: w.key, ok: true, created: c.json.key, linked: l.ok });
  }
  const log = (await kvs.get(LOG)) || [];
  const created = results.filter(r => r.ok).map(r => r.created);
  if (created.length) await kvs.set(LOG, [...log, ...created].slice(-500));
  return { results, created: created.length };
}

/** Delete only tasks this app recorded as created AND that still carry the healing label. */
export async function healRemove({ confirm }) {
  if (confirm !== true) throw new HealError('Not confirmed.');
  const log = (await kvs.get(LOG)) || [];
  if (!log.length) return { deleted: 0, kept: 0 };
  const deleted = [], kept = [], gone = [];
  for (const k of log.slice(0, 40)) { // at most 40 per call (resolver time limit); call again for more
    const r = await call(route`/rest/api/3/issue/${k}?fields=labels`);
    if (r.status === 404) { gone.push(k); continue; }
    if (!r.ok || !(r.json?.fields?.labels || []).includes(HEAL_LABEL)) { kept.push(k); continue; } // label removed by a person: keep it
    const d = await call(route`/rest/api/3/issue/${k}`, { method: 'DELETE' });
    (d.ok ? deleted : kept).push(k);
  }
  await kvs.set(LOG, [...kept, ...log.slice(40)]);
  return { deleted: deleted.length, kept: kept.length, alreadyGone: gone.length, remaining: Math.max(0, log.length - 40) };
}

export async function healCount() { return { created: ((await kvs.get(LOG)) || []).length }; }
