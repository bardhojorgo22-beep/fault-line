// "Demo data…": explicit, confirmed creation (and removal) of the SYNTHETIC demo company as real work items.
// Nothing is created until the user presses the confirm button showing the exact counts.
import { invoke } from '@forge/bridge';
import { modal, closeModal, esc, scan, load, S } from './main.js';

const bar = (label, p) => `<div class="small">${esc(label)}: ${p.done} / ${p.total}</div><div class="bar"><i class="w${Math.round((p.total ? p.done / p.total : 1) * 20) * 5}"></i></div>`;

export async function openSeed() {
  modal('<h2>Demo data</h2><p class="small">Loading…</p>');
  const o = await invoke('seedOptions').catch(e => ({ ok: false, error: String(e) }));
  if (!o.ok) return modal(`<h2>Demo data</h2><p class="note">${esc(o.error)}</p><button id="x">Close</button>`).querySelector('#x').onclick = closeModal;
  const job = o.job;
  if (job && (job.status === 'running' || job.status === 'removing')) return progress(job);
  if (job && (job.status === 'done' || job.status === 'failed')) return loaded(o, job);
  return form(o);
}

function form(o) {
  const c = o.counts;
  const card = modal(`
    <h2>Load demo data</h2>
    <p>Creates the fictional software company <b>${esc(o.org)}</b> as real work items on this site, so you can try Fault Line on real Jira data.</p>
    <ul>
      <li><b>${c.issues}</b> work items and <b>${c.links}</b> dependency links, labelled <code>${esc(o.label)}</code>, created by the Fault Line app at your request (you must be allowed to create work items in the project).</li>
      <li><b>${c.fictionalPeople}</b> fictional people, stored on each work item. No accounts are created.</li>
      <li>Optional: <b>${c.pages}</b> Confluence pages under one parent page.</li>
      <li>Removal is one click, and it deletes only the items it created that still carry the label.</li>
    </ul>
    ${o.projects.length ? `
      <label for="proj">Project for the work items (an empty project is best). Only projects you can create work items in are listed.</label>
      <select id="proj"><option value="" selected>Choose a project…</option>${o.projects.map(p => `<option value="${esc(p.key)}">${esc(p.name)} (${esc(p.key)})</option>`).join('')}</select>
      <label for="space">Confluence space for the pages</label>
      <select id="space"><option value="">No pages</option>${o.spaces.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.key)})</option>`).join('')}</select>
      <p class="small">Tip: create an empty project named "${esc(o.org)} demo" first, so the demo stays separate from real work.</p>
      <div class="row"><button class="primary" id="go" disabled>Continue</button><button id="cancel">Cancel</button></div>`
    : `<p class="note">You cannot create work items in any project on this site. Create a project first (Jira → Projects → Create project, any template), then come back.</p>
       <div class="row"><button id="cancel">Close</button></div>`}`);
  card.querySelector('#cancel').onclick = closeModal;
  const go = card.querySelector('#go');
  if (!go) return;
  const proj = card.querySelector('#proj');
  proj.onchange = () => { go.disabled = !proj.value; };
  go.onclick = () => {
    const project = o.projects.find(p => p.key === proj.value);
    if (!project) return;
    const spaceId = card.querySelector('#space').value || null;
    confirmSeed(o, project, spaceId ? o.spaces.find(s => s.id === spaceId) : null);
  };
}

// Second step: says exactly where and how much, before anything is written.
function confirmSeed(o, project, space) {
  const c = o.counts;
  const card = modal(`
    <h2>Create demo data in ${esc(project.key)}?</h2>
    <p>Project: <b>${esc(project.key)}</b> · ${esc(project.name)}</p>
    <ul>
      <li><b>${c.issues}</b> new work items will be created in <b>${esc(project.key)}</b>, with <b>${c.links}</b> dependency links between them.</li>
      <li>Every item is labelled <code>${esc(o.label)}</code> and belongs to the fictional company ${esc(o.org)}. Nobody is assigned or notified.</li>
      <li>${space ? `<b>${c.pages}</b> Confluence pages in <b>${esc(space.name)}</b> (${esc(space.key)}).` : 'No Confluence pages.'}</li>
    </ul>
    <div class="row"><button class="primary" id="ok">Create ${c.issues} work items in ${esc(project.key)}</button><button id="back">Back</button></div>`);
  card.querySelector('#back').onclick = () => form(o);
  const ok = card.querySelector('#ok');
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = 'Starting…';
    const r = await invoke('seedStart', { projectKey: project.key, spaceId: space?.id || null, confirm: true, expectIssues: c.issues }).catch(e => ({ ok: false, error: String(e) }));
    if (!r.ok) { ok.disabled = false; ok.textContent = `Create ${c.issues} work items in ${project.key}`; card.insertAdjacentHTML('beforeend', `<p class="note">${esc(r.error)}</p>`); return; }
    progress(r.job);
  };
}

async function progress(job) {
  const removing = job.status === 'removing';
  const t0 = Date.now();
  for (;;) {
    const p = job.progress;
    modal(`<h2>${removing ? 'Removing demo data' : 'Creating demo data'}</h2>
      ${removing ? `<div class="small">Removed so far: ${p.removed}</div>` : `${bar('Work items', p.issues)}${bar('Dependency links', p.links)}${bar('Statuses', p.status)}${p.pages.total ? bar('Pages', p.pages) : ''}`}
      <p class="small">Keep this page open. ${Math.round((Date.now() - t0) / 1000)} s</p>
      ${job.warnings.map(w => `<p class="small">${esc(w)}</p>`).join('')}`);
    if (job.status !== 'running' && job.status !== 'removing') break;
    const r = await invoke('seedStep').catch(e => ({ ok: false, error: String(e) }));
    if (!r.ok) { job = { ...job, status: 'failed', error: r.error }; break; }
    job = r.job;
  }
  const card = modal(`<h2>${job.status === 'removed' ? 'Demo data removed' : job.status === 'done' ? 'Demo data created' : 'Stopped'}</h2>
    ${job.error ? `<p class="note">${esc(job.error)}</p>` : ''}
    ${job.status === 'done' ? `<p>${job.progress.issues.done} work items in ${esc(job.projectKey)}${job.progress.pages.done ? ` and ${job.progress.pages.done} pages in ${esc(job.spaceKey)}` : ''}. Scanning this site next, so the map shows them.</p>` : ''}
    ${job.status === 'removed' ? `<p>Deleted ${job.progress.removedItems} demo work item(s) from ${esc(job.projectKey)}${job.progress.removedPages ? ` and moved ${job.progress.removedPages} page(s) to the space trash` : ''}.</p>` : ''}
    ${job.warnings.map(w => `<p class="small">${esc(w)}</p>`).join('')}
    <div class="row"><button class="primary" id="ok">${job.status === 'done' || job.status === 'removed' ? 'Scan and show this site' : 'Close'}</button></div>`);
  card.querySelector('#ok').onclick = async () => {
    if (job.status !== 'done' && job.status !== 'removed') return closeModal();
    card.querySelector('#ok').disabled = true;
    closeModal();
    // The button says "show this site": the person asked for the switch, so it happens (a scan alone stays put).
    if ((await scan()) && S.dataset !== 'site') await load('site');
  };
}

function loaded(o, job) {
  const card = modal(`<h2>Demo data</h2>
    <p>${job.status === 'done' ? `${esc(job.org || o.org)} demo data is loaded in <b>${esc(job.projectKey)}</b>${job.projectName ? ` · ${esc(job.projectName)}` : ''} (${job.progress.issues.done} work items${job.progress.pages.done ? `, ${job.progress.pages.done} pages` : ''}).` : `The last run stopped: ${esc(job.error || '')}`}</p>
    <p>Removing it deletes the work items it created, if they still carry the label <code>${esc(o.label)}</code>, and moves its pages to the space trash. <b>Deleted work items cannot be restored.</b></p>
    <div class="row"><button class="danger" id="rm">Remove demo data</button><button id="cancel">Close</button></div>`);
  card.querySelector('#cancel').onclick = closeModal;
  card.querySelector('#rm').onclick = async () => {
    card.querySelector('#rm').disabled = true;
    const r = await invoke('seedRemove', { confirm: true }).catch(e => ({ ok: false, error: String(e) }));
    if (!r.ok) return card.insertAdjacentHTML('beforeend', `<p class="note">${esc(r.error)}</p>`);
    progress(r.job);
  };
}
