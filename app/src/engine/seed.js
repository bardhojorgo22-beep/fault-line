// Deterministic SYNTHETIC demo data: the fictional software company ORG_NAME (see org.js).
import { ORG_NAME } from './org.js';
// Every person, issue and document here is invented. Same seed => byte-identical graph.
//
// The story the data is built to tell (and that the engine must discover on its own):
// Priya Raman looks like an ordinary platform engineer: she is assignee on only 12 of 150 issues.
// But she is the ONLY contributor on all 12 (several Highest priority, due soon) and the only author
// of 6 runbooks other teams link to. Other teams' work is blocked by hers.

export const DEMO_SEED = 20261214;
export const DEMO_AS_OF = '2026-12-14';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function addDays(date, n) {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) + n * 86400000);
  return d.toISOString().slice(0, 10);
}

export const DEMO_TEAMS = [
  { id: 't-platform', name: 'Platform', project: 'PLAT' },
  { id: 't-payments', name: 'Payments', project: 'PAY' },
  { id: 't-data', name: 'Data', project: 'DATA' },
  { id: 't-mobile', name: 'Mobile', project: 'MOB' },
  { id: 't-ops', name: 'Customer Ops', project: 'OPS' },
];
const VENDORS = [{ id: 'v-lumen', name: 'Lumen Contracting (fictional vendor)' }];

// [key, name, team, vendor, title]
const PEOPLE = [
  ['priya', 'Priya Raman', 't-platform', null, 'Platform Engineer'],
  ['tomasz', 'Tomasz Wierzbicki', 't-platform', null, 'Engineering Manager'],
  ['hana', 'Hana Sato', 't-platform', null, 'SRE'],
  ['luis', 'Luis Ortega', 't-platform', null, 'Platform Engineer'],
  ['grace', 'Grace Mwangi', 't-platform', null, 'Security Engineer'],
  ['daniel', 'Daniel Okoye', 't-payments', null, 'Product Manager'],
  ['mei', 'Mei Chen', 't-payments', null, 'Backend Engineer'],
  ['sven', 'Sven Aalto', 't-payments', null, 'Backend Engineer'],
  ['fatima', 'Fatima Zahra', 't-payments', null, 'QA Engineer'],
  ['noah', 'Noah Brennan', 't-payments', null, 'Tech Lead'],
  ['aisha', 'Aisha Bello', 't-data', null, 'Data Engineer'],
  ['kenji', 'Kenji Mori', 't-data', null, 'Analytics Engineer'],
  ['laura', 'Laura Fischer', 't-data', null, 'Data Lead'],
  ['omar', 'Omar Haddad', 't-data', null, 'Data Engineer'],
  ['sofia', 'Sofia Rossi', 't-mobile', null, 'Mobile Lead'],
  ['ethan', 'Ethan Park', 't-mobile', null, 'iOS Engineer'],
  ['ingrid', 'Ingrid Holm', 't-mobile', null, 'Android Engineer'],
  ['ravi', 'Ravi Kapoor', 't-mobile', null, 'Designer'],
  ['chloe', 'Chloe Martin', 't-ops', null, 'Support Lead'],
  ['jonas', 'Jonas Berg', 't-ops', null, 'Support Engineer'],
  ['amara', 'Amara Diallo', 't-ops', null, 'Operations Analyst'],
  ['pablo', 'Pablo Ruiz', 't-ops', null, 'Support Engineer'],
  ['victor', 'Victor Lane', 't-platform', 'v-lumen', 'Contractor'],
  ['nadia', 'Nadia Petrova', 't-payments', 'v-lumen', 'Contractor'],
  ['owen', 'Owen Clarke', 't-mobile', 'v-lumen', 'Contractor'],
];

// Priya's sole-held work: [key, title, priority, status, dueInDays, remainingDays]
const HERO_WORK = [
  ['PLAT-1', 'Rotate signing keys for the deploy pipeline', 'Highest', 'in_progress', 9, 4],
  ['PLAT-2', 'Move the build cache to the new storage tier', 'High', 'todo', 18, 5],
  ['PLAT-3', 'Cut CI runners over to the hardened image', 'Highest', 'todo', 24, 3],
  ['PLAT-4', 'Upgrade the event cluster', 'High', 'in_progress', 12, 6],
  ['PLAT-5', 'Rebalance event topics after the upgrade', 'High', 'todo', 21, 3],
  ['PLAT-6', 'Rate limiter config for the partner API', 'Medium', 'in_progress', 30, 2],
  ['PLAT-7', 'Automate the auth token rotation runbook', 'High', 'todo', 35, 4],
  ['PLAT-8', 'Disaster recovery drill (Q1)', 'Highest', 'todo', 40, 5],
  ['PAY-1', 'Rewrite the ledger reconciliation job', 'Highest', 'in_progress', 10, 5],
  ['PAY-2', 'Collect PCI evidence for the annual audit', 'Highest', 'todo', 16, 4],
  ['PAY-3', 'Settlement file format change for the bank partner', 'High', 'todo', 27, 3],
  ['PAY-4', 'Refund idempotency fix', 'High', 'in_progress', 7, 2],
];
// [from, to]: from blocks to
const HERO_BLOCKS = [
  ['PLAT-1', 'PLAT-2'], ['PLAT-2', 'PLAT-3'], ['PLAT-4', 'PLAT-5'], ['PLAT-7', 'PLAT-8'],
  ['PAY-1', 'PAY-2'], ['PAY-2', 'PAY-3'],
  // gateways into other teams' work
  ['PLAT-3', 'PAY-10'], ['PLAT-3', 'MOB-5'], ['PLAT-3', 'DATA-7'], ['PLAT-5', 'DATA-9'], ['PLAT-5', 'MOB-8'],
  ['PAY-3', 'PAY-12'], ['PAY-2', 'OPS-4'], ['PAY-4', 'OPS-6'], ['PLAT-8', 'OPS-9'],
  // second hop in other teams
  ['PAY-10', 'PAY-11'], ['MOB-5', 'MOB-6'], ['DATA-7', 'DATA-8'],
];
// Priya's sole-authored docs: [title, space, [linked work keys]]
const HERO_DOCS = [
  ['Deploy pipeline internals', 'PLAT', ['PLAT-1', 'PLAT-2', 'PLAT-3', 'MOB-5']],
  ['Event cluster recovery runbook', 'PLAT', ['PLAT-4', 'PLAT-5', 'DATA-9', 'DATA-12']],
  ['Payments ledger runbook', 'PAY', ['PAY-1', 'PAY-11', 'OPS-4', 'OPS-5']],
  ['PCI audit evidence map', 'PAY', ['PAY-2', 'PAY-14']],
  ['Rate limiter design', 'PLAT', ['PLAT-6', 'PAY-15', 'MOB-11']],
  ['Auth token rotation', 'PLAT', ['PLAT-7', 'PLAT-8', 'MOB-12']],
];
// Vendor contractors' sole-held work: [key, personKey, title, priority, dueInDays, remaining]
const VENDOR_WORK = [
  ['PLAT-20', 'victor', 'Terraform module for the staging network', 'High', 20, 4],
  ['PLAT-21', 'victor', 'Log shipping agent rollout', 'Medium', 28, 3],
  ['PAY-20', 'nadia', 'Card network certification test suite', 'High', 14, 6],
  ['PAY-21', 'nadia', 'Chargeback export to finance', 'Medium', 33, 3],
  ['MOB-20', 'owen', 'Push notification provider migration', 'High', 15, 5],
  ['MOB-21', 'owen', 'Crash reporting SDK upgrade', 'Medium', 25, 2],
];
const VENDOR_DOCS = [
  ['Staging network layout', 'PLAT', 'victor', ['PLAT-20', 'PLAT-24']],
  ['Card certification checklist', 'PAY', 'nadia', ['PAY-20']],
  ['Push provider migration notes', 'MOB', 'owen', ['MOB-20', 'MOB-23']],
];
const ORPHANS = ['OPS-25', 'OPS-26', 'OPS-27', 'OPS-28', 'OPS-29']; // nobody assigned, only a reporter

const VERBS = ['Fix', 'Add', 'Investigate', 'Refactor', 'Document', 'Upgrade', 'Remove', 'Speed up', 'Test', 'Monitor'];
const NOUNS = {
  PLAT: ['service mesh retries', 'node pool autoscaling', 'secrets sync', 'base image', 'canary deploys', 'DNS failover', 'artifact retention', 'cost alerts'],
  PAY: ['payout batching', 'currency rounding', 'invoice PDFs', 'webhook retries', 'fraud rules', 'tax rates table', 'checkout latency', 'dunning emails'],
  DATA: ['daily revenue model', 'event schema registry', 'warehouse partitions', 'churn dashboard', 'data quality checks', 'backfill job', 'PII masking', 'dbt tests'],
  MOB: ['offline mode', 'login screen', 'deep links', 'app size', 'dark mode', 'payment sheet', 'push opt-in', 'release train'],
  OPS: ['ticket macros', 'escalation policy', 'status page', 'refund requests', 'SLA report', 'onboarding guide', 'chat routing', 'known issues list'],
};
const DOC_TITLES = {
  PLAT: ['On-call handbook', 'Service ownership map', 'Incident review template', 'Kubernetes upgrade guide', 'Secrets policy'],
  PAY: ['Payments architecture', 'Refund policy for engineers', 'Webhook contract', 'Fraud rules playbook', 'Release checklist (payments)', 'Currency handling notes'],
  DATA: ['Metrics dictionary', 'Warehouse conventions', 'Backfill procedure', 'Dashboard catalogue', 'Data retention policy', 'Event naming guide'],
  MOB: ['Mobile release process', 'Design system tokens', 'Deep link registry', 'App store submission guide', 'Feature flag guide', 'Accessibility checklist'],
  OPS: ['Escalation matrix', 'Support macros library', 'Refund handling guide', 'Status page guide', 'Weekly SLA report howto', 'New hire support onboarding', 'Known issues triage', 'Customer comms templates'],
};

export function generateDemoCompany({ seed = DEMO_SEED, asOf = DEMO_AS_OF } = {}) {
  const rnd = mulberry32(seed);
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const chance = p => rnd() < p;

  const people = PEOPLE.map(([k, name, teamId, vendorId, title]) => ({ id: `p-${k}`, name, teamId, vendorId, title }));
  const teamOfProject = Object.fromEntries(DEMO_TEAMS.map(t => [t.project, t.id]));
  const employees = teamId => people.filter(p => p.teamId === teamId && !p.vendorId && p.id !== 'p-priya').map(p => p.id);
  const contractors = teamId => people.filter(p => p.teamId === teamId && p.vendorId).map(p => p.id);

  const edges = [];
  const seenEdge = new Set();
  const edge = (type, from, to, weight = 1) => {
    const k = `${type}|${from}|${to}`;
    if (from === to || seenEdge.has(k)) return false;
    seenEdge.add(k);
    edges.push({ id: `e${String(edges.length + 1).padStart(4, '0')}`, type, from, to, weight });
    return true;
  };
  const wid = key => `w-${key}`;
  const workItems = [];
  const workByKey = new Map();
  const addWork = (key, title, priority, status, dueIn, remaining) => {
    const w = {
      id: wid(key), key, title, project: key.split('-')[0], priority, status,
      dueDate: dueIn == null ? null : addDays(asOf, dueIn),
      remainingDays: status === 'done' ? 0 : remaining,
    };
    workItems.push(w);
    workByKey.set(key, w);
    return w;
  };

  // 1. Priya's hidden sole-held work.
  for (const [key, title, prio, status, due, rem] of HERO_WORK) {
    addWork(key, title, prio, status, due, rem);
    edge('assignee', 'p-priya', wid(key));
    edge('reporter', 'p-priya', wid(key));
    edge('commenter', 'p-priya', wid(key), int(1, 4));
  }
  // 2. Vendor sole-held work.
  for (const [key, who, title, prio, due, rem] of VENDOR_WORK) {
    addWork(key, title, prio, chance(0.5) ? 'in_progress' : 'todo', due, rem);
    edge('assignee', `p-${who}`, wid(key));
    edge('reporter', `p-${who}`, wid(key));
  }
  // 3. Orphans: reported by support, never assigned.
  for (const key of ORPHANS) {
    addWork(key, `${pick(VERBS)} ${pick(NOUNS.OPS)} (unassigned)`, pick(['Medium', 'Low']), 'todo', null, int(1, 4));
    edge('reporter', pick(employees('t-ops')), wid(key));
  }
  // 4. Everything else: ordinary, mostly well-covered work.
  const forceOpen = new Set([...HERO_BLOCKS.flat(), ...HERO_DOCS.flatMap(d => d[2]), ...VENDOR_DOCS.flatMap(d => d[3])]);
  for (const t of DEMO_TEAMS) {
    for (let n = 1; n <= 30; n++) {
      const key = `${t.project}-${n}`;
      if (workByKey.has(key)) continue;
      const roll = rnd();
      const status = forceOpen.has(key) ? (roll < 0.5 ? 'in_progress' : 'todo') : roll < 0.25 ? 'done' : roll < 0.6 ? 'in_progress' : 'todo';
      const prio = pick(['Highest', 'High', 'High', 'Medium', 'Medium', 'Medium', 'Low', 'Lowest']);
      const due = status === 'done' ? (chance(0.5) ? -int(1, 60) : null) : forceOpen.has(key) || chance(0.7) ? int(4, 60) : null;
      addWork(key, `${pick(VERBS)} ${pick(NOUNS[t.project])}`, prio, status, due, int(1, 8));
      const pool = [...employees(t.id), ...contractors(t.id)];
      const assignee = pick(pool);
      edge('assignee', assignee, wid(key));
      edge('reporter', chance(0.8) ? pick(employees(t.id)) : pick(employees('t-ops')), wid(key));
      if (chance(0.75)) {
        const k = int(1, 3);
        for (let i = 0; i < k; i++) edge('commenter', chance(0.85) ? pick(employees(t.id)) : pick(people).id, wid(key), int(1, 3));
      }
      // Priya quietly comments everywhere, which makes her look "well connected", not critical.
      if (chance(0.15)) edge('commenter', 'p-priya', wid(key), int(1, 2));
    }
  }

  // 5. Dependencies.
  for (const [a, b] of HERO_BLOCKS) edge('blocks', wid(a), wid(b));
  edge('blocks', wid('PLAT-21'), wid('PLAT-24'));
  edge('blocks', wid('MOB-20'), wid('MOB-23'));
  const open = workItems.filter(w => w.status !== 'done' && !HERO_WORK.some(h => h[0] === w.key));
  const openBy = p => open.filter(w => w.project === p);
  for (const t of DEMO_TEAMS) {
    const list = openBy(t.project);
    for (let i = 0; i < 6; i++) {
      const a = pick(list), b = pick(list);
      const [x, y] = workItems.indexOf(a) < workItems.indexOf(b) ? [a, b] : [b, a];
      if (x !== y) edge(chance(0.7) ? 'blocks' : 'depends_on', ...(chance(0.7) ? [x.id, y.id] : [y.id, x.id]));
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = pick(open), b = pick(open);
    if (a.project !== b.project) edge('blocks', a.id, b.id);
  }
  for (let i = 0; i < 15; i++) edge('relates', pick(workItems).id, pick(workItems).id);

  // 6. Documents.
  const docs = [];
  const addDoc = (title, space) => {
    const d = { id: `d-${String(docs.length + 1).padStart(2, '0')}`, title, space };
    docs.push(d);
    return d;
  };
  for (const [title, space, links] of HERO_DOCS) {
    const d = addDoc(title, space);
    edge('author', 'p-priya', d.id);
    edge('editor', 'p-priya', d.id, int(2, 6));
    for (const k of links) edge('linked', wid(k), d.id);
  }
  for (const [title, space, who, links] of VENDOR_DOCS) {
    const d = addDoc(title, space);
    edge('author', `p-${who}`, d.id);
    for (const k of links) edge('linked', wid(k), d.id);
  }
  const spaces = DEMO_TEAMS.map(t => t.project);
  let s = 0;
  while (docs.length < 40) {
    const space = spaces[s % spaces.length];
    const titles = DOC_TITLES[space];
    const title = titles[Math.floor(s / spaces.length) % titles.length];
    s++;
    if (docs.some(d => d.title === title)) continue;
    const d = addDoc(title, space);
    const team = teamOfProject[space];
    edge('author', pick(employees(team)), d.id);
    const k = int(0, 3);
    for (let i = 0; i < k; i++) edge('editor', pick(employees(team)), d.id, int(1, 4));
    const projectWork = workItems.filter(w => w.project === space);
    const nl = int(1, 4);
    for (let i = 0; i < nl; i++) edge('linked', pick(projectWork).id, d.id);
  }

  return {
    meta: {
      version: 1, source: 'synthetic', seed, asOf,
      org: ORG_NAME,
      label: `SYNTHETIC demo data: the fictional software company "${ORG_NAME}". All people, issues and documents are invented.`,
    },
    people,
    teams: DEMO_TEAMS.map(({ id, name }) => ({ id, name })),
    vendors: VENDORS,
    workItems,
    docs,
    edges,
  };
}
