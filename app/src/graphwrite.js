// Teamwork Graph writes through our graph:connector.
// Spike S4: Document objects with an `issueIdOrKeys` association are accepted; custom relationship
// types are rejected (relationship.type.invalid). So each finding is a Document linked to its work item,
// and "backup for" stays in our own data (it is recomputed from the engine, never stored as a graph edge).
import { graph } from '@forge/teamwork-graph';
import { kvs } from '@forge/kvs';
import { getSettings } from './service.js';

const OBJECT_TYPE = 'atlassian:document';
const MAX_FINDINGS = 25;

export async function connectorState() {
  const connectionId = await kvs.get('connector:connectionId');
  return { connected: Boolean(connectionId), connectionId, lastEvent: (await kvs.get('connector:last-event')) || null };
}

const NOT_CONNECTED = 'Teamwork Graph publishing is not enabled on this site: an admin needs to connect the "Fault Line" connector (Atlassian Administration > Connectors > Add connector > Fault Line). Everything else in Fault Line works without it.';

function findingObject({ work, row, scenarioLabel, siteUrl, now }) {
  const reason = row.reasons[0];
  const status = row.state === 'stalled' ? 'stalls' : `slips ${row.delayDays} days`;
  const text = [
    `Fault Line finding (heuristic simulation, ${now.slice(0, 10)}): if ${scenarioLabel} became unavailable, ${work.key} ${status}.`,
    row.atRisk ? `It would miss its due date ${row.slipDate}.` : '',
    `Why: ${reason.text}.`,
    row.backups?.length ? `Backup candidates: ${row.backups.map(b => b.name).join(', ')}.` : 'No backup candidate found next to this item.',
  ].filter(Boolean).join(' ');
  return {
    schemaVersion: '1.0',
    id: `fl-${work.id.replace(/^w-/, '')}`,
    updateSequenceNumber: Date.parse(now),
    displayName: `Fault Line: ${work.key} ${row.state === 'stalled' ? 'depends on one person' : 'is fragile'}`,
    description: text.slice(0, 250),
    url: `${siteUrl}/browse/${encodeURIComponent(work.key)}`,
    createdAt: now,
    lastUpdatedAt: now,
    permissions: { accessControls: [{ principals: [{ type: 'EVERYONE' }] }] },
    associations: { lastUpdatedAt: now, set: [{ associationType: 'issueIdOrKeys', values: [work.key] }] },
    [OBJECT_TYPE]: {
      type: { category: 'DOCUMENT', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text },
      labels: ['fault-line', row.state, ...(row.atRisk ? ['at-risk'] : [])],
    },
  };
}

/** Publish the scenario's stalled / delayed work items as Documents linked to those items. */
export async function publishFindings(g, result) {
  const { connected, connectionId } = await connectorState();
  if (!connected) return { published: 0, text: NOT_CONNECTED, notEnabled: true };
  const { siteUrl } = await getSettings();
  if (!siteUrl) return { published: 0, text: 'Open the Fault Line page and scan this site once, so findings can link back to it.' };
  const now = new Date().toISOString();
  const work = new Map(g.workItems.map(w => [w.id, w]));
  const rows = result.affected.filter(a => a.kind === 'work' && (a.state === 'stalled' || a.state === 'delayed')).slice(0, MAX_FINDINGS);
  if (!rows.length) return { published: 0, text: 'Nothing stalls or slips in this scenario, so there is nothing to publish.' };
  const objects = rows.map(row => findingObject({ work: work.get(row.id), row, scenarioLabel: result.meta.scenario.label, siteUrl, now }));
  const res = await graph.setObjects({ objects, connectionId });
  const accepted = res?.results?.accepted?.length ?? 0;
  const rejected = res?.results?.rejected || [];
  const ids = objects.map(o => o.id);
  await kvs.set('graph:published', [...new Set([...((await kvs.get('graph:published')) || []), ...ids])].slice(-500));
  return {
    published: accepted,
    rejected: rejected.length,
    ids,
    text: res?.success
      ? `Published ${accepted} finding(s) to the Teamwork Graph, each linked to its work item (${rows.map(r => r.name).join(', ')}).${rejected.length ? ` ${rejected.length} were rejected.` : ''}`
      : `The Teamwork Graph did not accept the findings: ${String(res?.error || 'unknown error').slice(0, 200)}`,
  };
}

/** Remove everything Fault Line has published (used by "reset" and before uninstall). */
export async function deleteFindings() {
  const { connected, connectionId } = await connectorState();
  const ids = (await kvs.get('graph:published')) || [];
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
  return { object: obj?.success ? { displayName: obj.object?.displayName, associations: obj.object?.associations } : { error: obj?.error }, index: idx };
}
