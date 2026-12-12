// Teamwork Graph writes through our graph:connector.
// Spike S4: Document objects with an `issueIdOrKeys` association are accepted; custom relationship
// types are rejected (relationship.type.invalid). So each finding is a Document linked to its work item,
// and "backup for" stays in our own data (it is recomputed from the engine, never stored as a graph edge).
import { graph } from '@forge/teamwork-graph';
import { kvs } from '@forge/kvs';
import { getSettings } from './service.js';
import { findingAudience } from './engine/index.js';

const OBJECT_TYPE = 'atlassian:document';
const MAX_FINDINGS = 25;

export async function connectorState() {
  const connectionId = await kvs.get('connector:connectionId');
  return { connected: Boolean(connectionId), connectionId, lastEvent: (await kvs.get('connector:last-event')) || null };
}

const NOT_CONNECTED = 'Teamwork Graph publishing is not enabled on this site: an admin needs to connect the "Fault Line" connector (Atlassian Administration > Connectors > Add connector > Fault Line). Everything else in Fault Line works without it.';

// Published text mentions ONLY the item, the work items on its first reason chain (all of which every reader can
// open, see findingAudience) and the removed person. No page titles (page visibility is not known per reader) and
// no backup names (backups are derived from neighbouring items a reader might not see).
function whyText(reason, keyOf) {
  if (reason.kind === 'blocked-by') return `it is blocked by ${keyOf(reason.path[1])}, which ${reason.days === Infinity ? 'stalls' : `slips ${reason.days} days`}`;
  if (reason.kind === 'doc-loss') return 'it relies on a linked page whose only author would be unavailable';
  if (reason.kind === 'ramp-up') return 'its only contributor would be unavailable and a backup needs time to ramp up';
  return 'its only contributor would be unavailable and nobody nearby can cover';
}

function findingObject({ work, row, scenarioLabel, siteUrl, now, audience, keyOf }) {
  const status = row.state === 'stalled' ? 'stalls' : `slips ${row.delayDays} days`;
  const text = [
    `Fault Line finding (heuristic simulation, ${now.slice(0, 10)}): if ${scenarioLabel} became unavailable, ${work.key} ${status}`,
    row.atRisk ? ` and would miss its due date ${row.slipDate}.` : '.',
    ` Why: ${whyText(row.reasons[0], keyOf)}.`,
  ].join('');
  return {
    schemaVersion: '1.0',
    id: `fl-${work.id.replace(/^w-/, '')}`,
    updateSequenceNumber: Date.parse(now),
    displayName: `Fault Line: ${work.key} ${row.state === 'stalled' ? 'depends on one person' : 'is fragile'}`,
    description: text.slice(0, 250),
    url: `${siteUrl}/browse/${encodeURIComponent(work.key)}`,
    createdAt: now,
    lastUpdatedAt: now,
    // Readable only by the accounts that can browse every work item this finding mentions.
    permissions: { accessControls: [{ principals: audience.map(id => ({ type: 'USER', atlassianAccountId: id })) }] },
    associations: { lastUpdatedAt: now, set: [{ associationType: 'issueIdOrKeys', values: [work.key] }] },
    [OBJECT_TYPE]: {
      type: { category: 'DOCUMENT', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text },
      labels: ['fault-line', row.state, ...(row.atRisk ? ['at-risk'] : [])],
    },
  };
}

/**
 * Publish the scenario's stalled / delayed work items as Documents linked to those items.
 * `g` and `result` must already be filtered to what the publisher can see; `acl` is the scan's access lists.
 */
export async function publishFindings(g, result, acl) {
  const { connected, connectionId } = await connectorState();
  if (!connected) return { published: 0, text: NOT_CONNECTED, notEnabled: true };
  if (!acl) return { published: 0, text: 'Publishing needs a scan with access lists. Scan this site again from the Fault Line page.' };
  const { siteUrl } = await getSettings();
  if (!siteUrl) return { published: 0, text: 'Open the Fault Line page and scan this site once, so findings can link back to it.' };
  const now = new Date().toISOString();
  const work = new Map(g.workItems.map(w => [w.id, w]));
  const keyOf = id => work.get(id)?.key || 'another item';
  const candidates = result.affected.filter(a => a.kind === 'work' && (a.state === 'stalled' || a.state === 'delayed')).slice(0, MAX_FINDINGS);
  if (!candidates.length) return { published: 0, text: 'Nothing stalls or slips in this scenario, so there is nothing to publish.' };
  const rows = [];
  let skipped = 0;
  for (const row of candidates) {
    const audience = findingAudience(acl, row, g);
    if (audience.length) rows.push({ row, audience }); else skipped++;
  }
  if (!rows.length) return { published: 0, skipped, text: 'No finding could be published safely: nobody can see every item those findings mention.' };
  const objects = rows.map(({ row, audience }) => findingObject({ work: work.get(row.id), row, scenarioLabel: result.meta.scenario.label, siteUrl, now, audience, keyOf }));
  const res = await graph.setObjects({ objects, connectionId });
  const accepted = res?.results?.accepted?.length ?? 0;
  const rejected = res?.results?.rejected || [];
  const ids = objects.map(o => o.id);
  await kvs.set('graph:published', [...new Set([...((await kvs.get('graph:published')) || []), ...ids])].slice(-500));
  return {
    published: accepted,
    rejected: rejected.length,
    rejectedDetail: rejected.slice(0, 3),
    skipped,
    ids,
    text: res?.success
      ? `Published ${accepted} finding(s) to the Teamwork Graph, each linked to its work item (${rows.map(r => r.row.name).join(', ')}) and readable only by people who can open every item it mentions.${rejected.length ? ` ${rejected.length} were rejected.` : ''}${skipped ? ` ${skipped} were not published because no one can see every item they mention.` : ''}`
      : `The Teamwork Graph did not accept the findings: ${String(res?.error || 'unknown error').slice(0, 200)}`,
  };
}

/** Remove everything Fault Line has published (used by "reset" and before uninstall). */
export async function deleteFindings() {
  const { connected, connectionId } = await connectorState();
  // 'fl-risk-spike-1' is the stage-1 spike object (published with EVERYONE visibility); always remove it too.
  const ids = [...new Set([...((await kvs.get('graph:published')) || []), 'fl-risk-spike-1'])];
  if (!connected) return { deleted: 0, text: NOT_CONNECTED };
  if (!ids.length) return { deleted: 0, text: 'Nothing to delete.' };
  const res = await graph.deleteObjectsByExternalId({ objectType: OBJECT_TYPE, externalIds: ids, connectionId });
  if (res?.success) await kvs.delete('graph:published');
  return { deleted: res?.success ? ids.length : 0, text: res?.success ? `Deleted ${ids.length} published finding(s).` : `Delete failed: ${res?.error}` };
}

export async function findingStatus(externalId) {
  const { connected, connectionId } = await connectorState();
  if (!connected) return { connected: false };
  const [obj, idx] = await Promise.all([
    graph.getObjectByExternalId({ objectType: OBJECT_TYPE, externalId, connectionId }),
    graph.getObjectIndexStatusByExternalId({ objectType: OBJECT_TYPE, externalId, connectionId }),
  ]);
  const principals = (obj?.object?.permissions?.accessControls || [obj?.object?.permissions].flat().flatMap(p => p?.accessControls || []))
    .flatMap(a => a?.principals || []);
  return {
    object: obj?.success
      ? { displayName: obj.object?.displayName, associations: obj.object?.associations, description: obj.object?.description,
          permissionsSummary: { principals: principals.length, types: [...new Set(principals.map(p => p.type))], everyone: principals.some(p => p.type === 'EVERYONE') } }
      : { error: obj?.error },
    index: idx,
  };
}
