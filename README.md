# Fault Line

[![tests](https://github.com/bardhojorgo22-beep/fault-line/actions/workflows/tests.yml/badge.svg)](https://github.com/bardhojorgo22-beep/fault-line/actions/workflows/tests.yml)

**What breaks if one person leaves?** Fault Line shows which work only one person holds, plays their departure, and
drafts the handover.

**Website: <https://fault-line-alpha.vercel.app>** (public repositories need no account)\
**Handover agent: <https://fault-line-alpha.vercel.app/agent>** (the real examples there need nothing at all)

**New in the "Unfinished Business" week (21-27 December 2026):** the website itself, for public repositories and for
private ones you choose, the handover plan and the handover agent. Until then Fault Line was only a Jira app.
[Patch notes](PATCHNOTES.md).

**Entering the Sentry Agent Tracing Challenge:** the [handover agent](#the-handover-agent-traced-with-sentry) and its
Sentry tracing, written from 23 December 2026. The website's scanner it builds on, and the Jira app further down, came
before it.

![Before the week: the Jira app. After: the website mapping pallets/flask, today and without one contributor](docs/evidence/before-after.jpg)

- **Paste any public GitHub repository.** It reads the full commit history, works out who has really written each file
  (degree of authorship), and draws the files as a map. Pick a person and watch which files stall and which slow down
  as that spreads along real imports. Contributors are numbered, not named, unless you ask for names.
- **Private repositories:** sign in with GitHub, choose which ones it may read, and scan them. Their history and
  source code are read into the server's memory for the scan and not stored
  ([how it is built](docs/PRIVATE-REPOS.md)).
- **Get a handover plan:** folder by folder, who is flagged and why, a suggested successor, the files to write down
  first and a checklist, as a download.
- **Five saved examples** (flask, requests, tornado, express, click) work even if GitHub is unavailable, and the
  fictional company from the original app runs entirely in your browser.

## The handover agent, traced with Sentry

![What leaves with them? A handover agent that shows the line behind each claim: a tornado code comment that says "I don't really understand why. This deadlock happens every time in CI", a claim the second reader struck out, and the steps of a run](docs/evidence/dev-cover.png)

Pick a public repository and one contributor. An agent (Google Gemini, free tier) reads the files only they are counted as author of,
their history, what imports them and who else has touched them, and writes a handover brief: what is at risk, what the
code does, what to ask before they go and who should take over. **A program then checks every citation** against the
repository: the file must have been read and the quote must be in it, the commit must exist and have been retrieved,
the successor must be an active person who changed a cited file. **A second model then reads each claim beside its
quotes** and says whether they show it, because a real quote can still show nothing. What fails either check is sent
back once, then thrown out, and the page shows what was thrown out. A second attempt can only add to what passed.
When only one model is available on the free tier it does the second reading itself, and the page says so.

- **Follow-up questions** (two fixed ones, so no typed text reaches the model) are further turns of the same
  conversation, checked the same way. A saved run shows its recorded answers and the spans sent to Sentry
  ([one run's spans, drawn](docs/evidence/trace-anatomy.png)).
- **Every run is one Sentry trace:** the browser's request, the repository scan, each model call (tokens, latency,
  errors), each tool call (arguments, result, errors), each wait for the rate limit, and the check, with
  `claims_total`, `claims_with_evidence` and `claims_unsupported`, and the second reader as an agent of its own with
  `claims_shown` and `claims_not_shown`; each of its readings is a `gen_ai.decide` span. Runs carry a conversation ID for Sentry
  Conversations, and the agent's version as the release, so versions can be compared. A refused claim also becomes a
  warning Issue, and claims, refusals, runs and quota refusals are counted as metrics.
- **What the traces led to:** [AGENT_LOG.md](AGENT_LOG.md), with trace IDs and the before/after table from a fixed set
  of three repositories (`node scripts/agent-testset.mjs`).
- **Watching it:** [one dashboard and one monitor](docs/SENTRY-DASHBOARD.md) in Sentry (evidence quality, model
  latency and tokens, and an alert when a day's free quota is spent).
- **Measured, with limits:** [`eval/`](eval/README.md) runs version 39 on 14 public repositories, 3 runs each, 6 of
  them never tuned on. Claims fully shown by their quotes: 59% (development) and 64% (held out), by a model grader. Version 44 (the live one, 46, differs from it by one small fix) ran once on each of 15 other
  repositories: 140 of 154 claims passed the checks, about the same as the version before it (136 of 151).
- **Public repositories only.** The endpoint reads no cookie and holds no GitHub token, so a private repository is
  simply "not found". Email addresses, and the names and handles found in the history, are removed before anything
  reaches the model or Sentry; from file paths, only full names and GitHub handles are. A contributor's first name or
  surname written on its own, in a file or a commit message, is **not** removed, and reaches both. The repository's
  owner and name are sent as they are, and a very short name, or the name of someone who appears only inside a file,
  can slip through (`scripts/agent-privacy-check.mjs` checks the tool output). The free model tier may use what it is
  sent to improve Google's products.
- **Guard rails:** a one-use signed ticket with a small proof of work, four live runs an hour and ten a day per visitor, 60 a day in all,
  one at a time, hard caps on turns, tool calls and tokens, waits and model fallback for the free tier's limits, and no
  live runs from the EU, UK or Switzerland (Google's terms for the free tier). The saved runs have no limits. The run
  counters live in each server instance's memory, so they are a brake, not a wall: the hard ceiling is the free quota,
  and no billing is attached to the key.
- **Code:** `api/agent.js`, `api/_lib/agent/`, `api/tunnel.js`, `web/agent.html`, `web/src/agent*.js`,
  `web/src/trace.js`, `scan/test/agent.test.js`, `scan/test/tunnel.test.js`.

### Architecture

```mermaid
flowchart TB
  B["Browser: the /agent page"]
  subgraph V["Vercel functions, plain Node"]
    SC["/api/scan: who wrote what"]
    AG["/api/agent: the tool-calling loop"]
    CK["Check 1, a program: are the quote and the commit real?"]
    TU["/api/tunnel"]
  end
  GH[("GitHub: history and files over HTTPS")]
  W["Gemini writer: 3.5 Flash-Lite, with fallbacks"]
  J["Gemini judge, the second reader: 3.1 Flash-Lite"]
  S[("Sentry: traces, Issues, metrics")]

  B -->|"1: repository"| SC
  B -->|"2: repository and contributor"| AG
  AG -->|"steps, then the brief"| B
  SC -->|"fetch"| GH
  AG -->|"fetch"| GH
  AG <-->|"tool calls and results"| W
  AG -->|"what the writer filed"| CK
  CK -->|"claims that passed"| J
  J -->|"shown, partly, not shown"| AG
  B -.->|"click span"| TU
  TU -.-> S
  AG -.->|"spans, refusal Issues, counters"| S
```

The website's map and handover plan use the same scanner through `/api/scan` (and `/api/private-scan` after a GitHub
sign-in). Neither calls Gemini or Sentry.

## What was there before, and what is new

| | When | What |
|---|---|---|
| Jira app | 11 to 13 December 2026 (up to commit `50f221a`) | The cascade engine, the Atlassian Forge app, the demo company |
| Website | from 22 December 2026 | Public and private repository scanning, the map, the handover plan, deployed on Vercel |
| Handover agent and Sentry tracing | from 23 December 2026 | Everything in the section above |

The agent builds on the website's scanner (who wrote what, imports, contributor numbering).

**Built with:** [`@sentry/node` and `@sentry/browser`](https://github.com/getsentry/sentry-javascript) (MIT), the
[Gemini API](https://ai.google.dev/) over plain HTTP, [Vite](https://vite.dev/) (MIT), the fonts Bricolage Grotesque,
Public Sans and JetBrains Mono from [Fontsource](https://fontsource.org/) (SIL Open Font License), and the
degree-of-authorship model of Avelino, Passos, Hora and Valente. The saved agent runs quote short lines from
[pallets/click](https://github.com/pallets/click) and [pallets/flask](https://github.com/pallets/flask) (BSD-3-Clause),
[psf/requests](https://github.com/psf/requests) and [tornadoweb/tornado](https://github.com/tornadoweb/tornado)
(Apache-2.0) and [fastify/fastify](https://github.com/fastify/fastify) (MIT). Written with AI coding tools (Claude Code for most code,
Claude for planning and review).

> **Honesty note:** this is a **heuristic** built from commit history, not a measurement of what anyone knows. How it
> works and what it cannot see: [docs/REPO-MODEL.md](docs/REPO-MODEL.md). How it was checked, including where it is
> wrong: [docs/VALIDATION.md](docs/VALIDATION.md).

The website and the agent were added in the "Unfinished Business" week (21-27 December 2026) on top of the existing
Jira app; see [PATCHNOTES.md](PATCHNOTES.md).

## Run it locally (Node 24)

```bash
npm --prefix web ci && npm --prefix api ci
npm --prefix web run build && npm --prefix web run serve    # http://localhost:4317
npm --prefix scan test                                      # website and agent tests
```

The saved examples and saved agent runs need nothing else. For live agent runs, set `GEMINI_API_KEY` (a free key from
Google AI Studio) before `serve`, and `SENTRY_DSN` to have them traced.

# The Jira app (Atlassian Forge)

Find out which person your team can least afford to lose, before they're out. In Jira, Fault Line reads who actually works on what in Jira and Confluence (assignees, reporters, commenters, page authors and editors, and the links between them), finds work and knowledge that only one person holds, and simulates "what if this person, team or vendor is suddenly unavailable?" through the work graph. Every affected item comes with a chain of reasons you can follow.

Built on [Atlassian Forge](https://developer.atlassian.com/platform/forge/) for Codegeist 2026 (category: Apps for Software Teams).

> **Honesty note:** The cascade model is a **heuristic**, not a measurement: it shows the consequences of the assumptions listed in [docs/ENGINE.md](docs/ENGINE.md#engine-model). All demo data (the fictional software company "Tarnwick Labs", name set in `app/src/engine/org.js`) is **synthetic** and labelled that way everywhere it appears.

## What it does

![The Briefing on the demo company: the story sentence, the "Play the failure" button, the ranked list "Who your team can least afford to lose", and the map underneath (production 2.5.0, opened through the install link)](docs/evidence/2026-12-13-prod-2.5.0-link-demo-landing.png)

- **The Briefing (the first thing you see):** one sentence that names the biggest risk and what breaks, for example *"If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-21. 12 of those have only ever been touched by Priya Raman."* (demo company; it is dated as of 2026-12-14 in `app/src/engine/seed.js`, so everyone sees these same numbers). Next to it, a ranked list **"Who your team can least afford to lose"**: the top five people plus the worst whole-team scenario, each with a bar and a plain line ("stalls 14, delays 25; only person on 6 pages"), ranked by work items affected. Pressing a row (mouse, or Enter/Space from the keyboard) plays that scenario on the map. Every number comes from the same engine run as the map; nothing is typed in by hand. The **?** next to the one-line "why" opens how Fault Line finds these dependencies.
- **Play the failure (one button under the Briefing story):** "▶ Play the failure: what if Priya Raman leaves?", always naming the Briefing's top person. That person fades out, the cascade spreads along the real reason chains over about 7 seconds, and a live counter (stalled, delayed, missing a due date) counts up to the engine's own numbers, ending on the headline. The side panel's numbers stay hidden until the sequence ends. **Replay** plays it again, **Escape** stops it, and with reduced motion turned on it jumps straight to the end.
- **Before / after (in any scenario):** two small maps side by side, "Today" and "The day after <person> is gone". That person's connections are drawn dashed red and drop away, with the same numbers as the scenario (demo company, Priya Raman: 767 connections today, 70 lost, 14 stalled, 25 delayed).
- **Map (under the Briefing, as the proof):** people, work items and pages. Work only one person holds is drawn in amber; people are sized by the critical work only they hold. A resilience score (0–100; high = critical work is shared by several people, low = it depends on one person) sits beside it.
- **Scenarios:** press a Briefing row, a person on the map, or a preset ("<person> is out tomorrow", "Team <team> is unavailable", "Vendor <vendor> pulls out"). The cascade ripples outward in reason-chain order, and a time scrubber plays the days until due dates are missed.
- **Explain:** click any affected item to see why: the chain of edges from the item back to the people removed.
- **Heal (with your approval, in a person scenario):** "Suggest handovers" proposes a backup per item and shows the before/after score. Only after you confirm the exact list does it create unassigned, labelled handover tasks in Jira, and they can be removed again in one step.
- **Two datasets:** *Demo company* (synthetic, works on any site, needs no data) and *This site* (a scan of your own Jira and Confluence). On a nearly empty site, **Demo data…** creates the synthetic company as real Jira work items in a project you choose, after a confirmation.
- **Rovo agent and MCP tools:** the same five actions (find fragile spots, simulate outage, explain impact, who can cover, publish findings) are available to the Fault Line Rovo agent and to external MCP clients.
- **Teamwork Graph (write only, and a small part of the app):** on request, Fault Line publishes a scenario's findings to the graph as documents linked to the affected work items. It does **not** read the Teamwork Graph: everything it analyses (work items, links, pages, comments) comes from the Jira and Confluence REST APIs. The install screen still lists three Teamwork Graph permissions ("create and update", "view" and "delete" objects; the scopes `write:object:jira`, `read:object:jira` and `delete:object:jira`). Fault Line requests them for its connector, the part that publishes these finding documents. Its code only creates and deletes its own finding documents and never fetches objects from the graph. We dropped the graph read permissions because they require an organization admin to install, and judges and most teams install as site admins. So "Team X is unavailable" scenarios use the demo company's teams, not real teams from your site.

## For judges: install and try it

These steps were checked through the real install link on 2026-12-13, last on production 2.5.0, on a second, Jira-only site, by an account that is site admin but not org admin (see `docs/RELEASE.md` part C and DEVLOG). Only steps 1–3 are needed to see the app; the rest are optional.

**You need:** a Jira Cloud site where you are a site admin (Confluence optional; Rovo optional).

1. **Install:** open the [installation link](https://developer.atlassian.com/console/install/4b1b98e7-d930-432a-a6c5-5b600b7ce319?signature=AYABeEcpGAy3DY9n86C46kdN%2B78AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgfg8jA7ZJSIpc1hcnEDCyQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDPlUQ7GCSFTg%2F2tgSAIBEIA7CA5wHHW3ie2X%2FsnuSpfRaWOYknKa3hiFZbS3eIkWOkrkoHbLSkrPtrEhDx7UXqeMt0NZYZbkZFB0lz8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHXOgUTo%2FUPMf0sp2h5DBX8AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMTRmn8V5ohtildJRJAgEQgDunvqV9Pp3zPDGTnFzMRxb2vaYy6iUiYrQ62GCRf9Fkj9UYBmx4ple4mAI4dsVKAsxQx3KQInpu9QYa3wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVsqrr%2BIRddN3fX%2BgU4gg34AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwNoRyYJmU4jc61QuACARCAO0v6vJQBZMLPEaRaYK3SXh2%2F%2FGRK6GZFqHxWn5dwYPuXRIpt4yoIPZ9DPeZvo9QHFGCBSfh2DOxbDp5%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAE5R%2FyeYBF%2Ft7ziJcQ9tUHr%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLaOropbULyCGW3itQINVKDyp2fwdScIqqQ1ztaP1%2Bzmo3QbnzXQgxxG1ZR%2FT%2BeIxZxnDmVxlT1Q01ozww2z%2BuwOmY%3D&product=jira&product=confluence) → **Get app** → choose your site (the list shows only sites you administer) → **Install**. Jira is required; **Confluence is an optional checkbox**, so leave it unticked on a Jira-only site. It takes about 40 seconds. A **site admin** can install it; **no organization admin is needed**. On a site without Confluence, the Confluence parts stay empty and **Demo data…** creates work items only, no pages.
2. **Open it:** Jira sidebar → **Apps** → **Your apps** → **Fault Line**. A loading screen (the logo and "Loading Fault Line…") shows first, then the demo company with the Briefing at the top. On repeat opens the loading screen appeared within 76–324 ms and the map within about 0.9–2.2 s; the first open after a deploy or a long pause was slower (loading screen at about 2.8 s, map at about 5 s, measured through the install link on 2026-12-13).
3. **See it work with no data at all:** the **demo company** needs no data on your site. Read the Briefing sentence and press **▶ Play the failure** to watch the cascade and the live counter (about 7 seconds). Then press the top row of "Who your team can least afford to lose" (or the preset "Priya Raman is out tomorrow"), drag the time scrubber, click an affected item to read its reason chain, and press **⇆ Before / after** in the side panel to see today's map next to the day after that person is gone. Everything here is synthetic.
4. **(Optional) Demo data as real Jira objects:** you can skip this; step 3 already shows everything. If you want the demo company as real work items on your site: create an empty project first (any template), then **Demo data…** → choose that project (the list shows only projects you can create work items in) → **Continue** → the confirmation names the project and says how many work items will be created (150) → **Create**. It takes about two minutes. Then **Scan and show this site**. The items are dated from the day you load them and mix with anything else on your site, so the numbers under **This site** differ from the demo company's. Remove it again with **Demo data… → Remove demo data** ("Deleted N demo work item(s) from KEY"): it deletes only the items it created that still carry the label `fault-line-synthetic`.
   - On a newly created site, Jira can refuse bulk writes for a while ("Tenant is restricted"; we saw it once, on 2026-12-13, and the same site accepted the full 150 later that day). Fault Line then stops, says **Stopped** with Jira's message, and keeps a record of what it created, so **Remove demo data** cleans up exactly those items. Try again later.
5. **(Optional) Your own data:** **This site → Scan this site**. The scan covers the 1000 most recently updated work items (it shows "N of M" while it runs; about 2.5 minutes for 1000 items, measured on our development site (the largest real scan took 144.9 s)) and resumes if you close the page. Everyone sees only the items they can open.
6. **(Optional) Rovo:** if Rovo is on for your site, press **Ask the agent** at the top of the page (or open Rovo chat → agents → **Fault Line**) and try a conversation starter. Asked for fragile spots, it gives the Briefing's sentence and ranked list with the same numbers as the page.
7. **(Optional) MCP:** a site admin enables the tools in admin.atlassian.com → Apps → Sites → *your site* → Connected apps → Fault Line (off by default). Then connect an MCP client to `https://mcp.atlassian.com/forge/4b1b98e7-d930-432a-a6c5-5b600b7ce319` and approve the consent screen. Tool names may carry an environment suffix. Verified on development; the production build has the same code, but this step was not run against production.
8. **(Optional) Publish findings to the Teamwork Graph:** an admin creates a connection for the Fault Line connector in admin.atlassian.com → Connected apps → Connections. Then ask the agent (or MCP) to publish a scenario's findings for **This site**; Rovo asks you to review before anything is written. The demo company has nothing to publish: it has no real work items to link to, so the action refuses it. **Verified on production** on our own site with its real data: on 2.2.0 (2026-12-13), after an admin connected the connector, the agent published 25 findings and the connector's object count in admin.atlassian.com went from 0 to 25; on 2.3.0 (2026-12-13) the agent again reported "published 25 findings" (the object count was not re-checked after that run). Earlier, on development (2026-12-12), also 25.
9. **Capabilities:** the **?** button at the top right → About shows which optional pieces (Rovo, MCP, Teamwork Graph connector) are available on your site. The core never depends on them.

**What it reads:** Jira work items (fields, links, comments, who can browse each item), projects and users; Confluence pages, versions and comments. Nothing from the Teamwork Graph (the "view objects" permission on the install screen comes with the connector; see "What it does" above). **What it writes, only when you confirm:** synthetic demo work items (and, if Confluence is installed, one labelled demo page tree), handover tasks, and (if you publish) finding documents in the Teamwork Graph. It never assigns anyone and sends no messages of its own; Jira's own notification settings still apply to work items it creates.

**Permissions (scopes):** `read:jira-work`, `read:jira-user`, `write:jira-work`, `read:page:confluence`, `read:space:confluence`, `read:comment:confluence`, `read:confluence-user`, `write:page:confluence`, `write:object:jira`, `read:object:jira`, `delete:object:jira`, `storage:app`.

## Build from source (developers; verified 2026-12-13 by a fresh clone of tag `v1.3.0` (production 2.5.0): 121 tests pass, `forge lint` "No issues found."; see DEVLOG)

Prerequisites (verified on WSL Ubuntu): Node.js 24.x (we use 24.22.3 through nvm) and the Forge CLI (`npm install -g @forge/cli`, verified with 16.1.0).

1. Log the Forge CLI in. Keep credentials **outside** the repo, for example in `~/.config/fault-line/forge.env` (chmod 600), and source it in every shell or script that calls `forge` (non-interactive shells don't load it on their own):
   ```
   export FORGE_EMAIL="you@example.com"
   export FORGE_API_TOKEN="<Atlassian API token with Forge scope>"
   ```
   Check with `forge whoami`.
2. Forge apps must belong to a **Developer Space**: `forge developer-spaces list`, or `forge developer-spaces create "<name>"` (this makes you its billing admin; usage inside the free allowance costs $0).
3. The `app.id` in `app/manifest.yml` belongs to the original author. To deploy your own copy, run `forge register` inside `app/`.
4. Install, test and build:
   ```
   cd app
   npm ci
   npm --prefix static/app ci   # before the tests: the map tests use the UI's d3-force
   npm test
   npm run build:ui
   forge lint
   ```
5. Deploy and install (a demo site is the simplest target: `forge site provision`):
   ```
   forge deploy --non-interactive -e development
   forge install --non-interactive --demo-site -p Jira -e development --confirm-scopes
   forge install --non-interactive --demo-site -p Confluence -e development --confirm-scopes
   ```
   If you changed scopes, `forge deploy` asks for `--approve MAJOR_VERSION_RULE`, and then `forge install --upgrade …`.
6. Open Jira → **Apps** → **Fault Line**.

## Run the engine locally (no Atlassian account needed)

The cascade engine in `app/src/engine/` is plain JavaScript with no Forge dependency.

```bash
cd app
npm test                                   # engine tests: hand-computed graphs, properties, adapter fixtures
npm run simulate -- --remove priya         # remove one person from the SYNTHETIC demo company
npm run simulate -- --team payments        # remove a whole team
npm run simulate -- --vendor lumen         # remove a vendor's contractors
npm run simulate -- --rank                 # simulate everyone, rank by impact
npm run simulate -- --remove priya --json --config '{"rampUpDays":10}'
```

## Engine model

The cascade model, its formulas and every default assumption are in [docs/ENGINE.md](docs/ENGINE.md#engine-model).

## License

MIT, see [LICENSE](LICENSE).
