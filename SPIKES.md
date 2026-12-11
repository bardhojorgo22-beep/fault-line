# Spikes (stage 1)

Every spike lists the question, the experiment, the real result, a verdict and a workaround.

**Evidence labels** (please read these; they matter):
- **HANDS-ON:** we ran it, and the output is in DEVLOG.md.
- **DOCS:** read from developer.atlassian.com on 2026-12-11, with the page named. It is *not yet verified on a real site*.
- **PENDING:** the hands-on part needs a deployed app. Login works (since 2026-12-11 22:15). `forge create` is blocked until Joani decides about creating a Developer Space and accepting the Forge terms and usage pricing (see S1).

| # | Spike | Verdict now | Evidence |
|---|---|---|---|
| S1 | Payment needed? | PARTIAL: demo site needed no payment (hands-on); **app creation needs a Developer Space (billing admin) + acceptance of usage pricing** | HANDS-ON + DOCS |
| S2 | Rovo on dev site, agent + action | PARTIAL: demo sites ship with Rovo per docs | DOCS, hands-on PENDING |
| S3 | `rovo:mcp` from an external client | PARTIAL: documented path exists (Preview); needs admin toggle and OAuth | DOCS, hands-on PENDING |
| S4 | Teamwork Graph read and write | PARTIAL / AT RISK: read OK (Preview); writes limited to predefined types, Jira only | DOCS, hands-on PENDING |
| S5 | Person-work relationships + scopes | PARTIAL: scopes identified; per-endpoint mapping not yet linted | DOCS, `forge lint` PENDING |
| S6 | Full-page view, 300-node graph | **PASS** (locally) | HANDS-ON |
| S7 | Limits; KVS vs SQL | **PASS**: numbers recorded, recommendation made | DOCS |
| S8 | Seeding on an empty site | PARTIAL: app can create issues and pages but not people, so a synthetic layer is required | DOCS, hands-on PENDING |
| S9 | Graceful degradation | PARTIAL: detection methods found; design written; not tested on a second site | DOCS, hands-on PENDING |

---

## S1. Does creating, deploying or installing need a payment method or a paid plan?

- **Experiment:** read getting-started, provision-a-demo-development-site, forge-platform-pricing. Hands-on (`forge create`, `forge deploy`, `forge install --demo-site`) is PENDING.
- **Result (DOCS):**
  - Getting started (updated Nov 26 2026) lists `forge login`, `forge create`, `forge deploy`, `forge install` with no payment step.
  - A demo site is "a fully featured Atlassian cloud site … enterprise editions of Jira, Confluence, Jira Service Management, and Rovo", active 90 days. There is one active demo site per developer, and the pool "can temporarily reach capacity".
  - **But** Forge has had consumption pricing since **Jan 1 2026** (forge-platform-pricing, updated Nov 17 2026). There is a free allowance *per app per month*: 200,000 GB-s compute, 0.1 GB KVS reads and 0.1 GB writes, 1 GB logs, 1 h SQL compute, 100k SQL requests. The FAQ says that once billing applies, "you'll need to provide billing details to continue using Forge". Usage counts across *all* environments, including development.
  - **Forge LLM API: zero free allowance**; it is billed in credits from the first token.
  - Rovo agent and action *usage* is billed to the customer org, not the developer. The developer pays only Forge compute, storage and logs for the action functions.
- **Result (HANDS-ON, 2026-12-11 22:18–22:30 Tirana):**
  - `forge site provision` created a demo site **with no payment prompt**: status `active`, expires `2027-03-11`.
  - `forge create` in non-interactive mode **refuses to run** without two inputs: `--developer-space-id` and `--accept-terms` ("accepts the Developer Terms, Privacy Policy and usage pricing"). `--personal` does not remove the Developer Space requirement.
  - `forge developer-spaces list` says we are not a member of any space. `forge developer-spaces create` "creates a Developer Space, making you its admin and billing admin".
- **Developer Space docs** (create-developer-space, Dec 15 2025; billing-for-developer-spaces, Aug 25 2026):
  - "Every new Forge app must be created in a Developer Space".
  - During onboarding you "may be prompted to provide billing consent and set up a payment method".
  - Inside the free threshold the monthly cost is $0, and there is no fee for the space itself.
  - If usage ever exceeds the free threshold with no payment method: 14 days of retries, then the apps in the space stop working for customers.
  - A space can be deleted only when it has no apps.
- **Verdict:** PARTIAL. No payment is needed for the demo site. **Creating an app requires a Developer Space (with you as billing admin) and accepting usage pricing.** A card *may* be requested during onboarding. Expected cost at our scale: $0 (inside the free allowance).
- **Workaround / plan impact:** stay inside the free allowance, which our scale makes easy. **Do not use the Forge LLM API**: it costs money from the first call and its availability is unclear. Let the **Rovo agent** do the natural-language work, so it runs on the judges' Rovo, at no cost to us.

## S2. Is Rovo available on the dev site? Minimal `rovo:agent` with one action

- **Experiment (planned):** `forge create --template rovo-agent-rovo` → deploy → install on the demo site, then chat with the agent through "Browse agents". PENDING.
- **Result (DOCS):**
  - `rovo:agent` (rovo-agent page, Oct 2 2026) is not labeled Preview. Fields: `key`, `name` (max 30 chars), `description`, `icon`, `prompt` (string or `resource:`), `conversationStarters`, `actions`, `skills` (Preview), `followUpPrompt`.
  - Actions (`action` module): `key`, `name`, `function`, `actionVerb` (GET/CREATE/UPDATE/DELETE/TRIGGER), `description`, `inputs`. Data up to 5 MB.
    - **Automation-triggered agents will not run CREATE, UPDATE, DELETE or TRIGGER actions.**
    - Never trust inputs for authorization; use `context.accountId`.
  - Rovo needs Standard, Premium or Enterprise; it is not on Free. An org admin activates it. Demo sites include Rovo (enterprise editions). Traditional developer sites (go.atlassian.com/cloud-dev): Rovo availability is not stated.
- **Verdict:** PARTIAL (docs positive, hands-on pending).
- **Workaround:** use the **demo site** for development and the video. The judges' sites may lack Rovo; see S9.

## S3. `rovo:mcp`: can an external MCP client (Claude Code) call our tool?

- **Experiment (planned):** add a `rovo:mcp` module listing one action → deploy and install → enable it in admin → `claude mcp add --transport http fault-line https://mcp.atlassian.com/forge/<appId>` → `/mcp` → call the tool. PENDING.
- **Result (DOCS):** rovo-mcp page (Nov 24 2026), build-a-hello-world-rovo-mcp (Nov 23 2026):
  - The module is **Preview** ("fully supported", but with possibly shorter deprecation windows). Third-party client access is also Preview.
  - At most **one** `rovo:mcp` module per app. `tools` is a list of **action keys** (max 50, each key < 64 chars). Each tool is an ordinary `action` module.
  - The external endpoint is per app: **`https://mcp.atlassian.com/forge/<appId>`**, where `<appId>` is the UUID from `app.id`.
  - **Auth:** OAuth 2.1 consent. The user picks a site where the app is installed and exposure is enabled, reviews scopes and tools, and approves. Tools run with that user's permissions.
  - **Admin step (off by default):** admin.atlassian.com → Apps → Sites → *site* → Connected apps → the app → turn on the tools to expose. This is set per site.
  - The tools also appear to Rovo Studio custom agents (Tools → Add tools → Connected apps).
  - From **Jan 5 2027**, apps with `rovo:mcp` must define `app.rovo` metadata. That is after our deadline, but we add it anyway so judges testing later don't hit it.
- **Verdict:** PARTIAL (path documented, hands-on pending).
- **Workaround / plan impact:** the judges' instructions must include the admin toggle, with screenshots. `simulate_outage`, `who_can_cover` and `explain` become three `action` modules that the agent *and* the MCP server share, which is one implementation for both bonus prizes.

## S4. Teamwork Graph: what can we read, and can a connector write custom objects *and* relationships?

- **Experiment (planned):** (a) an echo query and one persisted Cypher query from a resolver; (b) a `graph:connector` calling `setObjects` and then `setRelationships` with our own type, to see whether it is accepted or rejected with `'type' is not valid.`. PENDING.
- **Result (DOCS):** call-the-teamwork-graph-api, scopes, persisted-cypher-queries, the teamwork-graph-connector module, relationship-operations, object-types, rate-limits, and limitations pages.
  - **Read:**
    - The Teamwork Graph API is **Preview**. No manifest module is needed; access comes from scopes `read:graph:<object>:<product>`, for example `read:graph:user:atlassian`, `read:graph:issue:jira`, `read:graph:page:confluence`. All of these scopes are read-only, and intermediate traversal types need scopes too. There is a cap of 50 scopes.
    - Calls: `api.asUser().requestTeamworkGraph(...)` (`@forge/api`) or `requestTeamworkGraph` (`@forge/bridge`), against `/gateway/api/graphql/twg`.
    - **New apps cannot run raw Cypher.** We must use curated queries or *persisted* Cypher queries, registered through the query builder (teamwork-graph.atlassian.com/query-builder) or `POST /gateway/api/twg/cypher-queries` `{appId, name, cypher, paramsSchema}`. Execution is `customQuery(queryKey, queryParams, first ≤ 25)`, so results page in 25s.
    - Documented example: `MATCH (user:AtlassianUser {ari:$userId})-[:atlassian_user_assigned_jira_work_item]->(item:JiraWorkItem) RETURN item`.
    - **A missing scope gives a *successful, empty* result, not an error.**
    - Installing an app with Teamwork Graph scopes needs an **org admin**.
  - **Write:**
    - Module `graph:connector`, **Jira installs only**. Scopes `write:object:jira`, `read:object:jira`, `delete:object:jira`. Package `@forge/teamwork-graph` (`import { graph, types } from '@forge/teamwork-graph'`).
    - An admin must create a *connection* (admin.atlassian.com → Connected apps → Connections). Writes need its `connectionId`, which we receive in `onConnectionChange`.
    - **Objects:** 27 *predefined* types (Document, Work item, Project, Space, Comment, …). **No custom object types are documented.**
    - **Relationships:** `graph.setRelationships({ relationships:[{from,to,type}], connectionId })`, max 100 per call. The type naming convention is `external-{source}-{action}-{target}`, and the docs say types "may need to be registered". **No documented way to define custom types such as "backup for".** Associations through `setObjects` (`issueIdOrKeys`, `atlassian:<type>`, max 500 per object) are documented.
    - Rate limit: setObject is 100 per request and 1,500 objects per minute. Relationship rate limits are not stated.
    - **No allowlist is mentioned**, but the read API is Preview and connectors are "under active development".
- **Verdict:** PARTIAL / AT RISK. Reading is feasible. Writing *our own* object and relationship types ("fragile", "backup for") is **not documented as possible**.
- **Workaround (to confirm hands-on):**
  1. Write findings as predefined **Document** objects (a "Fault Line resilience report" per fragile item). Each one is *associated* with the Jira work items it covers through `issueIdOrKeys` (documented), with `owners` and `createdBy` set to the people involved. That puts "fragile" into the graph using supported shapes.
  2. Try `setRelationships` with `external-document-backup-for-...` and log whether it is accepted. If it is rejected, "backup for" stays in our own store and is shown in our UI, and the write-up says so honestly.

## S5. Which person-work relationships can we read, and with which scopes?

- **Experiment:** `spikes/s5-scopes/` holds a manifest with **no** scopes and a function calling every endpoint we need, so that `forge lint` reports the exact required scope per endpoint. **`forge lint` also needs a login** (`Error: Not logged in`), so it is PENDING.
- **Result (DOCS):** scope reference pages (updated Nov 1 2024; Atlassian recommends classic scopes where available).

  | Relationship | Endpoint | Classic scope (expected) |
  |---|---|---|
  | assignee, reporter, creator, issue links, watchers, comments (as fields) | `GET /rest/api/3/search/jql?fields=…` | `read:jira-work` (+ `read:jira-user` for user details) |
  | who changed what | `/rest/api/3/issue/{key}/changelog` | `read:jira-work` |
  | commenters | `/rest/api/3/issue/{key}/comment` | `read:jira-work` |
  | watchers, worklogs | `/issue/{key}/watchers`, `/worklog` | `read:jira-work` |
  | issue links and link types | `issuelinks` field, `/rest/api/3/issueLinkType` | `read:jira-work` |
  | project lead, components | `/rest/api/3/project/search?expand=lead`, `/project/{key}/components` | `read:jira-work` |
  | Confluence page author, owner, versions (contributors) | `/wiki/api/v2/pages`, `/pages/{id}`, `/pages/{id}/versions` | `read:confluence-content.all` / granular `read:page:confluence` |
  | page comments (footer, inline) | `/wiki/api/v2/pages/{id}/footer-comments`, `/inline-comments` | `read:comment:confluence` / `read:confluence-content.all` |
  | page hierarchy | `/wiki/api/v2/pages/{id}/children` | `read:hierarchical-content:confluence` |
  | mentions | page body (`body-format=atlas_doc_format`, mention nodes carry an account id) | same as page read. **Unverified** |
  | likes | `/wiki/api/v2/pages/{id}/likes/users` | **unknown** (no likes scope found) |

  Emails are hidden by profile visibility unless `read:email-address:*` is granted. **We don't need emails** (account IDs are enough), so we don't request that scope.
- **Verdict:** PARTIAL until `forge lint` confirms each row.
- **Workaround:** none needed. Data comes from REST (GA, works on every site). The Teamwork Graph is an extra source, not the backbone; that's the key design decision from S4 and S9.

## S6. Full-page Custom UI with a 300-node graph: frame rate and bundle size

- **Module choice (DOCS):**
  - `jira:globalPage` is GA. It appears under **Apps** in Jira's navigation, supports Custom UI with `layout: blank` (full width), and has subpages. **Only one per app.** This is our primary module.
  - `confluence:globalPage` is the Confluence counterpart.
  - `global:fullPage` covers the entire page but is **Preview**, so a judge's site is a risk. We won't rely on it.
- **Experiment (HANDS-ON):** `spikes/s6-graph/`, using Vite 7.3.8 and d3-force on a 2D canvas.
  - Graph: 300 nodes (60 people, 160 issues, 80 pages) and 397 links, deterministic seed. Four "fragile" nodes pulse, so every frame repaints.
  - A frame-time probe runs with `requestAnimationFrame`. The first 500 ms are skipped, then frames are split into "simulating" (d3 still ticking) and "settled".
  - Served with `vite preview`, opened in Chrome 159 on this Windows laptop (2048×905 viewport, DPR 0.94), read out with `window.__s6`.
- **Result (two runs):**

  | Run | Phase | Frames | Avg FPS | p95 frame | Worst frame |
  |---|---|---|---|---|---|
  | 1 | simulating | 1379 | 100.0 | 7.1 ms | 4137.8 ms |
  | 1 | settled | 2671 | 143.1 | 7.1 ms | 27.9 ms |
  | 2 (reload) | simulating | 1356 | 93.2 | 7.1 ms | 1006.8 ms |
  | 2 (reload) | settled | 3001 | 143.5 | 7.1 ms | 34.8 ms |

  - The p95 of **7.1 ms per frame (about 140 FPS)** in both phases suggests the display refresh rate is the ceiling.
  - Each run had **one** very long frame (4.1 s and 1.0 s) in the simulating phase. These coincide with page load and with my automation tool attaching. I have not proven the cause, so they are reported as-is. The averages include them, which is why the simulating average is lower.
  - **Bundle:** 17,553 bytes in 3 files (JS 16,916 B, 6,908 B gzipped). The Forge limit is **100 MB and 5,000 files per resource**, 50 resources per app (limits-resource, Nov 16 2026).
  - Screenshot: `spikes/s6-graph/s6-local-run.jpg`.
- **Verdict:** **PASS** for local rendering performance and bundle size. **Caveat:** this was measured outside Atlassian's iframe, on one fast machine. Measure again inside `jira:globalPage` once we can deploy.
- **Notes for the build:**
  - Inline styles need `permissions.content.styles: ['unsafe-inline']`.
  - Front-end `invoke` requests are capped at **500 KB** and responses at **5 MB**, so the graph snapshot must stay compact.
  - Canvas 2D is enough at this scale; WebGL isn't needed.

## S7. Forge limits, and KVS vs SQL

Sources: limits-invocation (Sep 1 2026), limits-async-events (Feb 26 2026), limits-kvs-ce (Sep 28 2026), limits-sql (Dec 1 2025), limits-llm (Sep 30 2026), forge-platform-pricing (Nov 17 2026).

| Area | Limit |
|---|---|
| Invocation timeout | UI resolver 25 s; web trigger, **action** and agentConnector 55 s; async and scheduled consumers up to **900 s** (`timeoutSeconds`) |
| Memory | default 512 MB, max 1,024 MB; `/tmp` 512 MB |
| Payload | 5 MB per invocation; front-end invoke request 500 KB, response 5 MB |
| Rate | 1,200 per minute per user per install; 7,000 per minute and 300 per second per install |
| Async events | 50 events and 200 KB per push; 500 events per minute per install; delay up to 900 s; at-least-once delivery; 24 h retention |
| KVS | value 240 KiB; key 500 chars; 1,000 RPS per install; transactions of up to 25 ops; custom entities: 20 per app, 7 indexes each |
| Forge SQL | 1 GiB per install (prod), 256 MiB (staging), **128 MiB (dev)**; SELECT timeout 5 s, DML 10 s; 150 DML RPS; no foreign keys; GA status **not stated** |
| LLM API | 100 requests per minute and 500k tokens per minute per model; **no free allowance** |
| Scheduled triggers | 5 per app; only one at the five-minute interval |

- **Recommendation: KVS, with custom entities.**
  - The cascade engine loads the *whole* work graph into memory and simulates there. We never need server-side joins.
  - A graph of about 2,000 nodes fits in a few 240 KiB chunks, written in one transaction (≤ 25 ops).
  - Custom entities give us indexed lookups for scenarios, results and findings.
  - KVS is GA. SQL's GA status isn't stated, it adds migrations, and dev has a 128 MiB cap.
  - Revisit SQL only if we need ad-hoc relational queries over large real sites.
- **Long scans** (reading a real site's Jira and Confluence) run as **async event chains** (900 s each), not in the 25 s resolver.

## S8. Seeding: can the app create demo data, or do we need our own synthetic layer?

- **Result (DOCS):**
  - Creating issues (`POST /rest/api/3/issue`, `write:jira-work`) and pages (`POST /wiki/api/v2/pages`, `write:confluence-content`) is supported.
  - Creating projects needs `manage:jira-configuration`; whether an app may do it is unverified.
  - **No API lets an app create users.** An issue can only be assigned to *real* accounts, so a Jira project cannot represent a 60-person org on a judge's nearly empty site.
- **Verdict:** PARTIAL. Real data on an empty site is far too thin. **A synthetic layer is required.**
- **Design:**
  - The **"Northwind" dataset** (synthetic people, teams, vendors, issues, pages and links) is generated deterministically and stored in KVS. It is labeled **SYNTHETIC** everywhere it appears, and the engine runs on it with no Jira data at all.
  - **Optional "materialize" button**, behind human approval: creates a small labeled Jira project and Confluence space so the Rovo agent and the healing loop have real objects to act on.
  - **"Live" mode** reads the real site through REST (S5) and works the same way on a populated site.
- Hands-on (create one issue and one page from a resolver): PENDING.

## S9. Graceful degradation (judge sites without Rovo, MCP or Teamwork Graph)

- **Result (DOCS):**
  - **Rovo:** the `rovo.isEnabled()` bridge API (all Jira and Confluence modules) returns whether Rovo is on for the tenant, and `rovo.open({type:'forge', agentKey, …})` opens our agent. **What install does when Rovo is off is not documented** (fail, or install with the modules hidden).
  - **MCP:** off by default per site until an admin enables it. The app cannot see this, so it goes in the setup instructions.
  - **Teamwork Graph read:** a missing scope or feature returns **empty success**, so an empty result must not be read as "no risk". Probe with the documented `echo` query, and treat "echo OK but zero rows" as *unknown*, never as zero.
  - **Connector:** Jira only, and it needs an admin-created connection. `onConnectionChange` tells us when it exists; we store that flag in KVS.
  - **Install:** an app with Teamwork Graph scopes needs an **org admin** to install. Judges are admins of their own test site, but this goes in the setup instructions too.
- **Design rule:**
  - The **core** (hero view, cascade simulation, reason chains, the synthetic Northwind dataset, live REST reads) depends only on GA Jira and Confluence APIs and KVS. It never calls Rovo, MCP or Teamwork Graph on its critical path.
  - A **capability panel** probes each optional piece at load and shows **Available / Not enabled on this site / Unknown**, with a one-line "how to enable" for each.
- **Hands-on (planned):**
  1. Install on the demo site (Rovo on).
  2. Install on a traditional developer site from go.atlassian.com/cloud-dev (Rovo possibly absent), recording whether install succeeds with `rovo:agent` and `graph:connector` in the manifest.
  3. Use an admin toggle to deactivate Rovo on one site and record the app's behavior.

  PENDING the login.
