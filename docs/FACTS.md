# Fault Line: verified facts for the Devpost text

One page, current as of **2026-12-13 ~19:55 (Tirana), production 2.5.0**. Every row was checked in the repo, DEVLOG or on the live build; the evidence is next to it (images are in `docs/evidence/`). Anything not checked is listed under **UNVERIFIED** at the end: don't use those as facts.

## The build

| Fact | Evidence |
|---|---|
| **Production runs 2.5.0**, deployed 2026-12-13 ~19:20 from tag `v1.3.0` (`9650953`), built from a fresh clone. It adds the visual upgrade (design tokens, logo, map glow-up, Play the failure, Before / after, loading screen) to 2.4.0, with no scope change. **Feature freeze** for the app code from here: bug fixes only | DEVLOG 2026-12-13 19:55 |
| **121 tests pass, 0 fail.** Command: `cd app && npm ci && npm --prefix static/app ci && npm test` (`node --test` over `src/engine/test` and `src/test`). Fresh clone of `v1.3.0`: `ℹ tests 121 ℹ pass 121 ℹ fail 0`; `forge lint`: "No issues found." | DEVLOG 2026-12-13 19:55 |
| **No web font, CDN script or remote image** in the 2.5.0 bundle: the built `index.html` loads only local files; 0 `url(`, `@import` or `@font-face` in the CSS; no font or image files; 0 remote `<img>`, `<script>` or `new Image` | DEVLOG 2026-12-13 19:55 |
| **Load times** (2.5.0 code, measured on development 6.20.0 and the 2.5.0 install link): loading screen 76–324 ms after the app frame opens and map 0.89–2.16 s on repeat opens; first open after a deploy or a long pause: loading screen about 2.8–2.9 s, map about 5.1 s. Opening the page reads storage once (1,024 bytes), down from 6 reads (5,312 bytes) | About → Diagnostics; `app/src/test/kvsreads.test.js`; DEVLOG 2026-12-13 19:05, 19:55 |
| **12 scopes, exactly:** `storage:app`, `read:jira-work`, `read:jira-user`, `write:jira-work`, `read:page:confluence`, `read:space:confluence`, `read:comment:confluence`, `read:confluence-user`, `write:page:confluence`, `write:object:jira`, `read:object:jira`, `delete:object:jira` | `app/manifest.yml`; DEVLOG 2026-12-13 04:15 |
| **No outside network access** on 2.5.0 (same result on 2.3.0 and 2.4.0): 0 external/egress entries in the manifest, 0 backend network code other than `@forge/*` (imports: `@forge/api`, `@forge/kvs`, `@forge/resolver`, `@forge/teamwork-graph`); the 5 `fetch(` calls and 3 URLs in the UI bundle are library code | DEVLOG 2026-12-13 04:15 |
| `forge eligibility`: 2.5.0 "is eligible for the Runs on Atlassian program" (2.4.0 too). **Make no Runs on Atlassian claim until Jarvis confirms** | DEVLOG 2026-12-13 17:30 |
| **Install needs a site admin, no org admin.** Confluence is an optional checkbox. Installed through the README link on a Jira-only site, site admin only, on 2.1.0, 2.2.0, 2.3.0, 2.4.0 and 2.5.0: "Installation successful" each time. On 2.5.0 the whole judge path (RELEASE part C rows 1–7 and 9–11) passed through the link | `2026-12-13-prod-2.5.0-link-*.png`, `2026-12-13-link-retest-2.3.0-installation-successful.png`; DEVLOG 2026-12-13 19:55 |
| The graph **read** scopes were removed because they blocked that install: a bisect with a throwaway app showed `read:graph:user:atlassian` + `read:graph:team:atlassian` were the only scopes that stopped a site admin who isn't an org admin | DEVLOG 2026-12-12, scope bisect |

## What the app does (as built)

| Fact | Evidence |
|---|---|
| **The Briefing** is the first thing shown (demo company, and This site after a scan): a story sentence and a ranked list "Who your team can least afford to lose" (top 5 people plus the worst team), ranked by work items affected, ties by weighted impact. Every number comes from the engine; nothing is hard-coded | `app/src/engine/briefing.js`; tests `engine/test/briefing.test.js`, `src/test/briefingagent.test.js` |
| **Real page text, production 2.3.0, demo company:** "If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-21. 12 of those have only ever been touched by Priya Raman." Rows: Priya Raman 39, Sven Aalto 13, Chloe Martin 11, Owen Clarke 6, Amara Diallo 6, Team Platform (whole team) 53 work items affected. Resilience 67/100. 25 people · 150 work items · 40 pages | `video/03-briefing-demo-1216px.png`; DEVLOG 2026-12-13 04:15 |
| **Priya Raman scenario (2.3.0):** 14 stalled, 25 delayed, 15 miss a due date (last 2027-02-08), 6 orphaned pages, 15 weakened, scenario impact 18.9, resilience 67 → 59. **Team Platform:** 26 / 27 / 26, impact 29.8, 67 → 48 | `video/05-cascade-end-headline-priya.png`, `video/10-team-platform-scenario.png` |
| The model is a **heuristic**, not a measurement; the page and the agent both say so | `app/src/engine/config.js`; `docs/ENGINE.md` |
| **Scan cap: 1000 work items** (most recently updated first) and the 100 most recently modified Confluence pages. The progress line shows "N of M" and says when the cap applies | `app/src/engine/scanprogress.js`, `app/src/scanstep.js`; `2026-12-12-scan-progress-in-frame.png` |
| **Largest real scan:** 1000 of about 48,388 work items, 100 pages, 48 people, 1734 edges, 144.9 s | DEVLOG `scanMeta: ms 144855` |
| **Demo data** creates 150 labelled work items in a project the user picks, after a confirmation; **Remove demo data** deletes only items in its own record that still carry the label. Live on 2.3.0: "Deleted 150 demo work item(s) from KAN", 0 labelled left | `app/src/demoseed.js`; DEVLOG 2026-12-13 04:15 |
| Once, on a new site, Jira refused bulk writes ("Tenant is restricted: migration") after 30 items; the app stopped and Remove demo data took out those 30. The same site accepted 150 later that day | DEVLOG 2026-12-13 ~02:50 and later runs |
| **Handover tasks** (production 2.2.0, our labelled HWDS project): 6 created, unassigned, labelled `fault-line-healing`, each linked to its item; then removed by the app ("Deleted 6; kept 0"), 0 left | `video/11-*`, `12-*`, `13-handover-tasks-*.png` |

## Rovo agent, MCP, Teamwork Graph

| Fact | Evidence |
|---|---|
| **5 Rovo actions:** find-fragile-spots, simulate-outage, explain-impact, who-can-cover (read-only) and publish-findings (a write; Rovo asks for review before it runs) | `app/manifest.yml` |
| **On production 2.3.0** (our dev site, Rovo on, demo company): find-fragile-spots repeats the page's sentence word for word and the same six rows, with no impact score; simulate-outage (Priya) 14 / 25 / 15, 6 orphaned, 15 weakened, the same as the page; explain-impact (PAY-11) stalled from day 0, misses its due date of 2026-12-24 (10 days after the absence starts), criticality 7; who-can-cover (PAY-11) Jonas Berg (5), Chloe Martin (4). Production metrics list these four actions, 0 errors | `video/09-agent-answer-find-fragile-spots.png`, `2026-12-13-prod-2.3.0-agent-actions-invocations-by-module.png`; DEVLOG 2026-12-13 04:15 |
| **publish-findings on production:** 2.2.0, site data: Rovo asked for review, the agent said "published 25 findings", and the connector's object count went **0 → 25**. 2.3.0, site data: "I have published 25 findings to the Teamwork Graph". On the demo company, Rovo declined before calling the action | `2026-12-13-prod-2.2.0-connector-25-objects.png`, `2026-12-13-prod-2.2.0-publish-findings-invocations-by-module.png`; DEVLOG 2026-12-13 03:35, 04:15 |
| **MCP:** all five tools ran on **development** (6.3.0, 2026-12-12), including publish-findings on site data (25 published, 0 rejected) | DEVLOG 2026-12-12 |
| **Agent on production 2.4.0** (judge test rerun, 12 hand-typed questions, page on the demo company): every answer opens with "Dataset: …" and used the **demo company** for "my team"; numbers match the page (Priya 14 / 25 / 15, 67 → 59; Team Platform 26 / 27 / 26, 67 → 48). "which releases are in danger?" → "Fault Line has no release or version data". Off-topic requests declined. On site data, "is this real data?" → "Yes, this is real data from this site." Left: one "she" for a fictional person, and "can you fix it?" doesn't mention the writes it can do | `docs/evidence/agent-judge-test.md` |
| **Real data is never called fictional** (2.4.0): one sentence, `SITE_MIXED_NOTE` in `engine/org.js`, feeds the agent's note, the scan label and the page's This site banner ("This site's data is real. … only those items and the simulated people on them are fictional; everyone and everything else is real.") | `app/src/test/agenttext.test.js` |
| **Tagline:** "See which work depends on one person, before they're out." The app reads no Jira releases or versions (no `fixVersions`, no version endpoints; Confluence page versions only, for editors) | `app/static/app/index.html`; `agenttext.test.js` |
| **Teamwork Graph, today: publish only.** A `graph:connector` writes findings as `atlassian:document` objects linked to the affected Jira work items. The app reads **nothing** from the Teamwork Graph. RULES-NOTES rates this bonus as weak | `app/manifest.yml`, `app/src/graphwrite.js` |
| **The three object permissions on the install screen** ("create and update", "view", "delete" objects in the Teamwork Graph) are the connector scopes `write:object:jira`, `read:object:jira` and `delete:object:jira` (manifest lines 211–214). In use: `graph.setObjects` (publish, `graphwrite.js:80`) and `graph.deleteObjectsByExternalId` (remove, `graphwrite.js:104`). The only graph-read function, `findingStatus` (`graphwrite.js:108`, which looks up one of our own published findings by its id), is called nowhere in the app. Every SDK call is sent to the connector API with our own connection id. **UNVERIFIED:** which SDK call needs `read:object:jira`, and whether the scope could reach objects from other connectors. The Forge docs pages for this returned 404, and the SDK README doesn't say. Don't claim more than "the app's code doesn't read graph objects" | `app/src/graphwrite.js`; `@forge/teamwork-graph` 5.4.2 `out/graph.js`; DEVLOG 2026-12-13 20:30 |

## Judge steps

| Fact | Evidence |
|---|---|
| README has **9 judge steps** (1–3 needed, 4–9 optional). `docs/RELEASE.md` part C has **16 test rows**, each mapped to a README step | `README.md`, `docs/RELEASE.md` |
| **Production 2.5.0, through the real link on the Jira-only site, site admin only:** rows 1–7 and 9–11 passed: the loading screen, demo company, Play the failure (counter 14 / 25 / 15), Before / after (767 connections, 70 lost), a scenario with the scrubber and an explanation, 150 demo items in KAN, the scan (170 items), This site with Play (25 / 2 / 24) and Before / after (590 connections, 58 lost) on scanned data, 6 handover tasks created and removed, Remove demo data ("Deleted 150 demo work item(s) from KAN"; 0 labelled left; KAN back to KAN-1..3), capabilities. Row 8 not seen (the scan was too fast) | `2026-12-13-prod-2.5.0-link-*.png`; DEVLOG 2026-12-13 19:55 |
| **Agent on production 2.5.0** (our dev site, demo company): find-fragile-spots repeats the page's sentence and rows; simulate-outage 14 / 25 / 15, 6 orphaned, 15 weakened, impact 18.9, 67 → 59; explain-impact PAY-11 stalled from day 0, misses its due date of 2026-12-24; who-can-cover matches the page's Heal list (PLAT-1 no backup, PLAT-3 → Kenji Mori); publish refused on the demo company. "my team" used the demo company | `docs/evidence/agent-judge-test.md` (2.5.0 section) |
| Through the real link on the Jira-only site: rows 1–7 and 9–11 passed (2.0.0); 1–2, 4–7 and 10 re-passed on 2.3.0. Row 8 (resume after closing the page) passed in the CLI pre-check of 2.0.0. Row 16 (publish) passed on our dev site on 2.2.0 and 2.3.0. Rows 12–15 not run on that site | `docs/RELEASE.md` part C; DEVLOG 2026-12-12, 2026-12-13 |

## Stored data (Forge storage, per site)

| Stored | Evidence |
|---|---|
| The saved scan (gzip-compressed, chunked): work items, people with **account IDs and display names**, pages, links. Kept until the next scan | `app/src/service.js` (`putChunked`), `app/src/scanstep.js`; PRIVACY.md |
| `snapshot:info`, a small summary read first on every load | `scanstep.js` |
| Scan job and history: the last 10 scans, with who started each (account ID) and every resume | `scanstep.js` (`HISTORY`) |
| Demo-data job, plus a log of the handover tasks the app created (last 500), so it removes exactly those | `demoseed.js`, `healing.js` |
| Settings (default dataset), connector connection id, and the last action or MCP call (its name, the time and the names of its input fields, not their values) | `service.js`, `index.js` |

## Storage reads (measured)

| Number | Evidence |
|---|---|
| Allowance: 0.1 GB of KVS reads a month. Dec 1–13 (console read 2026-12-13 ~02:30, "may be up to 1 hour delayed"): **0.0619 GB** reads, 0.0188 GB writes, 671.7 GB-s of 200,000 compute, charges $0, forecast $0 | Developer console → Usage and charges; DEVLOG 2026-12-13 |
| After the read cut (test harness, 1000 work items): one full scan reads 94,396 bytes (was 4,486,439); one cold "This site" load 70,246 bytes (was 876,872); a warm load 192 bytes. The Briefing added no reads (same numbers before and after) | `app/src/test/kvsreads.test.js`; DEVLOG 2026-12-12 21:15, 2026-12-13 |
| Real compression on our second site: 14,043 chars stored against 89,090 as plain JSON (6.3×), 170 work items | `forge logs`; DEVLOG 2026-12-12 21:15 |

## Design and accessibility (Duet's pack claims), audited 2026-12-13

Checked in the code and on the live page (development 6.5.0); the keyboard and screen-reader rows were updated for 2.3.0. The token and contrast counts are from 6.5.0: the Briefing added CSS since, and they were not recounted. Use the verdicts, not the original claims.

| Claim | Verdict | What is true |
|---|---|---|
| Design tokens (**production 2.5.0**) | **TRUE** | 85 tokens in `:root` (61 colours, 24 type/space/radius/motion), counted on development 6.17.0; 0 colour literals outside `:root` in CSS, UI JS and HTML, and the canvas reads the same tokens. `visual.test.js` checks this on every run, so it still holds on 2.5.0; the count was not redone after stages 2–4. (Before 2.5.0 the verdict was PARTLY TRUE: 12 colour tokens and 34 hard-coded lines) |
| Light/dark mode | **FALSE** | Dark theme only. There is no `prefers-color-scheme` rule, and Jira's theme setting is not followed. The page is dark even when Jira is light (seen live). Don't claim it |
| Keyboard use | **PARTLY TRUE, one bug fixed** | Every control is a native `<button>`, `<select>` or range input, so Tab, Enter and Space work, and Escape closes dialogs and leaves a scenario. **Bug (fixed in 2.2.0):** list rows were `<li>` with click only, so the keyboard never reached them; they now have `tabindex="0" role="button"` and Enter/Space (`a11y.js`, test `app/src/test/a11y.test.js`). **On 2.3.0** that covers the Briefing rows (Enter/Space plays the scenario, with a visible focus ring) and the side-panel work-item lists ("Most fragile work", the affected items). The "?" detail opens on click and on keyboard focus and closes on Escape (`popoverNext`, tested; seen live on development 6.15.0, same code as 2.3.0). **Still mouse-only:** the nodes on the canvas map (pan and hover); the same people and items are reachable through the Briefing and the side-panel lists |
| Contrast | **TRUE for text (WCAG AA)** | Computed ratios for all text colour pairs in the CSS: lowest is 5.04:1 (`--missed` red tile number on its tile), body text 13.5–14.6:1, muted text 6.5–7.0:1, pills 8.3–10.1:1, primary button 6.6:1. All are ≥ 4.5:1. Disabled buttons (opacity 0.5) are exempt and not checked. Canvas labels: light grey on near-black (85% opacity). Not measured with a tool on the rendered page |
| Colour not the only signal | **TRUE** | Each state has a shape too (ring = stalled, hollow = weakened, outer ring = misses due date, ✕ = unavailable). The legend shows them. Evidence `2026-12-12-polish-after-*.png` |
| Reduced motion | **TRUE in code, UNVERIFIED live** | `prefers-reduced-motion` turns off CSS animation, and the canvas skips ripples and shows the end state at once (`main.js` `RM`). The OS setting couldn't be switched from the browser extension |
| Screen-reader labels | **PARTLY TRUE** | The dataset switch is a labelled radiogroup, the scenario headline and the scan progress are live regions, dialogs have `role="dialog" aria-modal`, and each Briefing row has an `aria-label` with its numbers. The canvas has only an `aria-label`; its content is available as text in the Briefing and the side panel |

## UNVERIFIED (don't present as fact)

- **"Runs on Atlassian":** eligible, but no claim until Jarvis confirms.
- **"No data leaves Atlassian":** shown by the code and bundle check only; no network capture on 2.5.0.
- **Reduced motion for Play the failure and Before / after:** unit-tested (they jump to the end state), not seen live; the OS setting couldn't be switched.
- **MCP on production:** only run on development.
- **Connector object count after the 2.3.0 publish:** not re-checked (only the agent's "published 25").
- **A non-admin user** seeing only items they can open: unit-tested (40468de), never run live with a second user.
- **Reduced motion live:** code only; the OS setting couldn't be switched.
- **Contrast** measured on the rendered page: only computed from the CSS.
- **Light mode:** not supported (dark only); don't claim it.
- **How long Atlassian keeps app storage after uninstall:** PRIVACY.md defers to Atlassian's rules; not checked.
- **About 0.6 MB of reads per judge session:** an estimate, not measured.
- **Judge-session cost against the allowance during judging (Jan 5–Feb 3):** not measured; recheck usage before Dec 21.
