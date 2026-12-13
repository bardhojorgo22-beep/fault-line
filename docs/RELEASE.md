# Release: judges' build, production deploy, install-link test

Status (2026-12-13): **parts A–C done.** Production runs 2.3.0 (tag `v1.1.0`); the install link is in README's judge section, and part C passed on a Jira-only site as site admin only (results below). Part D is what remains before submitting. Steps marked 👤 need Joani (a second Atlassian account or site, admin consent, or anything Claude must not do: creating accounts, passwords, accepting terms). Every result goes into DEVLOG with real output.

Freeze schedule: PLAN.md → "Code freeze plan".

## A. Judges' build: DONE 2026-12-12 (merged into main as e8f7ffc, tag `v1.0.0-rc1`; development 5.0.0 and staging 2.0.0 run it, both eligible for Runs on Atlassian; DEVLOG has the fresh clone)

Before production, two checks remain: repeat the no-outbound-calls code check on the final build, and only then make any "Runs on Atlassian" claim (Jarvis). **Update 2026-12-12 21:30:** both checks passed on development 6.2.0 / staging 3.0.0 (PLAN "Production prep", DEVLOG). They're repeated once more on the exact production build.
The graph **read** scopes are gone too (2026-12-12, installability: a site admin who isn't an org admin couldn't install with them). Current scopes: README "Permissions".

Code changes, each a small commit, then the usual fresh-clone test:
1. Remove the spike web trigger: the `webtrigger` module `spike-trigger`, the function `spikeTrigger`, `app/src/spike.js` and its export in `index.js` (PLAN "plan changes", item 10; it also blocks Runs on Atlassian eligibility). **Consequence:** after this, backend checks (`op=scanMeta`, `op=scanHistory`, …) are no longer possible on that build; tests run through the page only.
2. Remove the diagnostics that were only for us: About → "Teamwork Graph team probe" button and the `twgIntrospect` resolver.
3. **Decision for Jarvis before step 4 (scopes):** the code reads no Teamwork Graph objects through `read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence` or `read:graph:space:confluence` (teams use `read:graph:user` and `read:graph:team`). Removing them is cleaner for judges but changes scopes. That means a **major version**, and every existing install must be upgraded. Decide before the production deploy, never after the link is out. **Decided 2026-12-12 by Jarvis: removed** (the time-box showed they add no information; DEVLOG).
4. `npm ci && npm test`, UI build, `forge lint` → "No issues found." in a fresh clone of the branch. Merge to main, tag `v1.0.0-rc1`.

## B. Production deploy

**Which environment does a shareable install link need? Production.** (Answer written 2026-12-12 for Jarvis.)
- Atlassian's distribution guide lists "deploy your app to the production environment" as the first step before sharing. Its staging/production page says that "Once your app is deployed to production, you can distribute it to users" (https://developer.atlassian.com/platform/forge/distribute-your-apps/, https://developer.atlassian.com/platform/forge/staging-and-production-apps/).
- Development and staging apps are installed only with `forge install` by the app's contributors. Our second-site try showed that the installing account must be **admin of that site**: as a plain user the CLI is refused with 403 "Insufficient permissions to install app", and it points to the install link instead.
- No page says outright that the console refuses a development or staging link. We have not tried, and we won't: judges get production.
- Whoever opens the link must be **admin of the site** they install on (same page). **No organization admin is needed** for the build without Teamwork Graph read scopes. Tested 2026-12-12 (DEVLOG):
  - A scope bisect with a throwaway app showed `read:graph:user:atlassian` + `read:graph:team:atlassian` are the only scopes that stop a site admin who isn't an org admin. Jira, Confluence and `*:object:jira` scopes don't.
  - With those two removed (development 6.0.0), the real app installed on a second, Jira-only site as site admin only.
  - Confirmed with the real production link on 2026-12-13 (part C step 1): site admin only, Jira-only site, Confluence left unticked.
- Apps with a licence in the manifest can't be shared by link; ours has none.
- From Feb 1, 2027, development and staging deployments get a time-to-live, and production does not (staging/production page). That's after judging starts, which is one more reason the judge link must be production.

1. `forge deploy -e production --non-interactive` from a clean checkout of the tag (source nvm and the Forge env file first). Record the version number it prints.
2. `forge variables list -e production`: the judges' build needs no variables once the web trigger is gone. If anything is listed, find out why before going on.
3. Developer console → the app → **Distribution**: start sharing and generate the installation link (rules: https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app). 👤 If the console asks for consent or terms, Joani accepts them; Claude does not. Record exactly which fields it asked for.
   **Seen 2026-12-12 (Edit opened, nothing saved):**
   - Distribution status: *Sharing with anyone* / *Sharing within organization* / *Not sharing*. Judges are in other organizations, so it has to be **Sharing with anyone**.
   - App details shown on the install page: Company/Department, **Customer support contact** (email or URL), Privacy policy, Terms of service.
   - **Personal data declaration** (required): "Does your app store personal data?" with the hint "Select Yes if you … store personal data associated with user references (e.g. AccountID) … or if you cache data for longer than 24 hours". Fault Line's saved scan keeps account IDs (who may see each item, who started a scan) until the next scan, so the honest answer is **Yes**.
   - Which Atlassian apps: Jira (required), Confluence (optional connection).
   - 👤 These are public statements and contact details for the app owner, so Joani/Jarvis fill them in and save.
4. ~~Put the link in the submission draft only.~~ **Changed 2026-12-13 by Jarvis:** the link is in README's judge section (and nowhere else in the repo); the repo is public, so the link is public too.

## C. Install-link test on a clean second site 👤

Prerequisite (Joani): a second Atlassian account that is site admin on a **separate** cloud site with Jira (ideally nearly empty, like a judge's site). Better still, one site with Rovo off, which also closes S9. Claude never creates the account or types its password; Joani signs in to it in the Chrome profile Claude uses, or runs the steps while Claude watches the results.

Check each step and record real output or screenshots (demo data only, no real names):

Each row says which README judge step it checks ("—" = a test-only row with no README step). Row numbers stay as they were, because DEVLOG refers to them.

| # | README step | Step | Pass if |
|---|---|---|---|
| 1 | 1 | Open the install link as the site admin → **Get app** → choose the site (the list shows only sites you administer) → leave **Confluence** unticked on a Jira-only site → **Install** | "Installation successful" and the toast "Success, this app was installed!" (about 40 s). The page lists permissions as plain-language groups ("View Jira issue data", "View user profiles", "Create and manage issues", …), not scope names. `forge install list` shows the production install on that site |
| 2 | 2 | Jira sidebar → **Apps** → **Your apps** → **Fault Line** | A loading screen (logo and "Loading Fault Line…") shows first; then the page opens on the demo company with the Briefing and the **▶ Play the failure** button at the top, no console errors from the app |
| 3 | 5 | Empty state: press **This site** before any scan | The box "This site has not been scanned yet" with **Scan this site** and **View the demo company**; no demo map drawn behind it; the top button says **Scan** (not Rescan) |
| 4 | 3 | Demo company: read the Briefing sentence, press **▶ Play the failure**, press the top row of "Who your team can least afford to lose" (or the preset "Priya Raman is out tomorrow"), drag the scrubber, click an affected item, press **⇆ Before / after** | The Briefing shows a sentence and ranked rows; Play runs about 7 s and its counter ends on the side panel's numbers (14 / 25 / 15 for Priya Raman); the row plays its scenario on the map; scrubber and explain panel work; Before / after shows "Today" and "The day after … is gone" with the scenario's numbers; the notice says SYNTHETIC and HEURISTIC |
| 5 | 4 | Create an empty project, then **Demo data…** | The picker starts at "Choose a project…"; **Continue** is disabled until a project is picked; the confirmation names key and name and says 150 work items |
| 6 | 4 | **Create** (about 2 minutes) | "Demo data created. 150 work items in <KEY>. Scanning this site next, so the map shows them." with a **Scan and show this site** button; read-back (JQL `labels = fault-line-synthetic`): 150, 0 assigned, all in the chosen project. If Jira refuses with "Tenant is restricted", the dialog says **Stopped** with that message, and row 10 removes what was created |
| 7 | 4, 5 | **Scan and show this site** (or **This site → Scan this site**) | "Scanning (…): N of M"; finishes; the page switches to This site and the map shows the demo items |
| 8 | 5 | Close the page mid-scan, reopen | "Scanning (resumed; you started it at …)"; it finishes |
| 9 | — (README "What it does": Heal) | In a person scenario: Heal → **Suggest handovers** → create, then About → Handover tasks… → Remove | Tasks are created unassigned and labelled, then deleted exactly |
| 10 | 4 | **Demo data… → Remove demo data** | "Deleted N demo work item(s) from <KEY>" (seen live on 2.3.0: 150 from KAN). Check with JQL `labels = fault-line-synthetic`: 0 left. Untouched items in the project stay |
| 11 | 9 | **?** at the top right → About → Capabilities | Rovo / MCP / Teamwork Graph / connector each say available, not_enabled or unknown (no crash where they are missing) |
| 12 | 6 | Rovo (if on): **Ask the agent**, then a conversation starter | The agent answers, repeats the SYNTHETIC/HEURISTIC notice, and for fragile spots gives the Briefing's sentence and rows with the page's numbers |
| 13 | 7 | MCP (admin toggle, then an MCP client) | A tool call returns a result for the demo dataset |
| 14 | — | Second, non-admin user (if available) | Sees only items they can open (the 40468de rule), and cannot seed into a project where they lack Create |
| 15 | — | Uninstall (Jira → Apps → Manage apps → Fault Line → Uninstall, as a judge would; contributors can use `forge uninstall -i <installation id>`) | Uninstall completes; the labelled demo items stay in Jira (they are normal work items), so remove them first (row 10) |
| 16 | 8 | Publish findings (connector connected by an admin; This site, after a scan): ask the agent to publish | Rovo asks for review first; the agent reports the number published; the connector's object count in admin.atlassian.com goes up. On the demo company it refuses |

**Pre-check run 2026-12-12 (production 2.0.0 installed by CLI as site admin only, not through the link; DEVLOG):** steps 2–11 passed; 12 n/a (Rovo off on that site), 13 and 14 not run, 15 done by CLI. Small findings: the result after "Remove demo data" shows no count and repeats a seed-time note ("Link direction checked …"); the top button says "Rescan" before the first scan. Step 1 (the link) still waits on part B step 3.

**Install-link run 2026-12-13 (production 2.0.0, the shared link, the second account as site admin only, Jira-only site; DEVLOG):**
- **Step 1 passed.** The link carries `product=jira&product=confluence`, but the install dialog makes Jira required and Confluence an optional checkbox. The Jira-only site was accepted with Confluence unticked, so the `product=jira`-only variant wasn't needed.
- **Steps 2–7 and 9–11 passed.**
- **Step 8 not seen this time:** the scan of 170 items finished in under 20 s. It passed in the pre-check.
- **12–14 not run**, for the same reasons as the pre-check.
- **15 not done:** the install is left in place for Jarvis.
- **Finding:** in a window about 1000 px wide, the two-line headline overlaps the legend. Fixed in 2.1.0.

**Added 2026-12-13 (docs only):** the "README step" column and row 16 (README step 8 had no row). Row 16 was not run on the Jira-only site (no connector there); it passed on our dev site on production 2.2.0 (0 → 25 connector objects) and 2.3.0 ("published 25 findings"; count not re-checked). DEVLOG 2026-12-13 03:35 and 04:15.

**Retest 2026-12-13 after production 2.1.0 (tag v1.0.1, a minor version with no scope change):** uninstalled, then installed again through the same link on the same Jira-only site, as site admin only. Step 1 passed ("Installation successful"). Step 3 now shows a **Scan** button before the first scan.

**Retest 2026-12-13 after production 2.2.0 and 2.3.0:** each time uninstalled and installed again through the same link, site admin only, Confluence unticked: "Installation successful". On 2.3.0 also rows 2, 4–7 and 10 (150 demo items created and removed; the long team name "Team Platform (synthetic) (whole team)" wraps instead of being cut off). Row 8 not seen (the scan was too fast), 12–14 not run on that site (Rovo off, no MCP toggle, no second user). The 2.3.0 install is left in place. DEVLOG 2026-12-13 04:15.

**Full run 2026-12-13 after production 2.5.0 (tag v1.3.0; DEVLOG 19:55):** uninstalled by CLI, then installed through the same link on the Jira-only site, site admin only, Confluence unticked: "Installation successful" (about 35 s).
- **Passed:** rows 1–7 and 9–11, with the new UI. Loading screen, then the demo company. Play counter 14 / 25 / 15. Before / after: 767 connections, 70 lost. Team Platform scenario with the scrubber and the PLAT-1 explanation. 150 items in KAN after the confirmation. Scan of 170 items, after which the page switched to This site.
- **On scanned data:** Play ran to 25 / 2 / 24, matching the side panel. Before / after showed 590 connections, 58 lost. Screenshots of this view were not saved, because it shows a real account.
- **Handover tasks:** 6 created (KAN-1096..1101, "Created 6 of 6"), then removed ("Deleted 6; kept 0").
- **Remove demo data:** "Deleted 150 demo work item(s) from KAN". By JQL, 0 `fault-line-synthetic` and 0 `fault-line-healing` items are left, and KAN holds KAN-1..3.
- **Capabilities:** "core: available · rovo: not_enabled · teamworkGraphWrite: not_enabled · mcp: unknown".
- **Not run here:** row 8 (the scan was too fast to see the resume), rows 12–14 (the agent was checked on our dev site instead), row 15. The install is left in place, with the page set to the demo company and a fresh scan of the site's own 20 items.

If any step fails: log it, fix it on a branch, redeploy to production (no scope change), and re-run **all** steps from 1 on the clean site.

## D. Before submitting
- Re-run the fresh clone of `origin/main` (install, tests, build, lint) and log it.
- Re-verify on the final build what README claims but was last proven on an older one: the MCP tools (last call on development, 2026-12-12; never on production). Publishing findings is proven on production 2.2.0 and 2.3.0 (row 16).
- Re-check Forge usage (developer console → Usage and charges) and log the numbers.
- ~~README: remove "DRAFT"~~ done 2026-12-13. Re-read README's judge steps against this table after any change.
- Ultron checks every claim in the submission text and video against DEVLOG (Jarvis writes them).
