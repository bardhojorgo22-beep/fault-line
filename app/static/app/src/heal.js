// Healing loop (stretch): suggest backups for what one person holds alone, show the modelled before/after,
// and create handover tasks in Jira only after the user ticks them and confirms the exact list.
import { invoke } from '@forge/bridge';
import { healingPlan, healingImpact } from '../../../src/engine/index.js';
import { S, esc, modal, closeModal } from './main.js';

export function renderHeal(el, personId) {
  let plan;
  try { plan = healingPlan(S.graph, personId); } catch (e) { el.innerHTML = `<p class="note">${esc(e.message)}</p>`; return; }
  if (!plan.items.length) { el.innerHTML = '<p class="small">This person holds no critical item alone. Nothing to hand over.</p>'; return; }
  const chosen = new Set(plan.items.filter(i => i.backup).map(i => i.id));
  const draw = () => {
    const asg = plan.items.filter(i => chosen.has(i.id)).map(i => ({ itemId: i.id, backupId: i.backup.personId }));
    const t0 = performance.now();
    const r = healingImpact(S.graph, personId, asg);
    const ms = Math.round(performance.now() - t0);
    const d = (a, b) => (a === b ? `${a}` : `${a} → <b>${b}</b>`);
    const works = asg.filter(a => S.idx.work.get(a.itemId));
    el.innerHTML = `
      <p class="small">${esc(plan.name)} alone holds ${plan.soleItems} critical item(s). The top ${plan.items.length} are below, each with the person most likely to cover it (they work on related items). Untick what you don't want.</p>
      <ul class="list">${plan.items.map(i => `<li class="nohover"><label class="n"><input type="checkbox" data-heal="${esc(i.id)}" ${chosen.has(i.id) ? 'checked' : ''} ${i.backup ? '' : 'disabled'}> ${esc(i.key || '')} ${esc(i.title)}</label><span class="pill">${i.backup ? `→ ${esc(i.backup.name)}` : 'no backup found'}</span></li>`).join('')}</ul>
      <div class="tiles mt">
        <div class="tile"><div class="v">${d(r.before.resilience, r.after.resilience)}</div><div class="small">resilience</div></div>
        <div class="tile stalled"><div class="v">${d(r.before.stalled, r.after.stalled)}</div><div class="small">stalled if out</div></div>
        <div class="tile risk"><div class="v">${d(r.before.atRisk, r.after.atRisk)}</div><div class="small">miss a due date</div></div>
      </div>
      <p class="small">Scenario impact ${d(r.before.impactScore, r.after.impactScore)}/100 with ${asg.length} handover(s). <b>HEURISTIC</b>: a handover is modelled as the backup gaining ${S.result?.meta?.config?.handoverWeight ?? 3} points of contribution on the item. Computed in ${ms} ms in your browser.</p>
      <div class="row">${S.dataset === 'site'
        ? `<button id="healGo" ${works.length ? '' : 'disabled'}>Create ${works.length} handover task(s)…</button>`
        : '<span class="small">Demo company: a preview only. On "This site", you can create these as Jira tasks after confirming.</span>'}</div>`;
    el.querySelectorAll('[data-heal]').forEach(cb => { cb.onchange = () => { cb.checked ? chosen.add(cb.dataset.heal) : chosen.delete(cb.dataset.heal); draw(); }; });
    if (el.querySelector('#healGo')) el.querySelector('#healGo').onclick = () => confirmCreate(plan, works);
  };
  draw();
}

function confirmCreate(plan, asg) {
  const byId = new Map(plan.items.map(i => [i.id, i]));
  const card = modal(`<h2>Create ${asg.length} handover task(s)?</h2>
    <p class="small">Fault Line will create these work items in the same project as each item, labelled <b>fault-line-healing</b> and linked "relates to" the item. Nobody is assigned or notified; the backup is named in the text. You can remove exactly these tasks later.</p>
    <ul class="list">${asg.map(a => { const i = byId.get(a.itemId); return `<li class="nohover"><span class="n">Handover: ${esc(i.key || '')} from ${esc(plan.name)} to ${esc(i.backup.name)}</span></li>`; }).join('')}</ul>
    <div class="row mt"><button id="ok">Create ${asg.length} task(s)</button><button id="cancel">Cancel</button></div><div id="out" class="small mt"></div>`);
  card.querySelector('#cancel').onclick = closeModal;
  card.querySelector('#ok').onclick = async () => {
    card.querySelector('#ok').disabled = true; card.querySelector('#ok').textContent = 'Creating…';
    const r = await invoke('healCreate', { personId: plan.personId, handovers: asg, confirm: true }).catch(e => ({ ok: false, error: String(e) }));
    const out = card.querySelector('#out');
    if (!r.ok) { out.textContent = `Failed: ${r.error}`; card.querySelector('#ok').textContent = 'Failed'; return; }
    out.innerHTML = `Created ${r.created} of ${asg.length}.<br>${r.results.map(x => esc(x.ok ? `${x.key}: created ${x.created}${x.linked ? ' (linked)' : ' (link failed)'}` : `${x.key || x.itemId}: not created, ${x.error}`)).join('<br>')}`;
    card.querySelector('#ok').textContent = 'Done';
    card.querySelector('#cancel').textContent = 'Close';
  };
}

export async function openHealRemove() {
  const c = await invoke('healCount').catch(() => null);
  const n = c?.created || 0;
  const card = modal(`<h2>Handover tasks</h2><p class="small">${n} handover task(s) created by Fault Line on this site are recorded. Removing deletes only those that still carry the label <b>fault-line-healing</b> (at most 40 per press).</p>
    <div class="row mt"><button id="rm" ${n ? '' : 'disabled'}>Remove handover tasks</button><button id="cancel">Close</button></div><div id="out" class="small mt"></div>`);
  card.querySelector('#cancel').onclick = closeModal;
  card.querySelector('#rm').onclick = async () => {
    card.querySelector('#rm').disabled = true;
    const r = await invoke('healRemove', { confirm: true }).catch(e => ({ ok: false, error: String(e) }));
    card.querySelector('#out').textContent = r.ok ? `Deleted ${r.deleted}; kept ${r.kept} (label removed by someone, or not deletable); already gone ${r.alreadyGone}; still to do ${r.remaining}.` : `Failed: ${r.error}`;
  };
}
