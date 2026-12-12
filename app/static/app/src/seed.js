// "Demo data…": explicit, confirmed creation (and removal) of the SYNTHETIC demo company as real work items.
// Nothing is created until the user presses the confirm button showing the exact counts.
import { invoke } from '@forge/bridge';
import { modal, closeModal, esc, load } from './main.js';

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
      <label for="proj">Project for the work items (an empty project is best)</label>
      <select id="proj">${o.projects.map(p => `<option value="${esc(p.key)}">${esc(p.name)} (${esc(p.key)})</option>`).join('')}</select>
      <label for="space">Confluence space for the pages</label>
      <select id="space"><option value="">No pages</option>${o.spaces.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.key)})</option>`).join('')}</select>
      <p class="small">Tip: create an empty project named "${esc(o.org)} demo" first, so the demo stays separate from real work.</p>
      <div class="row"><button class="primary" id="go">Create ${c.issues} synthetic work items</button><button id="cancel">Cancel</button></div>`
    : `<p class="note">You cannot create work items in any project on this site. Create a project first (Jira → Projects → Create project, any template), then come back.</p>
       <div class="row"><button id="cancel">Close</button></div>`}`);
  card.querySelector('#cancel').onclick = closeModal;
  const go = card.querySelector('#go');
  if (go) go.onclick = async () => {
    go.disabled = true; go.textContent = 'Starting…';
    const r = await invoke('seedStart', { projectKey: card.querySelector('#proj').value, spaceId: card.querySelector('#space').value || null, confirm: true, expectIssues: c.issues }).catch(e => ({ ok: false, error: String(e) }));
    if (!r.ok) { go.disabled = false; go.textContent = `Create ${c.issues} synthetic work items`; card.insertAdjacentHTML('beforeend', `<p class="note">${esc(r.error)}</p>`); return; }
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
    ${job.warnings.map(w => `<p class="small">${esc(w)}</p>`).join('')}
    <div class="row"><button class="primary" id="ok">${job.status === 'done' || job.status === 'removed' ? 'Scan and show this site' : 'Close'}</button></div>`);
  card.querySelector('#ok').onclick = async () => {
    if (job.status !== 'done' && job.status !== 'removed') return closeModal();
    card.querySelector('#ok').disabled = true; card.querySelector('#ok').textContent = 'Scanning… (up to a minute)';
    const r = await invoke('scan').catch(e => ({ ok: false, error: String(e) }));
    closeModal();
    if (r.ok) load('site');
  };
}

function loaded(o, job) {
  const card = modal(`<h2>Demo data</h2>
    <p>${job.status === 'done' ? `${esc(o.org)} demo data is loaded in <b>${esc(job.projectKey)}</b> (${job.progress.issues.done} work items${job.progress.pages.done ? `, ${job.progress.pages.done} pages` : ''}).` : `The last run stopped: ${esc(job.error || '')}`}</p>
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
