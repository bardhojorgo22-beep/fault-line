// Turns the SYNTHETIC demo company into a plan of real Jira issues (and optional Confluence pages).
// PURE: no fetching. The Forge side executes the plan step by step (service/demoseed.js).
//
// Apps cannot create people, so the fictional owners live in an issue property (SYN_PROP) on each
// created issue, next to a label (SYN_LABEL). The live adapter reads them back as synthetic people
// (no account id, never linked to a profile). Real assignee/reporter of a synthetic issue are ignored.
import { ORG_NAME } from './org.js';
import { DEMO_AS_OF, DEMO_TEAMS, addDays } from './seed.js';

export const SYN_LABEL = 'fault-line-synthetic';
export const SYN_PROP = 'fault-line.synthetic';
export const SYN_VERSION = 1;

const daysFrom = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const STATUS_TEXT = { todo: 'To do', in_progress: 'In progress', done: 'Done' };

/**
 * @param graph  the demo graph (generateDemoCompany())
 * @param today  'YYYY-MM-DD': due dates keep their distance from "today" as they had from the seed's asOf date
 * @returns {{ org, issues: object[], links: {type, from, to}[], docs: object[] }}  (from/to/links use the demo keys, e.g. PLAT-1)
 */
export function seedPlan(graph, { today }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today || '')) throw new Error('seedPlan: today must be YYYY-MM-DD');
  const shift = daysFrom(graph.meta?.asOf || DEMO_AS_OF, today);
  const people = new Map(graph.people.map(p => [p.id, p]));
  const teams = new Map(graph.teams.map(t => [t.id, t.name]));
  const vendors = new Map((graph.vendors || []).map(v => [v.id, v.name]));
  const teamOfProject = new Map(DEMO_TEAMS.map(t => [t.project, t.name]));
  const keyOf = new Map([...graph.workItems.map(w => [w.id, w.key]), ...graph.docs.map(d => [d.id, d.id])]);
  const ref = p => ({ id: p.id.replace(/^p-/, ''), name: p.name, title: p.title || null, team: teams.get(p.teamId) || null, vendor: vendors.get(p.vendorId) || null });

  const contributors = new Map();
  const links = [];
  const docLinks = new Map();
  for (const e of graph.edges) {
    if (people.has(e.from)) {
      if (!contributors.has(e.to)) contributors.set(e.to, []);
      contributors.get(e.to).push({ role: e.type, weight: e.weight, ...ref(people.get(e.from)) });
    } else if (e.type === 'blocks') links.push({ type: 'blocks', from: keyOf.get(e.from), to: keyOf.get(e.to) });
    else if (e.type === 'depends_on') links.push({ type: 'blocks', from: keyOf.get(e.to), to: keyOf.get(e.from) }); // from needs to = to blocks from
    else if (e.type === 'relates') links.push({ type: 'relates', from: keyOf.get(e.from), to: keyOf.get(e.to) });
    else if (e.type === 'linked') {
      if (!docLinks.has(e.to)) docLinks.set(e.to, []);
      docLinks.get(e.to).push(keyOf.get(e.from));
    }
  }

  const issues = graph.workItems.map(w => {
    const team = teamOfProject.get(w.project) || w.project;
    const dueDate = w.dueDate ? addDays(w.dueDate, shift) : null;
    const who = contributors.get(w.id) || [];
    const assignee = who.find(c => c.role === 'assignee');
    return {
      ref: w.key,
      summary: `[${w.key}] ${w.title}`,
      priority: w.priority,
      duedate: dueDate,
      status: w.status,
      labels: [SYN_LABEL, `fl-team-${team.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`],
      description: [
        `SYNTHETIC demo data created by Fault Line for the fictional software company ${ORG_NAME}. Nothing here is real, and the people named are invented.`,
        `Simulated team: ${team}. Simulated assignee: ${assignee ? `${assignee.name} (fictional)` : 'nobody'}. Simulated status: ${STATUS_TEXT[w.status]}, about ${w.remainingDays} day(s) of work left.`,
        'Remove all demo data at any time with "Remove demo data" on the Fault Line page.',
      ],
      property: { v: SYN_VERSION, org: ORG_NAME, ref: w.key, team, status: w.status, remainingDays: w.remainingDays, priority: w.priority, dueDate, contributors: who },
    };
  });

  const docs = graph.docs.map(d => ({
    ref: d.id,
    title: `${d.title} (${ORG_NAME}, synthetic)`,
    space: d.space,
    links: docLinks.get(d.id) || [],
    body: `<p><strong>SYNTHETIC demo page</strong> created by Fault Line for the fictional software company ${ORG_NAME}. Nothing here is real, and the people named are invented.</p>`
      + `<p>Simulated author: ${(contributors.get(d.id) || []).filter(c => c.role === 'author').map(c => c.name).join(', ') || 'unknown'}.</p>`,
    property: { v: SYN_VERSION, org: ORG_NAME, ref: d.id, space: d.space, contributors: contributors.get(d.id) || [] },
  }));

  return { org: ORG_NAME, shift, issues, links: links.filter(l => l.from && l.to && l.from !== l.to), docs };
}

/** Read a synthetic marker back. Both the label and a well-formed property are required. */
export function syntheticOf(labels, property) {
  if (!Array.isArray(labels) || !labels.includes(SYN_LABEL)) return null;
  if (!property || property.v !== SYN_VERSION || !Array.isArray(property.contributors)) return null;
  return property;
}
