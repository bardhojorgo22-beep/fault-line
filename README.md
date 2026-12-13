# Fault Line

Find out which person your team can least afford to lose, before they're out. Fault Line reads who actually works on what in Jira and Confluence (assignees, reporters, commenters, page authors and editors, and the links between them), finds work and knowledge that only one person holds, and simulates "what if this person, team or vendor is suddenly unavailable?" through the work graph. Every affected item comes with a chain of reasons you can follow.

Built on [Atlassian Forge](https://developer.atlassian.com/platform/forge/) for Codegeist 2026 (category: Apps for Software Teams).

> **Honesty note:** The cascade model is a **heuristic**, not a measurement: it shows the consequences of the assumptions listed under "Engine model" below. All demo data (the fictional software company "Tarnwick Labs", name set in `app/src/engine/org.js`) is **synthetic** and labelled that way everywhere it appears.

## What it does

![The Briefing on the demo company: the story sentence, the ranked list "Who your team can least afford to lose", and the map underneath (production 2.3.0)](docs/evidence/video/03-briefing-demo-1216px.png)

- **The Briefing (the first thing you see):** one sentence that names the biggest risk and what breaks, for example *"If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-21. 12 of those have only ever been touched by Priya Raman."* (demo company; it is dated as of 2026-12-14 in `app/src/engine/seed.js`, so everyone sees these same numbers). Next to it, a ranked list **"Who your team can least afford to lose"**: the top five people plus the worst whole-team scenario, each with a bar and a plain line ("stalls 14, delays 25; only person on 6 pages"), ranked by work items affected. Pressing a row (mouse, or Enter/Space from the keyboard) plays that scenario on the map. Every number comes from the same engine run as the map; nothing is typed in by hand. The **?** next to the one-line "why" opens how Fault Line finds these dependencies.
- **Map (under the Briefing, as the proof):** people, work items and pages. Work only one person holds is drawn in amber; people are sized by the critical work only they hold. A resilience score (0–100; high = critical work is shared by several people, low = it depends on one person) sits beside it.
- **Scenarios:** press a Briefing row, a person on the map, or a preset ("<person> is out tomorrow", "Team <team> is unavailable", "Vendor <vendor> pulls out"). The cascade ripples outward in reason-chain order, and a time scrubber plays the days until due dates are missed.
- **Explain:** click any affected item to see why: the chain of edges from the item back to the people removed.
- **Heal (with your approval, in a person scenario):** "Suggest handovers" proposes a backup per item and shows the before/after score. Only after you confirm the exact list does it create unassigned, labelled handover tasks in Jira, and they can be removed again in one step.
- **Two datasets:** *Demo company* (synthetic, works on any site, needs no data) and *This site* (a scan of your own Jira and Confluence). On a nearly empty site, **Demo data…** creates the synthetic company as real Jira work items in a project you choose, after a confirmation.
- **Rovo agent and MCP tools:** the same five actions (find fragile spots, simulate outage, explain impact, who can cover, publish findings) are available to the Fault Line Rovo agent and to external MCP clients.
- **Teamwork Graph (write only, and a small part of the app):** on request, Fault Line publishes a scenario's findings to the graph as documents linked to the affected work items. It does **not** read the Teamwork Graph: everything it analyses (work items, links, pages, comments) comes from the Jira and Confluence REST APIs. We dropped the graph read permissions because they require an organization admin to install, and judges and most teams install as site admins. So "Team X is unavailable" scenarios use the demo company's teams, not real teams from your site.

## For judges: install and try it

These steps were checked through the real install link on 2026-12-13, last on production 2.3.0, on a second, Jira-only site, by an account that is site admin but not org admin (see `docs/RELEASE.md` part C and DEVLOG). Only steps 1–3 are needed to see the app; the rest are optional.

**You need:** a Jira Cloud site where you are a site admin (Confluence optional; Rovo optional).

1. **Install:** open the [installation link](https://developer.atlassian.com/console/install/4b1b98e7-d930-432a-a6c5-5b600b7ce319?signature=AYABeEcpGAy3DY9n86C46kdN%2B78AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgfg8jA7ZJSIpc1hcnEDCyQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDPlUQ7GCSFTg%2F2tgSAIBEIA7CA5wHHW3ie2X%2FsnuSpfRaWOYknKa3hiFZbS3eIkWOkrkoHbLSkrPtrEhDx7UXqeMt0NZYZbkZFB0lz8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHXOgUTo%2FUPMf0sp2h5DBX8AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMTRmn8V5ohtildJRJAgEQgDunvqV9Pp3zPDGTnFzMRxb2vaYy6iUiYrQ62GCRf9Fkj9UYBmx4ple4mAI4dsVKAsxQx3KQInpu9QYa3wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVsqrr%2BIRddN3fX%2BgU4gg34AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwNoRyYJmU4jc61QuACARCAO0v6vJQBZMLPEaRaYK3SXh2%2F%2FGRK6GZFqHxWn5dwYPuXRIpt4yoIPZ9DPeZvo9QHFGCBSfh2DOxbDp5%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAE5R%2FyeYBF%2Ft7ziJcQ9tUHr%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLaOropbULyCGW3itQINVKDyp2fwdScIqqQ1ztaP1%2Bzmo3QbnzXQgxxG1ZR%2FT%2BeIxZxnDmVxlT1Q01ozww2z%2BuwOmY%3D&product=jira&product=confluence) → **Get app** → choose your site (the list shows only sites you administer) → **Install**. Jira is required; **Confluence is an optional checkbox**, so leave it unticked on a Jira-only site. It takes about 40 seconds. A **site admin** can install it; **no organization admin is needed**. On a site without Confluence, the Confluence parts stay empty and **Demo data…** creates work items only, no pages.
2. **Open it:** Jira sidebar → **Apps** → **Your apps** → **Fault Line**. It opens on the demo company, with the Briefing at the top.
3. **See it work with no data at all:** the **demo company** needs no data on your site. Read the Briefing sentence, then press the top row of "Who your team can least afford to lose" (or the preset "Priya Raman is out tomorrow"), drag the time scrubber, and click an affected item to read its reason chain. Everything here is synthetic.
4. **(Optional) Demo data as real Jira objects:** you can skip this; step 3 already shows everything. If you want the demo company as real work items on your site: create an empty project first (any template), then **Demo data…** → choose that project (the list shows only projects you can create work items in) → **Continue** → the confirmation names the project and says how many work items will be created (150) → **Create**. It takes about two minutes. Then **Scan and show this site**. The items are dated from the day you load them and mix with anything else on your site, so the numbers under **This site** differ from the demo company's. Remove it again with **Demo data… → Remove demo data** ("Deleted N demo work item(s) from KEY"): it deletes only the items it created that still carry the label `fault-line-synthetic`.
   - On a newly created site, Jira can refuse bulk writes for a while ("Tenant is restricted"; we saw it once, on 2026-12-13, and the same site accepted the full 150 later that day). Fault Line then stops, says **Stopped** with Jira's message, and keeps a record of what it created, so **Remove demo data** cleans up exactly those items. Try again later.
5. **(Optional) Your own data:** **This site → Scan this site**. The scan covers the 1000 most recently updated work items (it shows "N of M" while it runs, about 2.5 minutes for 1000) and resumes if you close the page. Everyone sees only the items they can open.
6. **(Optional) Rovo:** if Rovo is on for your site, press **Ask the agent** at the top of the page (or open Rovo chat → agents → **Fault Line**) and try a conversation starter. Asked for fragile spots, it gives the Briefing's sentence and ranked list with the same numbers as the page.
7. **(Optional) MCP:** a site admin enables the tools in admin.atlassian.com → Apps → Sites → *your site* → Connected apps → Fault Line (off by default). Then connect an MCP client to `https://mcp.atlassian.com/forge/4b1b98e7-d930-432a-a6c5-5b600b7ce319` and approve the consent screen. Tool names may carry an environment suffix.
8. **(Optional) Publish findings to the Teamwork Graph:** an admin creates a connection for the Fault Line connector in admin.atlassian.com → Connected apps → Connections. Then ask the agent (or MCP) to publish a scenario's findings for **This site**; Rovo asks you to review before anything is written. The demo company has nothing to publish: it has no real work items to link to, so the action refuses it. **Verified on production** on our own site with its real data: on 2.2.0 (2026-12-13), after an admin connected the connector, the agent published 25 findings and the connector's object count in admin.atlassian.com went from 0 to 25; on 2.3.0 (2026-12-13) the agent again reported "published 25 findings" (the object count was not re-checked after that run). Earlier, on development (2026-12-12), also 25.
9. **Capabilities:** the **?** button at the top right → About shows which optional pieces (Rovo, MCP, Teamwork Graph connector) are available on your site. The core never depends on them.

**What it reads:** Jira work items (fields, links, comments, who can browse each item), projects and users; Confluence pages, versions and comments. Nothing from the Teamwork Graph. **What it writes, only when you confirm:** synthetic demo work items (and, if Confluence is installed, one labelled demo page tree), handover tasks, and (if you publish) finding documents in the Teamwork Graph. It never assigns anyone and sends no messages of its own; Jira's own notification settings still apply to work items it creates.

**Permissions (scopes):** `read:jira-work`, `read:jira-user`, `write:jira-work`, `read:page:confluence`, `read:space:confluence`, `read:comment:confluence`, `read:confluence-user`, `write:page:confluence`, `write:object:jira`, `read:object:jira`, `delete:object:jira`, `storage:app`.

## Build from source (developers; verified 2026-12-13 by a fresh clone of tag `v1.1.0`: 88 tests pass, `forge lint` "No issues found."; see DEVLOG)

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
   npm test
   npm --prefix static/app ci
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

## Engine model (formulas)

Every assumption lives in one object: `DEFAULT_CONFIG` in `app/src/engine/config.js`. Overrides are validated, so unknown keys are rejected.

**Graph.** People, work items (Jira issues) and docs (Confluence pages). Edges:
- person→work: `assignee`, `reporter`, `commenter`
- person→doc: `author`, `editor`
- work→work: `blocks`, `depends_on`, `relates`
- work→doc: `linked`

**Contribution score** of a person on an item = Σ `contributionWeights[type]` × edge weight. Default weights:
- assignee 5
- author 4
- reporter 1
- commenter 1 (per comment)
- editor 1 (per version)

**Knowledge concentration** of an item = the top contributor's score ÷ the total score. The **sole-contributor flag** is set when the item has exactly one contributor.

**Backup candidates** for an item are people who weren't removed and who contributed to the item's neighbours, ranked by their summed score on those neighbours. Each candidate records the edges that make them a candidate. Neighbours are:
- for work: dependency neighbours in both directions, `relates` items, and linked docs;
- for a doc: sibling docs linked from the same work item.

**Criticality.**
- Open work = priority weight + urgency + 0.5 × min(10, transitive open dependents).
  - Priority weight runs from Highest = 5 down to Lowest = 1.
  - Urgency is +2 if the item is due within 14 days (or overdue), +1 if due within 30.
- Done work = 0.
- Doc = 0.5 × the highest criticality among the open work that links to it.

**Cascade (remove a person, a team or a vendor).**
1. An item whose contributors were **all** removed:
   - Work **stalls on day 0** if it has no backup candidate. With a candidate, it is delayed by `rampUpDays` (5).
   - A doc becomes **orphaned**. Open work linking to it loses `docLossDays` (5), or `docRampUpDays` (2) if the doc has a backup candidate.
2. An item with **some** contributors removed is *weakened*. Its delay = round(`knowledgeLossDays` × lost share). The default `knowledgeLossDays` is 0, so the remaining contributors absorb the loss.
3. Delay flows **downstream** along `blocks` / `depends_on`:
   - downstream delay = max(own delay, upstream delay − `dependencySlackDays`);
   - work downstream of a stalled item is also stalled;
   - finished work never slips.
4. An item is **at risk** when all of these hold:
   - it has a due date and a delay;
   - remaining days + delay > days to the due date;
   - it was not already late before the scenario.

   It records the date it misses (`slipDate`, `slipsOnDay`) and by how many days.
5. Every affected item stores `reasons[]`. Each reason has:
   - a `path` that starts at the item and ends at a removed person;
   - the exact `edges` that link each step;
   - a one-sentence explanation.

**Scenario impact (0–100)** = 100 × Σ(criticality × min(1, delay ÷ 30)) ÷ Σ criticality, over open work. A stall counts as 1.

**Resilience score (0–100)** = 100 × (1 − Σ(criticality × fragility) ÷ Σ criticality), over open work and docs. An item's fragility is:
- 1 if it has no contributors, or one contributor and no backup;
- 0.5 if it has one contributor and a backup;
- otherwise 0.5 × (concentration − 0.5) ÷ 0.5 when concentration is above 0.5, and 0 when it isn't.

**Healing (heuristic).** An approved handover is modelled as the backup gaining `handoverWeight` (3) of contribution on the item; the before/after scores re-run the same cascade.

**Live data.** `app/src/engine/adapter.js` builds the same graph from Jira REST v3 and Confluence REST v2 responses: issues, issue links, comments, remote links to pages, and page authors, versions and comments. It is a pure transform, tested with fixtures.

## License

MIT, see [LICENSE](LICENSE).
