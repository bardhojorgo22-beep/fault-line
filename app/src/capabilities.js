// Capability checks for the optional layers. Each answers: available | not_enabled | unknown, with a reason
// a person can act on. The core (Jira + Confluence + our own storage) never depends on these.
import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { connectorState } from './graphwrite.js';

async function teamworkGraphRead() {
  try {
    // Operation names must look like company_operation or the graph rejects the query (spike S4).
    const res = await api.asUser().requestTeamworkGraph('query faultline_capability { echo(myString: "fault-line") }');
    const body = await res.text();
    if (res.status === 200 && body.includes('fault-line')) return { status: 'available', detail: 'Teamwork Graph answered as the signed-in user.' };
    if (res.status === 401 || res.status === 403) return { status: 'not_enabled', detail: `Teamwork Graph refused the request (${res.status}).` };
    return { status: 'unknown', detail: `Unexpected answer (${res.status}): ${body.slice(0, 160)}` };
  } catch (e) {
    return { status: 'unknown', detail: String(e?.message || e).slice(0, 200) };
  }
}

export async function capabilities() {
  const [twg, connector, lastMcp] = await Promise.all([teamworkGraphRead(), connectorState(), kvs.get('seen:mcp')]);
  return {
    core: { status: 'available', detail: 'Jira and Confluence data, plus Fault Line storage.' },
    // Rovo is checked in the browser with rovo.isEnabled(); the page fills it in.
    rovo: { status: 'unknown', detail: 'Checked by the page.' },
    teamworkGraphRead: twg,
    teamworkGraphWrite: connector.connected
      ? { status: 'available', detail: `Connector connected${connector.lastEvent?.name ? ` ("${connector.lastEvent.name}")` : ''}.` }
      : { status: 'not_enabled', detail: 'An admin connects it: Atlassian Administration > Connectors > Add connector > Fault Line.' },
    mcp: lastMcp
      ? { status: 'available', detail: `An MCP client called Fault Line at ${lastMcp.at} (inferred: the call came without a Rovo agent id).` }
      : { status: 'unknown', detail: 'An app cannot see whether an admin exposed its tools. Enable: Administration > Connected apps > Fault Line > Expose tools to MCP-compatible apps.' },
  };
}
