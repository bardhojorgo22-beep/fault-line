# Unfinished Business week (21-27 December 2026)

Deadline: Sunday 27 December, 13:00 Tirana (19:00 ICT). Only commits after 50f221a count.

Goal: turn Fault Line from a Jira-only app into a public website anyone can use.

1. Scan any public GitHub repo: who holds what alone, the failure played on the real files, a handover plan. (Model and
   checks: done. Website: next.)
2. The demo company in the browser, no Atlassian account.
3. Precomputed examples (flask, requests, tornado, express, click), licences checked, contributors anonymised.
4. Site flow: the problem in one line, the real app right away, before and after side by side; works on a phone.
5. Deploy early and often; PATCHNOTES.md and DEVLOG.md as we go; Forge app and its tests stay working.

Rules: never rewrite history (no rebase, amend, squash, force-push); push after every working step.

---

# Fault Line: plan

Deadline: Tue Dec 22 2026, 12:00 Pacific (21:00 Tirana). Solo entry, Codegeist 2026.
Category: **Apps for Software Teams** (decided by Jarvis 2026-12-12; was Apps for Business Teams). Bonus targets: Best Agents, Best Atlassian MCP app, Best Teamwork Graph integration.
Demo company: **Tarnwick Labs** (decided 2026-12-12; `ORG_NAME` in app/src/engine/org.js; was Halden Works, and before that Northwind, which older entries below still mention).
**Code freeze: Mon Dec 21 2026, evening (Tirana).** After that: only README, video and submission text.

Review gates: after spikes (stage 1), after stage 5 (mid-point check), and at feature freeze (called by Jarvis).
Branches: `main` holds the core. Stretch work goes on `stretch/healing`, which is merged only after a fresh clone, install and run passes end to end and is logged in DEVLOG.

## Stages

- [x] 1. Setup and spikes (review gate passed 2026-12-11; S3 OAuth and S9 no-Rovo test still open) (environment, token and login, repo, dev site, scaffold, spikes S1 to S8 in SPIKES.md)
- [x] 2. Data model and the synthetic "Northwind" seed generator (done 2026-12-11; app/src/engine)
- [x] 3. Cascade engine, tests, explainable reason chains (done 2026-12-11; test and CLI output in DEVLOG)
- [x] 4. Rovo agent with actions (done 2026-12-12: five actions, tested in Rovo Chat and via MCP)
- [x] 5. MCP tools and Teamwork Graph read/write (2026-12-12: MCP, graph write and team read DONE; MID-POINT CHECK given, see DEVLOG)
  - [ ] MID-POINT CHECK: "if a judge only saw this, would it stand out?" Give an honest answer, and upgrade the plan if the answer is no.
- [x] 6. Hero view: the org x-ray (calm dark map, fragile spots glow red)
- [x] 7. Cascade animation (shockwave), time scrubber, click-to-explain, preset scenarios
- [x] 8. STRETCH, closed 2026-12-13 (Jarvis: no more healing; what exists stays) (branch `stretch/healing`; 2026-12-12: backup suggestions, before/after score and approved Jira handover tasks DONE; Confluence handover doc, panels and weekly scan NOT done): healing loop with human approval (handover doc in Confluence, backup suggestions, Jira tasks), before/after resilience score, Jira issue and Confluence page panels, weekly scheduled scan
- [ ] 9. Polish (UI polish queue below; also: hide the "not scanned yet" box while the first scan runs), clean-site install test, README and judge setup instructions
  - [x] APPROVED and DONE 2026-12-12: the demo-data picker defaults to "Choose a project…"; Continue stays disabled until a project is picked; it lists only projects the user can create work items in (all pages, plus a CREATE_ISSUES check at start); a confirmation step shows the project key, name and counts; the dialog uses the org stored with the job.
  - [x] DONE 2026-12-12 (diagnostics for the leftover-scan investigation): scan provenance (`startedVia`, resume times, `scan:history`) and a visible "resumed" notice.
- [ ] 10. Video support and submission text (Jarvis writes them; Ultron checks that every claim is true)

## Stage 1 checklist

- [x] A. Node and Forge CLI in WSL
- [ ] B. Atlassian API token and `forge login` (done by Joani)
- [x] C. Public repo `bardhojorgo22-beep/fault-line` with MIT license
- [x] D. Dev site (Forge demo site via `forge site provision`, active until 2027-03-11)
- [x] E. Scaffold and spikes S1 to S9: scaffold done, deployed and installed; S1, S5, S6 (local), S7, S8 PASS; S2, S3, S4, S9 partly open (need sign-in, admin toggles, OAuth)
- [x] F. Summary and review gate (accepted by Jarvis)

## Permission model (2026-12-12, Jarvis step 1): done
- Answers are filtered to the caller's browse lists (Jira, read at scan time) plus a live per-caller page check (Confluence). With no caller identity, there is no site data.
- Findings: USER principals = the intersection of the browse lists of every item mentioned.
- PROPOSAL (scope change, NOT deployed): add `read:content.permission:confluence` so pages can be checked for any user (needed for page-based findings and for proving page filtering with two users). Without it, pages are checked only for the person asking, and pages never appear in published findings. Jarvis decides.

## BLOCKED ON JOANI (do these first when back)

1. ~~**MCP OAuth consent (finishes S3).**~~ DONE by Joani 2026-12-12; S3 PASS. In a Claude Code session in `C:\Users\HP`:
   - type `/mcp`, choose **fault-line**, then **Authenticate**.
   - A browser tab opens on Atlassian's consent screen. Pick the demo site, review the scopes and the tool "Simulate outage", then click **Accept/Allow**.
   - Back in Claude Code, `/mcp` should show fault-line as connected. Then tell Ultron, who will call the tool and log the result.
   - Note: the admin toggle is already done ("Expose tools to MCP-compatible apps: Enabled").
2. ~~Nothing else is blocked right now.~~ (superseded 2026-12-12, see 3)
3. **Second account and clean site for the install-link test (docs/RELEASE.md part C).** Joani: an Atlassian account that is site admin on a *separate* cloud site with Jira, ideally nearly empty, and ideally one with Rovo off (that also closes S9). Sign it in to the Chrome profile Claude uses (Claude never creates accounts or types passwords). Also tell Ultron whether the permission-test account from 40468de may be used as the "non-admin user" in step 14. Needed by **Tue Dec 15**.
   - **Update 2026-12-12 16:20: the site exists but the account is not admin there yet.** Site `dunhillgri22-1797086032867.atlassian.net` (Jira only, project KAN). `forge install -e development … --product jira` stopped with "Error: Insufficient permissions to install app" (403 PERMISSION_DENIED, "Principal has insufficient permissions"). The CLI account is bardhojorgo22 (checked). Jira says: browse + create issues yes, **ADMINISTER no**. Groups: jira-users, analytics-admins/users, assets-users, goals-users, projects-users. **There's no site-admins group**, so the account has product access but no site-admin role. Possible causes: the admin invite hasn't been accepted or applied, or the wrong role was granted.
   - **Update 19:45: still blocked; cause found.** In admin.atlassian.com the account is labelled "Site admin", but its **role in Jira is "User"** (App admin only on Insights). Jira's ADMINISTER permission is false, and the install is still refused. **Joani:** open admin.atlassian.com, then org dunhillgri22-1797086032867, Users, (the second account), Apps tab, Jira row, change the role to **App admin** (or make the account Organization admin). Separately: a pending invite to a misspelled address (…@gmai.com) can be revoked. That's Joani's call; I haven't touched it.
   - **Update 19:50: still refused, though Jira admin now works** (ADMINISTER true; Jira Administration App admin; Jira User access admin). The only role this account lacks is **Organization admin**. SPIKES.md notes that an app with Teamwork Graph scopes needs an org admin to install. **Joani/Jarvis decide:** (a) make bardhojorgo22 Organization admin of dunhillgri22-1797086032867 and Ultron retries (fastest test of the hypothesis); or (b) the site owner (the current Organization admin) runs the install. **Judge risk:** if confirmed, judges must be org admins of their test site. README must say so firmly, or the graph scopes have to go (that would be a scope change, proposal first).
   - **BLOCKED ON JOANI 5 (original ask, superseded by the line above):** in admin.atlassian.com for that site's organization, open Directory → Users → bardhojorgo22 and give it the **Site admin** (Organization admin also works) role for this site. If an invite email is pending, accept it as that account. Then tell Ultron, who re-runs the install (`forge install -e development --site dunhillgri22-1797086032867.atlassian.net --product jira`).
   - There's no workaround: a development app can only be installed from the CLI by a site admin, and an install link needs a production deploy, which isn't allowed yet. Steps 2–4 of Jarvis's second-site order (open the app, load demo data into KAN, scan, screenshots) wait on this.
4. **Distribution consent** (RELEASE part B step 3): if the developer console asks for terms or consent when generating the install link, Joani accepts it.
7. **RESOLVED 2026-12-13 (was BLOCKED ON JOANI 7): production install link generated by Joani and tested; see RELEASE part C.** Original item: Production 2.0.0 is deployed from tag v1.0.0 (dcfb99e), eligible. The link needs the app owner's public details, which Ultron must not invent. Developer console → fault-line → **Distribution** → **Edit**:
   - Distribution status **Sharing with anyone** (judges are in other organizations).
   - **Customer support contact**: an email or URL (required to share; Joani's choice).
   - Privacy policy / Terms of service: optional URLs.
   - **"Does your app store personal data?"**: Ultron's recommendation is **Yes**. The saved scan keeps account IDs (browse lists, who started a scan) for longer than 24 hours, which is the console's own definition.
   - **Save**, then copy the installation link into the submission draft (not the repo) and tell Ultron.
   - Then Ultron runs RELEASE part C on the second site, which is clean and ready (no Fault Line installs; KAN = KAN-1..3). Every step except opening the link already passed in a CLI pre-check of the same build.

## DONE 21:05 (Jarvis OK; merged; dev 6.x installs on the second site as site admin). PROPOSAL (2026-12-12 19:55): bisect shows the graph READ scopes are the blocker. Prepared on feat/no-graph-read (not merged or deployed). WAITING: Jarvis OK to deploy that scope change to development and test the real app on the second site.: drop the two remaining Teamwork Graph read scopes
**Why:** the judges' build (development 5.1.0) is still refused, 403 "Insufficient permissions to install app", on dunhillgri22-1797086032867 for an account that's site admin + Jira App admin + Jira User access admin, but not org admin. The docs say an app with Teamwork Graph scopes needs an org admin to install (SPIKES.md lines 103 and 256). Judges will be site admins, not org admins.

**Not proven yet:** the error doesn't name the scopes. **Cheap test first (needs Jarvis's OK, because it registers a second Forge app on our developer account):** `forge create` a throwaway "hello" Jira app with only `storage:app` (no graph scopes), deploy it to development, and install it on the same site as the same account.
- If it installs → the graph scopes are the blocker, and this proposal is needed.
- If it's refused too → the blocker is CLI dev installs on a site we don't own, and the scopes may be fine. Then the real test is the production install link (part C), which a site admin opens.

Afterwards I'd uninstall and delete the throwaway app, which is ours and labelled.

**Change if approved:** remove `read:graph:user:atlassian` and `read:graph:team:atlassian` from the manifest. Remove the `scanTeams` step (src/service.js `readTeams`, page step "Reading teams from the Teamwork Graph…") and its capability-panel line. Keep `graph:connector` + `write:object:jira`/`read:object:jira`/`delete:object:jira` (publishing findings), unless the test shows those need an org admin too. That's a major version on development and staging. Nothing is in production, so no judge install is affected.

**What we'd lose:**
- "Team X is unavailable" scenarios with **real** teams on This site. A live scan today found 1 real team (9 of 23 people). Without the scopes, a site scan has no team presets. Person and vendor scenarios still work.
- The demo company is unchanged: its 5 teams are synthetic and come from the seed, not the graph. So is the Tarnwick demo data loaded with "Load demo data": its teams come from the issue properties.
- Tests in teams.test.js / readteams.test.js would test code that's no longer called. Remove them with the code, or keep them for a future version (I'd remove them).

**What the Teamwork Graph bonus claim becomes:** only "Fault Line publishes a scenario's findings to the Teamwork Graph as objects linked to the affected Jira work items (graph:connector)". There'd be no read claim at all, which is weak for "Best Teamwork Graph integration". RULES-NOTES and README would change to match.

**Alternative (no scope change):** keep the scopes and state firmly in README and the submission that installing needs an **organization admin**. That risks judges who are only site admins.

## ~~BLOCKED ON JOANI 6~~ DONE 20:50: bisect ran, the throwaway app is deleted (DEVLOG). (2026-12-12 20:00): register the throwaway scope-test app (Developer Terms + billing clause)
Jarvis approved the scope bisect. `forge register` stops at "I agree to the Atlassian Developer Terms and the Privacy Policy. If any Forge app added to this Developer Space exceeds the free usage allowance, I agree to be billed…". Ultron doesn't accept terms or billing. **Joani**, in a WSL terminal:
```
cd /home/hp/fl-scopetest && set -a && . ~/.config/fault-line/forge.env && set +a
forge register -s 7cac79a1-f96a-4063-802e-6ce39ab78b98 "FL scope test (throwaway, delete)"
```
Read the agreement and accept it if you agree; that writes an app id into the manifest. Then tell Ultron, who runs layers A–D (install, log, uninstall) and afterwards uninstalls and deletes the app in the developer console. The app has no backend function, so it can't incur usage.

## Usage budget (2026-12-12)
KV reads 0.0594 of 0.1 GB this month (Dec 1–12). Keep scans light, prefer the demo company for UI checks, and re-check usage before the video and before Dec 21. Charges so far: $0.
- **21:20: reads cut** (feat/kvs-reads, merged, development 6.2.0, staging 3.0.0). Harness: a full scan reads 94 KB instead of 4.49 MB; a graph load 70 KB instead of 877 KB (real data compresses 6.3×, so about 1/6 of before on real sites). Projection: about 0.6 MB per judge session, about 160 a month inside the free 0.1 GB (DEVLOG).

## Production prep (2026-12-12; NO production deploy until Jarvis says go)

**Current scope list** (manifest = development 6.2.0 = staging 3.0.0), 12 scopes: `storage:app`, `read:jira-work`, `read:jira-user`, `write:jira-work`, `read:page:confluence`, `read:space:confluence`, `read:comment:confluence`, `read:confluence-user`, `write:page:confluence`, `write:object:jira`, `read:object:jira`, `delete:object:jira`. No `external` permissions (no egress).

**Checks on the current build (DEVLOG 2026-12-12 21:30):**
- `forge eligibility`: staging 3.0.0 and development 6.2.0 are both "eligible for the Runs on Atlassian program".
- No outbound calls:
  - The manifest has no `external`/egress block.
  - The backend's only network paths are Forge's own: `@forge/api` `requestJira` / `requestConfluence`, `@forge/teamwork-graph` (publishing findings), and `@forge/kvs`.
  - The UI bundle's only `fetch` calls are Forge bridge and Vite library code (same-origin or relative).
  - A live page session on the second site contacted only Atlassian hosts.
  - Repeat all three on the exact build that goes to production.

**Production deploy needs:**
1. **Jarvis:** an explicit "deploy to production" (his rule). Ultron proposes the build: main at the time, after a fresh clone (tests, build, lint) and a tag `v1.0.0`.
2. Ultron: `forge deploy -e production --non-interactive` (first production deploy, no `--approve` needed), `forge eligibility -e production`, `forge variables list -e production` (expect none).
3. **Joani:** developer console → fault-line → **Distribution** → start sharing → generate the install link. If it asks for terms, consent, a listing form or a payment method, Joani decides and fills it in; Ultron never accepts terms or enters billing details. The link goes into the submission draft only, never into the repo.

**Install-link test (RELEASE part C) needs:**
4. **A clean site.** Either (a) a third, empty site, or (b) the second site after Ultron removes everything of ours there: "Remove demo data" for the 150 labelled KAN items, then uninstall the development and staging installs (`forge uninstall`). KAN-1..3 stay untouched. **Joani/Jarvis pick (a) or (b).** (b) needs nothing from Joani.
5. **A non-admin user** on that site for step 14 (still open since Dec 11): Joani invites a second account as a plain Jira user, or we skip step 14 and say so.
6. **MCP on that site** (step 13): a site admin of that site enables the tools in admin.atlassian.com. The second account can do it if the site is ours to test on.
7. Rovo is off on the second site, so step 12 runs only on our dev site (Rovo on). That's acceptable; say so in the report.

**Timing:** production deploy Mon Dec 14 – Wed Dec 16 (after Jarvis OK). Part C by Thu Dec 17. Fixes before Mon Dec 21, 18:00 (last production deploy).

## Code freeze plan (written 2026-12-12; Jarvis's changes of 2026-12-12 applied)

**Last production deploy: Mon Dec 21, 18:00 Tirana.** After that only README, video and Devpost text change. Deadline: Tue Dec 22, 21:00 Tirana. Target submit: **Tue Dec 22, 18:00 Tirana** (3 h buffer).
- **Hotfix exception (before the deadline only):** only for an install-breaking bug; no scope, egress or licensing changes; then the full clean-site test (RELEASE part C) again.
- **After Tue Dec 22, 21:00 Tirana: no deploys at all.**
- No production deploy of any kind until the graph-scope decision below is made. (Decision made 2026-12-12: all graph read scopes removed. Production still waits for Jarvis's explicit OK; see "Production prep".)

## Jarvis decisions 2026-12-12 (after the state-of-play review)

1. **RESULT 2026-12-12 (DEVLOG): not clean.** Every read works as the user, but on this site the graph added 0 person→page edges, 0 work-item links and 0 team spaces over REST, and the "updated by" signal is blocked by the server's unimplemented `roles` filter. The four scopes are **removed on `release/judges`** (staging 2.0.0, eligible for Runs on Atlassian); production is untouched. **Jarvis: confirm, and scale the Teamwork Graph claim to "teams read as the user + findings published as linked documents".** Original decision follows.
   **Graph scopes, time-boxed to Sun Dec 13, 23:59 Tirana.** Make real use of `read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence` and `read:graph:space:confluence` (link work items and pages through the graph), with a verified read and a fresh screenshot in docs/evidence. **If it's not clean by Mon Dec 14 morning, remove all four scopes** before any production deploy (a major version is cheap now: nothing is in production). Jarvis then scales the Teamwork Graph claim to what's real. Keeping them by default is no longer an option.
2. **Evidence gaps before anything goes in the video:**
   - [x] (d) a screenshot showing the team read working, plus a test for the read's parsing (DONE 2026-12-12: `docs/evidence/2026-12-12-twg-team-scenario-live.png`, teams.test.js + readteams.test.js)
   - [x] (e) tests for the cap and the progress line, and the cap constant defined once (DONE: scanprogress.js is the only definition; scanprogress.test.js + scanstep.test.js; a test found and fixed a short-page bug)
   - [x] (f) tests for the Jira write/remove code before it's used in any demo; live runs on our labelled project only (tests DONE: healing.test.js + demoseed.test.js, mocked Jira; no new live writes yet)
   - [x] (b) the empty-site test: DONE 2026-12-12 on the second site (KAN, Jira-only, site admin only; DEVLOG).
3. **Freeze:** see above (last production deploy Dec 21, 18:00).
4. **Judges' build** on `release/judges`: remove the test trigger and the Teamwork Graph diagnostics. **No production deploy until decision 1 is made.** (Built 2026-12-12, 5d09f09; deployed to **staging** only, installed on our dev site for Jira.) **DONE: Jarvis approved the scope removal on 2026-12-12; fresh clone green; merged into main (e8f7ffc), tag v1.0.0-rc1; development is 5.0.0.**
   - **Claim rule (Jarvis):** the Teamwork Graph claim is only "team membership read as the user + findings published as linked documents". Nothing beyond that in README, submission text or video. **Superseded 2026-12-12 21:05:** the team read is gone with the read scopes (installability). The claim is now only "findings published to the graph as documents linked to work items", and the bonus is marked weak.
   - Still: **no production deploy and no "Runs on Atlassian" claim** until the no-outbound-calls check is repeated on the final build.
   - Second site: Jarvis sent the site-admin invite to bardhojorgo22; it's pending. Don't wait on it.
5. **npm audit:** done 2026-12-12 (DEVLOG): 0 high left, 8 moderate (no non-breaking fix exists).
6. **Runs on Atlassian:** **update 2026-12-12 21:30: development 6.2.0 and staging 3.0.0 both eligible, and the no-outbound-calls check passed on that build (see "Production prep"). It's repeated on the production build before any claim.** Earlier: `forge eligibility` on development 4.37.0: not eligible, the only reason being the web trigger. **Staging 2.0.0 (judges' build): eligible.** The no-outbound-calls code check still has to be repeated on the final build before any claim. **No "Runs on Atlassian" or "no data leaves Atlassian" claim** until the judges' build passes eligibility and the no-outbound-calls check is confirmed on that build.

## UI polish queue: items 1–7 DONE 2026-12-12 (DEVLOG; feat/polish merged; dev 5.3.0). Open: labels can still overlap neighbouring circles; reduced motion and the first-scan box are untested live. (Jarvis, 2026-12-12; start only AFTER decision 1 is handled; demo-company-mode before/after screenshots in docs/evidence)

1. Hero headline above the graph for the active scenario, computed from engine output only ("Losing <person> stalls N items; M miss their due date by <date>").
2. Score clarity: one line each (a tooltip is fine) for "resilience" and "scenario impact". Investigate honestly why 25 stalled / 24 missed moves resilience only 49 → 46: formula or seed? **No formula tuning for drama**; if the Tarnwick seed should depend more on Priya, change the seed story and say so in DEVLOG.
3. Label collisions: collision avoidance, or labels only on the largest nodes plus on hover.
4. Demo-company mode never shows real account names (This site may). Demo company is the default landing for judges.
5. Hide or explain odd nodes ("Former user").
6. Keep colour + icon/pattern for accessibility, and support reduced motion.
7. (Added by Jarvis 2026-12-12) The "This site has not been scanned yet" box must not stay on screen while the first scan runs.

| Date | Work | Gate / owner |
|---|---|---|
| Sat Dec 12 | State of play, fresh clone of origin/main, judge README (DRAFT), RELEASE.md, this plan | Jarvis reviews the state of play; **no new features before that** |
| Sun Dec 13 | After review: fix whatever the review finds. Proposal (not started): automated tests for the untested server paths (seed, scan step, healing writes) with a mocked `requestJira` | Jarvis |
| Mon Dec 14 | Judges' build on `release/judges` (RELEASE part A): remove the spike trigger, the TWG probe and `twgIntrospect`. **Scope decision due today** (unused `read:graph:*` scopes; the `read:content.permission:confluence` proposal). Dependency audit (npm reports 7 moderate in app/, 7 moderate + 5 high in static/app/): review, update only if no breaking change | Jarvis decides scopes |
| Tue Dec 15 | Production deploy and install link (part B). Install-link test on the clean site (part C) | 👤 Joani: second account |
| Wed Dec 16 – Thu Dec 17 | Fix only what part C finds; re-run part C after each fix. README judge steps verified, screenshots (demo data only) | |
| Fri Dec 18 | **Feature freeze review** (Jarvis): from here, bug fixes only. Ultron runs the demo script on the demo site for the video | Jarvis |
| Sat Dec 19 – Sun Dec 20 | Buffer. Frame-rate check in a normal Chrome (👤 Joani, About → Measure frame rate) | |
| **Mon Dec 21, 18:00** | **Last production deploy** (only if something changed), after a final fresh clone of origin/main and log; tag `v1.0.0`; part C steps 1–4 re-checked with the final link | Jarvis |
| Tue Dec 22 | Submission text and video (Jarvis); Ultron checks every claim against DEVLOG; submit by 18:00 | |

Rules after the freeze: no code changes, except the hotfix exception above (install-breaking bug only, Jarvis's explicit OK, full part C re-run). Scopes never change after the install link exists. No deploys at all after Dec 22, 21:00.

## Plan changes from the spikes (APPROVED 2026-12-11)

1. **Backbone = Jira and Confluence REST + KVS.** Every person-work relationship we need is readable through GA REST (S5). The Teamwork Graph is a bonus layer: read-only as the user (no `asApp`), Preview, and writes limited to predefined object types (S4).
2. **Teamwork Graph write plan:** publish findings as predefined **Document** objects associated with the Jira work items they cover (documented shape). Custom "backup for" relationship types are unproven; test them, and if they are rejected keep "backup for" in our store and say so honestly.
3. **One action set, three surfaces:** `simulate_outage`, `who_can_cover` and `explain` are `action` modules shared by the Rovo agent *and* `rovo:mcp`, with `app.rovo` metadata included.
4. **No Forge LLM API:** it has no free allowance. Natural language comes from Rovo, billed to the customer org.
5. **Storage = KVS + custom entities**; long scans run as async event chains (900 s each).
6. **Full-page view = `jira:globalPage` with `layout: blank`** (GA), not the Preview `global:fullPage`.
7. **Synthetic Northwind is mandatory** (judges' sites may be nearly empty, and apps can't create people). The demo site's real seeded data (25 projects, 75 people) lets us also prove "live" mode.
8. **Capability panel** (S9): Rovo, MCP, Teamwork Graph and connector each shown as Available / Not enabled / Unknown. The core never depends on them.
9. **Scope hygiene:** granular Confluence scopes (v2 rejects classic ones at runtime), bounded JQL, and scopes frozen before the judges' link (scope changes force a major-version upgrade).
10. **Remove the spike web trigger** before the judges' build (it blocks Runs on Atlassian eligibility).

### 2026-12-13: candidate fix for Jarvis: DONE, in production 2.2.0 (tag v1.0.2; DEVLOG 2026-12-13 02:52)
- **Scan end jumps to "This site".** When a scan finishes while the demo company is open, `main.js` calls `load('site')` and the page shows real names unasked. That's a risk during a recorded demo. Fix: reload "This site" only if it's the open dataset; otherwise say "Scan finished" with a button. About 5 lines plus a test. It ships to judges only with a minor production deploy and the full re-check.

### 2026-12-13: healing stretch: **DECIDED: NOT DOING** (Jarvis 2026-12-13). Nothing below gets built; the notes stay for the record.
**State:** `origin/stretch/healing` (75031e2) is fully merged into main. Main and production 2.1.0 already have:
- backup suggestions;
- the modelled before/after score (67 → 71 for Priya in the demo);
- approved Jira handover tasks, created unassigned and labelled, with exact removal;
- tests (`healing.test.js`).

Three parts of PLAN item 8 are not built:

| Part | Effort (estimate) | Scopes / manifest | What could break the fresh-run test or the judge path |
|---|---|---|---|
| a) Confluence handover page (a "what X knows" page per person, linked from the handover tasks) | 3–4 h incl. tests and exact removal | No new scope (`write:page:confluence` is in the 12) | Must hide itself on Jira-only sites (our judge path). A page left behind after uninstall (same as demo data: must be removed first). Removal reuses the demo-data page-to-trash code. New write code needs mocked tests like `healing.test.js` |
| b) Jira issue panel and Confluence page panel ("Fault Line: 1 holder, backups …" on the item) | 4–6 h | New modules (`jira:issuePanel`, a Confluence byline or panel module), no new scope. **UNVERIFIED** whether new modules force a major version or new consent; check with `forge deploy` to development first | Each panel load reads the saved scan, which costs KVS reads on every issue view. With the summary-first cache it's about 1–70 KB a view (the 70 KB is a cold, full read), which is the biggest risk to the storage allowance. Panels on a Jira-only site must not error. Lint and eligibility must be re-run |
| c) Weekly scheduled scan | 4–6 h | `scheduledTrigger` module plus chaining (async events), because one function call can't finish a 1000-item scan; no new scope expected (**UNVERIFIED**) | Runs on every judge site every week without anyone asking: KVS writes and reads with no user present, against our free allowance (0.0619 of 0.1 GB of reads used by Dec 13). Hard to test inside the fresh-run test. It changes the privacy story ("scans only when someone presses Scan") |

**Recommendation:** at most (a), and only if it's merged by Thu Dec 17 with a fresh-run test and re-checked on the Jira-only site; then it goes to production as a minor version with the full re-check. Don't do (b) or (c) before the freeze: their storage cost runs during judging, and (b) may need a major version. Healing is optional: the core and the current healing loop already pass.

## ~~BLOCKED ON JOANI 8~~ DONE 2026-12-13: Joani connected it; publish on production proven (0 → 25 objects, DEVLOG 03:35). Original: Teamwork Graph connector for **production**
Needed only to prove publish-findings on production (FACTS marks it UNVERIFIED). In admin.atlassian.com, org **one-atlas-tryu** → Connectors → **Add connector** → search "Fault Line" → pick the **production** entry (not "[development]") → name it → **Connect**. Connect accepts the connector data terms shown on that screen, so it's Joani's consent, not Ultron's. Then tell Ultron, who runs publish-findings with dataset "site" on production and logs what it published.

## Note 2026-12-13 02:52: second site (dunhillgri22) refuses some writes
Seeding demo data there stopped with Jira 403 "Tenant is restricted: migration" after 30 items (all removed again by the app; KAN is back to KAN-1..3). Cause unknown; the site shows a "Standard trial" banner. Not blocking: the install-link test there passes. Worth a look by Joani before judging only if judges' trial sites could show the same.

## 2026-12-13: release 2.3.0: DONE 04:15 (production 2.3.0, tag v1.1.0; DEVLOG)
- Contents: the Briefing (`feat/briefing`, development 6.11.0), the delete-retry fix (main, 6.7.0), and the "Scan and show this site" fix (on the branch). **That last one is a regression in production 2.2.0**: after demo data, the button scans but stays on the demo company.
- Steps when Jarvis says go: merge `feat/briefing` into main, tag, fresh clone (tests, build, lint), deploy production as a minor version (same 12 scopes), eligibility, no-outbound check, install-link retest on the Jira-only site as site admin only.

## 2026-12-13: Briefing ranking: where the engine's weighted impact disagrees (Jarvis review item 2)
- The page and the agent now rank by **work items affected** (stalled + delayed), the number the viewer sees; ties go to weighted impact. The engine's `impactScore` (and `rankPeople`, used by the `rank` resolver and the CLI) still ranks by weighted impact, which counts critical work more.
- On the demo company the two orders differ. By impact the top 5 are Priya Raman 18.9, Aisha Bello 1.8 (4 items), Sven Aalto 1.3 (13), Victor Lane 1.3 (3), Owen Clarke 0.9 (6). By items affected they are Priya 39, Sven 13, Chloe Martin 11, Owen 6, Amara Diallo 6. Both put Priya first. A test pins the difference (`briefing.test.js`).
- The impact number is still shown in the agent's answer ("impact X/100") and in the pill tooltips. Options if it confuses: (a) drop it from the agent text, (b) leave it. Recommendation: (b). It is labelled and doesn't drive the order the viewer sees.

## 2026-12-13 ~05:00: README stranger read (5 minutes, top to bottom): what's left after the docs fixes
Fixed in docs (branch docs/readme-final): "What it does" now opens with the Briefing and a screenshot; "glows" → "drawn in amber" (the code draws single-holder work amber, no glow); step 4 says the demo company needs no data and Demo data is optional, plus the "Tenant is restricted" behaviour; step 8 now states the dated production facts; the "Load demo data" button name → "Demo data…"; "?" → "the ? at the top right" (there are two now); "never notifies anyone" → "never assigns anyone and sends no messages of its own" (the code sets no `notifyUsers`, so Jira's notification scheme can still email on created items); Confluence demo pages added to "What it writes"; demo company is dated as of 2026-12-14, and demo data on a site is dated from the load day (explains why This site numbers differ); developer section's verification line updated to the v1.1.0 fresh clone.
Not fixable with docs edits alone, for Jarvis:
1. **MCP on production is unverified.** README step 7 (and "Tool names may carry an environment suffix") was only seen on development. Either run one MCP call against production before submission or mark step 7 "tested on development".
2. **Length:** the "Engine model" section is about half the README. A stranger with 5 minutes never reaches it, which is fine, but moving it to `docs/ENGINE.md` with a one-line link would make the page shorter. Proposal only; not done.
3. **No video link yet:** the README should link the demo video once it exists.
4. **Step 5 timing** ("about 2.5 minutes for 1000") was measured on our dev site only.
5. **Notifications:** if we want "notifies nobody" to be true, the demo-data and handover writes would need `notifyUsers=false` (a code change, and Jira allows it only for admins). Not proposed for the freeze; the README now says what is true.

## 2026-12-13 ~05:45: agent judge test, problems and proposed fixes (smallest first; Jarvis decides what ships)
Evidence: `docs/evidence/agent-judge-test.md` (production 2.3.0, 12 hand-typed questions). All fixes are text in the agent prompt, the action replies or the page notice: no scope change. Each needs a deploy (minor version) plus the usual re-check.
1. **Off-topic not declined** (Q11 wrote a poem). Fix: one prompt line, "Decline requests unrelated to team resilience in one sentence and offer a Fault Line question." Prompt only.
2. **Gendered pronoun for a real person** (Q12 "his 41-item workload"). Fix: prompt line, "Refer to people by name or 'they'; never guess pronouns." Prompt only.
3. **"I have read-only access"** (Q10): wrong. The app writes after confirmation (handover tasks on the page; publish-findings in chat). Fix: prompt line saying what it can write and that it always asks first, and pointing to the page's **Heal → Suggest handovers**. Prompt only.
4. **Invented releases and projects** (Q4): Fault Line reads no releases (fix versions); it treated summary prefixes such as "[PLAT-1]" as projects. Fix: prompt line, "Fault Line has no release data; answer with work items and due dates, and say so". Optionally the find-fragile-spots reply adds "Fault Line does not read releases." Prompt (and one reply line, with a test).
5. **False "this is synthetic" on mixed data** (Q7, and the note under every site answer): our own note says "the people named in them are fictional", so the agent called a real account fictional. The page's This site notice has the same sentence. Fix: change the note in `service.js` and the label in `engine/adapter.js` (and so the page notice) to "Work items labelled fault-line-synthetic, and the people who appear only in them, are fictional. Everyone and everything else is real data from this site." Add a prompt line: "If asked whether data is real: demo = all synthetic; site = real, possibly mixed with labelled demo items." Code text + test. **Most serious honesty problem.**
6. **Agent uses this site's data while the page shows the demo company** (Q1–Q12; also on a new chat after switching the page back to demo). Most likely Rovo passes dataset "site" for "my team" despite the prompt. Fix options, smallest first: (a) the `dataset` input description in the manifest says "Leave empty unless the user literally says 'this site' or 'demo'"; (b) the prompt tells the agent to start every answer with which dataset it used and to offer the other one; (c) code: when the request has no explicit dataset and the user's saved default is demo, use demo (already the case: needs proof that Rovo really sends "site"). (a)+(b) are text-only.
7. **Details not checked against the page:** Q5 names SALES-13 and MPLAT-1 and candidate scores; Q6 "12 open work items". No fix proposed until checked; I'd check them on the page before any demo that shows them.

## 2026-12-13 17:30: Part A done (production 2.4.0). Small leftovers, not fixed (Jarvis: "don't change anything else in part A")
1. The agent still guessed a pronoun once on 2.4.0 ("the items she holds alone", a fictional person). A prompt rule exists; the model wrote that sentence itself.
2. "can you fix it?" doesn't name the writes it can do (no wrong claim any more). Option: one reply line in who-can-cover: "To act: Heal → Suggest handovers on the page creates unassigned handover tasks after you confirm."
3. The This site banner cuts the mixed-data sentence after "(label fault-line-synthetic)" on one line; the side panel shows it in full. Option: let the banner wrap, or a shorter banner version.
4. Found while reading, not from the agent test: the Demo data confirmation says "Nobody is assigned or notified." The code doesn't set `notifyUsers=false`, so "notified" is not backed (the README was already reworded). Option: "Nobody is assigned."

## 2026-12-13 17:45: Part B (visual upgrade) on feat/visual
- Stage 1 (foundation): done on development 6.17.0, **waiting for Jarvis's review** before stage 2. Not merged, not in production.
- Widths: real app widths available on our dev site are 1536 / 1216 / 777 (window maximized, can't resize; sidebar drag didn't change width). 1097 not tested unless someone can resize the browser window.
- For stage 2: at 777 px the wrapped legend collides with person labels; label placement should avoid the legend box.
- Deadline: a build Jarvis is happy with by Dec 18 evening; a stage not ready then is dropped (keep production 2.4.0).

## 2026-12-13 18:05: Part B stage 2 (map glow-up) on development 6.18.0, waiting for Jarvis's review before stage 3
- Part A leftovers merged (main f373cb2); they ship with the next production release.
- Release scripts from now on stop before deploying if any test fails (stage 2's script deployed to development after a test-order failure; fixed, 109/109).
- Open for stage 3: the agent's chat answers without an action call don't carry the "Dataset:" line; it wrote "@Priya Raman" once (mention for a demo person).

## 2026-12-13 18:40: Part B stage 3 ("Play the failure") on development 6.19.0, waiting for Jarvis's review before stage 4
- Open (agent, text only): on "can you fix it?" it offered "Suggest handovers from X to [Name]" in chat, an action it does not have, and did not name publishing findings. Proposed fix: one prompt line listing the exact five actions and that handover tasks are created only on the page.

## 2026-12-13 19:05: Part B stages 1–4 on development 6.21.0 (feat/visual c4df1a0), waiting for Jarvis's release decision
- Not merged, not in production. Production is 2.4.0; main has the part A leftovers (not deployed).
- Proposal (not done): draw the demo company before the bootstrap answer arrives (map ~0.3 s after the frame opens instead of 0.9–1.6 s), at the cost of a short demo flash for people who chose "This site".
- Seen, not fixed: at 777 px the before/after right caption wraps and the right map sits ~18 px lower.

## 2026-12-13 19:55: production 2.5.0 shipped (tag v1.3.0, feat/visual merged into main); feature freeze for the app code
- **Decided, not doing:** drawing the demo company before the bootstrap answer (Jarvis: "not wanted").
- **Done:** the 777 px caption wrap, fixed with one CSS line (`.split figcaption { min-height: 2.8em }`); seen live on production 2.5.0, both maps now start at the same height.
- **Feature freeze (Jarvis):** from here, app code changes are bug fixes only. Each one is a production minor version with the full re-check (fresh clone, tests, build, lint, eligibility, no-outbound, install-link retest).
- Open, small (no code change planned): asked "can you fix it?", the agent names Heal → Suggest handovers on the page but not publishing findings. The poem was declined in two lines, not one.
- Not seen on 2.5.0: part C row 8 (resuming a scan after leaving the page), because the 170-item scan finished in about 20 s. Rows 12–14 can't run on the Jira-only site (Rovo off, no MCP toggle, no second user); the agent was checked on our dev site instead.
