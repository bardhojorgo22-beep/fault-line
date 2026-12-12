// Capability checks for the optional layers. Each answers: available | not_enabled | unknown, with a reason
// a person can act on. The core (Jira + Confluence + our own storage) never depends on these.
import { kvs } from '@forge/kvs';
import { connectorState } from './graphwrite.js';

// Fault Line does not read the Teamwork Graph (no read:graph:* scopes; they would require an org admin to install).
export async function capabilities() {
  const [connector, lastMcp] = await Promise.all([connectorState(), kvs.get('seen:mcp')]);
  return {
    core: { status: 'available', detail: 'Jira and Confluence data, plus Fault Line storage.' },
    // Rovo is checked in the browser with rovo.isEnabled(); the page fills it in.
    rovo: { status: 'unknown', detail: 'Checked by the page.' },
    teamworkGraphWrite: connector.connected
      ? { status: 'available', detail: `Connector connected${connector.lastEvent?.name ? ` ("${connector.lastEvent.name}")` : ''}.` }
      : { status: 'not_enabled', detail: 'An admin connects it: Atlassian Administration > Connectors > Add connector > Fault Line.' },
    mcp: lastMcp
      ? { status: 'available', detail: `An MCP client called Fault Line at ${lastMcp.at} (inferred: the call came without a Rovo agent id).` }
      : { status: 'unknown', detail: 'An app cannot see whether an admin exposed its tools. Enable: Administration > Connected apps > Fault Line > Expose tools to MCP-compatible apps.' },
  };
}
