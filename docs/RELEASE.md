# Release: judges' build, production deploy, install-link test

Status: **prepared, not run.** Steps marked 👤 need Joani (a second Atlassian account or site, admin consent, or anything Claude must not do: creating accounts, passwords, accepting terms). Every result goes into DEVLOG with real output, and README's "For judges (DRAFT)" loses its DRAFT label only after part C passes.

Freeze schedule: PLAN.md → "Code freeze plan".

## A. Judges' build: DONE 2026-12-12 (merged into main as e8f7ffc, tag `v1.0.0-rc1`; development 5.0.0 and staging 2.0.0 run it, both eligible for Runs on Atlassian; DEVLOG has the fresh clone)

Before production, two checks remain: repeat the no-outbound-calls code check on the final build, and only then make any "Runs on Atlassian" claim (Jarvis).

Code changes, each a small commit, then the usual fresh-clone test:
1. Remove the spike web trigger: the `webtrigger` module `spike-trigger`, the function `spikeTrigger`, `app/src/spike.js` and its export in `index.js` (PLAN "plan changes", item 10; it also blocks Runs on Atlassian eligibility). **Consequence:** after this, backend checks (`op=scanMeta`, `op=scanHistory`, …) are no longer possible on that build; tests run through the page only.
2. Remove the diagnostics that were only for us: About → "Teamwork Graph team probe" button and the `twgIntrospect` resolver.
3. **Decision for Jarvis before step 4 (scopes):** the code reads no Teamwork Graph objects through `read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence` or `read:graph:space:confluence` (teams use `read:graph:user` and `read:graph:team`). Removing them is cleaner for judges but changes scopes. That means a **major version**, and every existing install must be upgraded. Decide before the production deploy, never after the link is out. **Decided 2026-12-12 by Jarvis: removed** (the time-box showed they add no information; DEVLOG).
4. `npm ci && npm test`, UI build, `forge lint` → "No issues found." in a fresh clone of the branch. Merge to main, tag `v1.0.0-rc1`.

## B. Production deploy

1. `forge deploy -e production --non-interactive` from a clean checkout of the tag (source nvm and the Forge env file first). Record the version number it prints.
2. `forge variables list -e production`: the judges' build needs no variables once the web trigger is gone. If anything is listed, find out why before going on.
3. Developer console → the app → **Distribution**: start sharing and generate the installation link (rules: https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app). 👤 If the console asks for consent or terms, Joani accepts them; Claude does not. Record exactly which fields it asked for.
4. Put the link in the submission draft only (not in the repo, not in DEVLOG), so it cannot be indexed before submission.

## C. Install-link test on a clean second site 👤

Prerequisite (Joani): a second Atlassian account that is site admin on a **separate** cloud site with Jira (ideally nearly empty, like a judge's site). Better still, one site with Rovo off, which also closes S9. Claude never creates the account or types its password; Joani signs in to it in the Chrome profile Claude uses, or runs the steps while Claude watches the results.

Check each step and record real output or screenshots (demo data only, no real names):

| # | Step | Pass if |
|---|---|---|
| 1 | Open the install link as the site admin and install on the clean site | Install completes; the scopes shown match README's list |
| 2 | Jira → Apps → Fault Line | The page loads inside the frame with no console errors from the app |
| 3 | Empty state | "This site: no snapshot yet." with **Scan this site** and **View the demo company** |
| 4 | Demo company | Map, presets, scrubber, explain panel work; the notice says SYNTHETIC and HEURISTIC |
| 5 | Create an empty project, then Demo data… | The picker starts at "Choose a project…"; Continue is disabled until a project is picked; the confirmation names key and name and says 150 work items |
| 6 | Create | "Demo data created. 150 work items in <KEY>"; REST read-back: 150 labelled, 0 assigned, nothing outside the project |
| 7 | Scan this site | "Scanning (…): N of M"; finishes; the map shows the demo items |
| 8 | Close the page mid-scan, reopen | "Scanning (resumed; you started it at …)"; it finishes |
| 9 | Heal → Suggest handovers → create, then About → Handover tasks… → Remove | Tasks are created unassigned and labelled, then deleted exactly |
| 10 | Demo data… → Remove demo data | 0 items with the synthetic label left |
| 11 | About → Capabilities | Rovo / MCP / Teamwork Graph / connector each say Available, Not enabled or Unknown (no crash where they are missing) |
| 12 | Rovo (if on) | The agent answers a conversation starter and repeats the SYNTHETIC/HEURISTIC notice |
| 13 | MCP (admin toggle, then an MCP client) | A tool call returns a result for the demo dataset |
| 14 | Second, non-admin user (if available) | Sees only items they can open (the 40468de rule), and cannot seed into a project where they lack Create |
| 15 | Uninstall | Uninstall completes; the labelled demo items stay in Jira (they are normal work items), so remove them first (step 10) |

If any step fails: log it, fix it on a branch, redeploy to production (no scope change), and re-run **all** steps from 1 on the clean site.

## D. Before submitting
- Re-run the fresh clone of `origin/main` (install, tests, build, lint) and log it.
- README: remove "DRAFT" from the judge section only if part C passed, and adjust any step that differed.
- Ultron checks every claim in the submission text and video against DEVLOG (Jarvis writes them).
