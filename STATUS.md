# STATUS (updated 2026-12-23 10:18 Tirana)

## Latest (read this first)

**Agent v39** (a slow writing model is asked again after 12 s) on top of the 09:28 deploy of v38: the fixes from four
reviews, decision spans, five saved runs recorded again with v38 (86/86 quotes and 20/20 commit subjects match
GitHub). Test set on v39: 0 of 32 claims left out, 3 of 3 successors, 117,181 input tokens (the most of any version;
see AGENT_LOG). 108 website tests pass. A second review of the day’s changes found two bugs, both fixed (AGENT_LOG 36).
Deployed about 09:38 and checked live: the main page, the express scan (193 files), one live run (11 of 12, 12.6 s).
The requests run was recorded again after a link-damaging name replacement was fixed (95/95 quotes, 16/16 subjects).
Ten more live runs at 09:40 all finished (`docs/agent-evals/live-10-v39.txt`); the second request fired once.

**Seen in Sentry (09:55):** runs, tool and model calls, the Agents view, conversations, and one trace from click to
brief after a fix: no click span had ever arrived, although ingest answered 200 (AGENT_LOG 37). 110 website tests pass. The seven main screenshots are taken and sent to you. Also fixed: the evidence attribute on the check span showed as `[Filtered]` (AGENT_LOG 38).
**Not done:** Safari and a real phone are untested.

**Waiting on Joani:** the age rule (18+ for Sentry and Gemini); click Download once and sign out before recording; sign
in to Sentry in the open Chrome tab and say so (or take the screenshots in `docs/SENTRY-SCREENSHOTS.md`); post the DEV
article in your own words by 28 December, 08:59; say "video done" after recording.

## Earlier this morning: Sentry Agent Tracing Challenge (the handover agent)

**Live:** <https://fault-line-alpha.vercel.app/agent> (agent v36, deployed with the Vercel CLI from this computer).

**Main site, for the video:** its actions were clicked through on the live site at 07:46 (opening story, After the handover, demo company, a live Map it, the plan and its button); every element of the script is there and works. The demo company is dated 14 December (its data notes say so), so its "first on 2026-12-21" is in the past. The script's quoted details were checked at 07:52: pasting
`expressjs/express` scans live (the API took about 2 s) and gives 79 of 193 files and 2014; in Flask, `app.py` is slowed and
its tooltip names `cli.py`, which stalled. If asked why it does not stall when its only author leaves: others have
changed it, so one of them can ramp up.

**Works:**
- Five saved runs (click, flask, requests, tornado, fastify) with no sign-in or quota: the steps, the brief with
  evidence, two recorded follow-up answers and the spans Sentry received.
- Live runs on a public repository with the steps shown as they happen, and two follow-up questions (tried on the
  deployed site, in Python, Java and JavaScript repositories from one file to `getsentry/sentry-javascript`).
- Both checks (git, then a second model), and traces arriving from the laptop and from Vercel (ingest answers 200).
- Above each run's spans, a few counted lines (writing time, what each check rejected, failed calls, waits), and a brief
  prints as a document. The page shows one run's trace as a drawing, and lists twelve things the traces showed.
- Both pages checked in headless Firefox at desktop and 390 px width (not sign-in, a live run or downloading there).
- Measured: every file quote in the saved runs (74 of 74) is in the file on GitHub, and every commit subject (18 of 18).
  On 8 repositories with 4,067 contributors, no name or email from their histories reached the agent's tool output.
- A file that tells the agent what to write was not obeyed in 3 of 3 runs, before and after the line added against it.
- A README run command that crashed on a fresh clone is fixed and was followed from a new clone.
- The tests run on GitHub on every push (a badge in the README); both jobs pass on `main`.
- 95 website tests; 20 hostile requests refused on the live site. The main page is unchanged, so the video script holds.

**Weak or broken:**
- The main model's free daily quota (both keys) is used up until 09:00. The saved runs, mostly written by the smaller
  model and recorded before several fixes, are to be re-recorded then.
- Agent v27 to v36 have not been run on the fixed test set yet (the same quota).
- "Fully shown by their quotes" is often around half: the second reader is strict, and it is a model, so it can be wrong.
- Briefs are short when a person's files are mostly configuration or documentation.
- Until then live runs lean on the second model, which twice gave no answer for 30 s on the live site. One live run
  failed after 67 s; since the fix (v32) the next one finished, in 93 s.
- The free tier often answers "overloaded", which costs a retry. Run limits are counted per server instance.

**Not verified:** how traces, Conversations and dashboards look inside Sentry (I am not signed in there).

**Needed from Joani:**

**Before you record at 2 pm:** click **Download the plan** once and check that a file appears in Downloads (its content is
right, but I could not confirm that your browser saves it), then **Sign out**, which keeps private repositories off camera.

**Before you leave today (2 minutes):** sign in to Sentry in the Chrome tab left open on this computer (the sentry.io
login page). The DEV challenge requires screenshots from Sentry, and Claude cannot sign in. Once you have, send
"Sentry is open" from your phone and Claude takes them and puts them in `docs/evidence/`. Skip this if you are under
18 (item 1).

1. **Age, before you submit anything.** The Checkpoint rules say entrants are 13 to 18. The Sentry challenge and Google's
   Gemini API terms say 18 or older. Only an 18-year-old meets both. If you are under 18: do not enter the Sentry
   challenge, and tell me, so that I turn the agent's live runs off (they use your Gemini key).
2. The Sentry screenshots in docs/SENTRY-SCREENSHOTS.md (see above; or take them yourself).
3. Rewrite docs/DEV-POST.md in your own words and post it before 28 December 08:59 Tirana.
4. After the Checkpoint video: say "video done", so that the main page can link to the agent and the fix waiting on
   `fix/private-name-in-logs` (a private repository's name in server logs) can go live.
5. The patch notes and the submission text now include the agent (the video script is unchanged). Cut it if you want the
   two entries kept apart.
6. The GitHub repository's "About" line still says "Atlassian Forge app (Codegeist 2026)", and judges land there. It is
   your setting, so I have not touched it. Suggested: "What breaks if one person leaves? A map of who holds what in a
   repository, and a traced agent that writes the handover." Website: https://fault-line-alpha.vercel.app/agent

Live agent runs are refused for visitors in the EU (Google's free-tier terms), so from Austria use the saved runs.

**Correction:** at about midnight I told you this computer's clock was an hour slow. It is not, and this week's commit
times are right. I had read Git Bash's UTC output as local time. Nothing needs doing.

---

## UPDATE 2026-12-13 19:55: PRODUCTION 2.5.0 SHIPPED (visual upgrade); feature freeze for the app code
- **Release:** production 2.5.0 from tag `v1.3.0` (`9650953`), `feat/visual` merged into main. Fresh clone: 121/121 tests, build ok, `forge lint` "No issues found.", 12 scopes, eligible, no-outbound check clean (no web font, CDN script or remote image in the bundle).
- **Install link on the Jira-only site (site admin only):** "Installation successful". RELEASE part C rows 1–7 and 9–11 passed, including Play and Before / after on scanned data. Cleaned up afterwards: 0 labelled items left, KAN back to KAN-1..3.
- **Agent on production (dev site):** the 5 actions match the page; 4 judge questions answered correctly.
- **777 px caption:** fixed with one CSS line, seen live.
- **Not done:** row 8 (scan resume; the scan was too fast to see it); no "Runs on Atlassian" claim yet.

## UPDATE 2026-12-13 19:10: Part B stage 4 + review fixes on development 6.21.0, waiting for the release decision
- Before/after split from the scenario panel (767 connections today, 70 lost for Priya Raman, 14 stalled / 25 delayed). Side-panel numbers hidden during Play. Agent: five actions only, handovers on the page only.
- First load: loading screen 76–324 ms after the frame opens; map 0.89–1.58 s warm (was 1.72–3.20 s blank), 2.16 s after idle (was 3.37 s). Bootstrap 6 storage reads -> 1; no write on page load.
- 121/121 tests, forge lint "No issues found.", 12 scopes. Nothing merged or deployed to production.

## UPDATE 2026-12-13 18:45: Part B stage 3 (Play the failure) on development 6.19.0, waiting for review
- Button under the Briefing story plays Priya Raman leaving: fade, cascade along the reason chains, live counter, headline at 7 s; Replay, Escape. Counter ends on the engine output (tested for all 25 demo people; live 14/25/15).
- 114/114 tests, forge lint "No issues found.", 12 scopes. Agent: "No dataset used." and no @ seen live; one invented chat step logged in PLAN.

## UPDATE 2026-12-13 18:10: Part B stage 2 (map glow-up) on development 6.18.0, waiting for review
- feat/visual: map fills the panel (77/87/92% of the width at 1536/1216/777, was 33/37/56%), labels never overlap the legend, glow for stalled/delayed, halo for the removed person, shapes kept. 109/109 tests, forge lint "No issues found.", 12 scopes.
- Frame times: 215 nodes p95 7.1 ms; 1075 nodes cascade p95 7.1 ms, overview p95 13.8 ms while the layout settles.
- Part A leftovers merged into main and feat/visual (not deployed to production).

## UPDATE 2026-12-13 17:45: PART B stage 1 (foundation) on development 6.17.0, waiting for Jarvis's review
- Branch `feat/visual` (5a812b3): 85 design tokens, no colour literal outside :root, inline SVG logo mark, type scale; no behaviour change. Fresh clone 99/99, build ok, `forge lint` "No issues found.", 12 scopes. Not merged, not in production.
- Before/after at the real app widths 1536 / 1216 / 777 in `docs/evidence/2026-12-13-visual-s1-*`. 1097 px was not reachable (window can't be resized).
- Next after review: stage 2 (map glow-up).

## UPDATE 2026-12-13 17:35: PART A DONE, production 2.4.0 shipped (text-only fixes)
- Production **2.4.0** from tag `v1.2.0` (`bd2ddd9`): fresh clone 94/94, build ok, `forge lint` "No issues found.", 12 scopes, no-outbound unchanged, eligible. Install link retested on the Jira-only site as site admin only: "Installation successful".
- Fixed: real data never called fictional (one shared sentence + test); every agent answer opens with "Dataset: …"; "my team" now uses the demo company when the page shows it (seen live); no "read-only" claim; "no release or version data"; off-topic declined; tagline says "work".
- 12 judge questions rerun on 2.4.0: `docs/evidence/agent-judge-test.md`. Left (small): one "she" for a fictional person; "can you fix it?" doesn't name the writes; the This site banner cuts the note on one line.
- Next: part B (feat/visual), stage 1.

## UPDATE 2026-12-13 05:45: docs/final-2 merged; agent judge test done (no code changed)
- README: Engine model moved to docs/ENGINE.md; step 5 timing and step 7 (MCP verified on development only) reworded.
- Agent judge test on production 2.3.0: docs/evidence/agent-judge-test.md. Main problems: the agent answers from this site even when the page shows the demo company; "is this real data?" answered "No … synthetic" on mixed real data; invented releases; "read-only access"; poem not declined; "his" for a real account. Fixes proposed in PLAN, waiting for Jarvis.

## UPDATE 2026-12-13 05:00: docs-only pass (no code, no deploy)
- README: the Briefing first; judge step 4 (demo company needs no data; Demo data optional; "Tenant is restricted"); step 8 with the dated production publish facts; stale claims fixed ("glows", "never notifies", button names).
- RELEASE part C: every row mapped to a README step; row 16 added for publish. FACTS.md: one current page with an UNVERIFIED list.
- Left for Jarvis: PLAN "README stranger read" (MCP on production unverified, README length, video link, notifications).

## UPDATE 2026-12-13 04:15: production 2.3.0 shipped (Jarvis approval)
- **Production 2.3.0** from tag `v1.1.0` (`3e39492`, merge of `feat/briefing`). Minor version with the same 12 scopes. Fresh clone: 88/88 tests, build ok, `forge lint` "No issues found.", eligible, no-outbound check unchanged.
- Before the release: agent rows without "impact X/100" (simulate-outage keeps its labelled "Scenario impact"); "?" popover opens on click and on keyboard focus and closes on Escape (a mouse bug found live and fixed). Both are tested.
- Install link retested on the Jira-only site as site admin only: "Installation successful". The long team name wraps live on 2.3.0. Demo data loaded and removed again (0 left).
- Agent on production: 4 read actions ran and match the page (metrics 0 errors). publish-findings on site data: "published 25 findings". On demo, Rovo refused before calling it.
- Video stills re-captured (03, 03b, 05, 08, 09, 14); see `docs/evidence/video/README.md`.

## UPDATE 2026-12-13 03:50 (Jarvis Briefing review, items 1–6)
- **Done on `feat/briefing` only** (development 6.13.0 = `7de00f6`, not merged, not in production): compact Briefing capped at half the height; one-line why plus "?"; Resilience in one place; rows ranked by work items affected, with the story about row 1; "only ever been touched by"; one list; the agent says "Team Platform (whole team)" (seen live).
- Fresh clone: 87/87 tests, build ok, lint "No issues found.", 12 scopes. Storage reads identical to main.
- Screenshots at real widths (1536, 1216, 1097, 777 px; demo company), the live agent, and This site on the second site (real account blacked out). Second site cleaned up and the development install removed.
- Waiting: Jarvis's browser review, then C (production 2.3.0).

## UPDATE 2026-12-13 03:40 (Jarvis combined order: A, B; C waits)
- **A Done:** publish-findings on **production** 2.2.0 with site data works. The agent reported 25 findings, production metrics show `publish-findings` with 0 errors, and the production connector went from 0 to 25 objects. FACTS updated.
- **B Done, on `feat/briefing` only** (development 6.11.0, not merged, not in production): the Briefing (story, ranked rows, why line, plain labels). The agent shares the same module, and the live dev agent's answer matches the page word for word. 84/84 tests on a fresh clone, lint "No issues found.". Storage reads unchanged in the harness.
- **Found:** production 2.2.0 regression. "Scan and show this site" (after demo data) no longer switches to This site. Fixed on the branch.
- **Second site:** demo data loaded fine this time (no 403); then removed, 150 deleted, and the dev install was uninstalled.
- **C Not started:** waits for Jarvis's review.

## UPDATE 2026-12-13 02:55 (Jarvis "answers and next order", items 1–5)
- **Blocked (item 5):** the production Teamwork Graph connector. Connecting it accepts the connector data terms, which is Joani's step (BLOCKED ON JOANI 8 in PLAN). Nothing connected; publish on production stays UNVERIFIED.
- **1 Done:** production **2.2.0** from tag `v1.0.2` (`51f7bf7`), minor version, same 12 scopes. It includes the scan-end fix and the keyboard fix. Fresh clone: 75/75, build ok, lint "No issues found." (third clone), eligible, no-outbound check passed. The install link was retested on the Jira-only site as site admin only: "Installation successful" (install `02b7c2c8…`). FACTS updated.
- **2 Done:** healing closed in PLAN as "decided: not doing".
- **3 Done:** due-date wording. The agent on production 2.2.0 says "misses its due date of 2026-12-24 (which is 10 days after the absence starts)… stalled". No "slip".
- **4 Done, with a detour:** the second site refused the demo seed (403 "Tenant is restricted: migration", 30 items created, then all removed by the app). Stills were taken instead on our HWDS demo project: 6 handover tasks created and removed, nothing left. Cropped to the dialog.
- **Bug fixed on main, not in production:** the removal result said "KAN-480 was not deleted (403)" although a retry had deleted it. A refused delete is now retried quietly up to 3 times, and only a lasting refusal is reported. Test added; 76/76.

## UPDATE 2026-12-13 02:26 (Jarvis work order 2026-12-13: items 1–5 done)
- **1 FACTS.md:** `docs/FACTS.md`, one page of checked facts with evidence paths. Two items are marked UNVERIFIED: publish-findings writing on production, and reduced motion live.
- **2 Design audit:**
  - Tokens: partly true. Light/dark: **false** (dark only). Keyboard: partly true. Contrast: true (lowest 5.04:1).
  - Fixed: people and work-item rows can now be reached by keyboard, with a test. Seen live on development 6.5.0. **Not in production 2.1.0.**
- **3 Production agent:** 2.1.0 installed on our dev site (Jira, 12 scopes). All 5 actions ran from Rovo, and the numbers match the page. Console invocation metrics confirm the production environment. Publish on demo = Rovo confirm step, then the designed refusal.
- **4 Video stills:** 10 in `docs/evidence/video/`. The README there lists one scene I didn't capture (handover tasks in Jira) and why.
- **Bug found, not fixed:** when a scan finishes, the page jumps from the demo company to "This site" and shows real names. Fix proposed in PLAN; it needs a production minor version, so Jarvis decides.
- **5 Healing notes:** in PLAN. Recommendation: at most the Confluence handover page, merged by Dec 17; not the panels or the weekly scan.
- Usage Dec 1–13: KVS reads 0.0619 of 0.1 GB; charges $0.
- main = origin/main after this push. Nothing blocked.

## UPDATE 2026-12-13 00:35 (production 2.1.0)
- Production **2.1.0** is built from tag **v1.0.1** (`36324bc`), a minor version with the same 12 scopes. Fresh clone: 65/65 tests, build ok, lint "No issues found.". Eligibility: eligible. No-outbound check passed (same result as 2.0.0).
- Fixed: the headline no longer overlaps the legend at about 1000 px (screenshot); the removal result gives a count and drops seed notes (unit test); the button says "Scan" before the first scan (seen live).
- Install link retested on 2.1.0, Jira-only site, site admin only: passed. Install `a91a5af7…`.
- README judge section: the link is in, DRAFT removed (Jarvis approved).

## UPDATE 2026-12-13 00:20 (install link)
- **The production install link works on a Jira-only site with a site-admin-only account.** Confluence is an optional checkbox in the install dialog; it was left unticked. Install: `cbf89006…` production on dunhillgri22. Kept in place; no demo data left.
- Judge steps 1–7 and 9–11 pass through the link. Step 8 wasn't seen (the scan took under 20 s; it passed in the pre-check). 12–14 not run.
- Finding: at about 1000 px width the two-line headline overlaps the legend.
- PRIVACY.md gained an "App logs" section (the install page mentions vendor log access).
- The link is in no repo file. README is still DRAFT until Jarvis confirms.

## UPDATE 2026-12-12 21:50 (production)
- **BLOCKED ON JOANI 7:** the install link needs the owner's public details (support contact, personal-data answer; see PLAN). Everything else is ready.
- Production **2.0.0** deployed from tag **v1.0.0 = dcfb99e** (fresh clone: 65/65, build, lint "No issues found."; exactly the 12 scopes). `forge eligibility -e production`: eligible. No-outbound check on that build: passed. **No "Runs on Atlassian" claim until Jarvis confirms.**
- Publish-findings rechecked on the same commit (development 6.3.0): 25 published, 0 rejected.
- Second site cleaned (150 demo items removed by the app; dev + staging uninstalled). CLI pre-check of production there: judge steps 2–11 pass. Uninstalled again, so the site is clean for the link test.
- DEVLOG: the name is masked in two places (once in my own entry).

## UPDATE 2026-12-12 21:40 (Jarvis work order 1–5 done; 6 not started)
- **Waiting on Jarvis:** (1) masking the real name in one DEVLOG line, since DEVLOG is append-only and the repo is PUBLIC; (2) go for the production deploy; (3) clean site for part C: a third site, or clean up the second site.
- **1 Storage reads:** a full scan reads 4.49 MB → 94 KB; a graph load 877 KB → 70 KB (harness). Real data compresses 6.3×. About 0.6 MB per judge session, about 160 sessions a month free. Merged, development 6.2.0.
- **2 Best Agents:** a real Rovo run on the dev site (6.2.0, no graph read scopes). Numbers identical to the page. MCP also works on 6.2.0.
- **3 Staging** 3.0.0 = main. Installed on the second site as site admin only ✔.
- **4 Production prep:** in PLAN. Eligibility ✔ on both environments; no-outbound check ✔ on this build. 12 scopes.
- **5 Cleanup:** no emails. One real name in DEVLOG (decision above). Images clean. README/RELEASE stale lines fixed.

## UPDATE 2026-12-12T21:03:48+01:00 (second site done)
- The real app without the graph read scopes (dev 6.0/6.1) **installs as site admin only** on the Jira-only second site. The demo landing works without Confluence; demo data loaded into KAN (150 items, confirmation showed KAN + name + count); scan ~30 s for 170 items; cascade, headline and capability panel OK. Agent not testable there (Rovo off). Two small bugs fixed (stale map in the empty state; rovo "unknown" in the panel).
- feat/no-graph-read merged after a fresh clone (61/61, build, lint "No issues found."). README + RELEASE: no org admin needed.
- Usage this month: functions 530.8 of 200,000 GB-s; **KV reads 0.0594 of 0.1 GB**; KV writes 0.0178 of 0.1 GB; $0 charges. Keeping scans light.

## UPDATE 2026-12-12T20:53:12+01:00 (scope bisect done)
- A (storage), B (+Jira + object write), C (+Confluence) install as site admin only. **D (+read:graph:user/team) is refused**, and so is the control (storage + graph reads only). The throwaway app is uninstalled and **deleted** (console shows only fault-line).
- Branch **feat/no-graph-read** (9094ed8): the 2 read scopes and the team-read step are removed, and README/RULES-NOTES say the TWG bonus is weak. Fresh clone: 61/61, build ok, lint = only the expected scope-change approval. **Not merged or deployed: waiting for Jarvis's OK** (scope change to the real app).

## UPDATE 2026-12-12T20:02:34+01:00 (UI polish)
- Polish items 1–7 done and merged (feat/polish; fresh clone 67/67, build, lint "No issues found."). Development 5.3.0. Before/after screenshots in docs/evidence (demo only). Untested live: reduced motion, the first-scan box, the Former user tooltip.
- Still blocked: the scope bisect (**BLOCKED ON JOANI 6**: register the throwaway app; Developer Terms + billing clause).

## UPDATE 2026-12-12T19:53:32+01:00 (scope bisect)
- The throwaway app can't be registered without accepting the Developer Terms + a billing clause → **BLOCKED ON JOANI 6** (command in PLAN). Nothing registered. Continuing with the UI polish queue.

## UPDATE 2026-12-12T19:51:03+01:00 (Jarvis test: judges' build, site admin only)
- Development 5.1.0 (= release/judges, 0 app files differ) deployed. Install as site admin only → **still 403**. Requested scopes (14): write/read/delete:object:jira, storage:app, read:jira-work, read:jira-user, write:jira-work, read:page/space/comment:confluence, write:page:confluence, read:confluence-user, read:graph:user:atlassian, read:graph:team:atlassian.
- The cause isn't proven to be the graph scopes. PLAN has the PROPOSAL plus a cheap test (a throwaway app without graph scopes). **Waiting for Jarvis's decision; no scope change.**

## UPDATE 2026-12-12T19:48:08+01:00 (second site, retry 3)
- The account now has Jira admin (ADMINISTER true), but the install is still 403 "Principal has insufficient permissions". Roles shown: Jira Administration App admin; Jira User + User access admin; App admin on Insights/Assets/Goals/Projects; **not Organization admin**. Likely cause: an org admin is needed for apps with Teamwork Graph scopes (SPIKES.md). Nothing changed. Decision in PLAN (BLOCKED ON JOANI 5).

## UPDATE 2026-12-12T19:43:03+01:00 (second site, retry)
- The install is still refused (403). The account is "Site admin" in the user list, but its **Jira role is User**, not App admin, so Jira's ADMINISTER permission is false. **BLOCKED ON JOANI 5:** set the Jira role to App admin (exact steps in PLAN). Steps 2–5 not run; nothing created on that site.

## UPDATE 2026-12-12T16:21:38+01:00 (Jarvis: second site)
- **Merged:** release/judges is in main (e8f7ffc, tag v1.0.0-rc1) after a green fresh clone (61/61, build, lint "No issues found."). The Teamwork Graph claim is scaled down in README and RULES-NOTES. No production deploy.
- **Second site:** `forge install -e development` was refused, 403 "Insufficient permissions to install app". bardhojorgo22 is a Jira user on dunhillgri22-1797086032867 but **not site admin** (ADMINISTER false, no site-admins group). **BLOCKED ON JOANI 5** (PLAN). Steps 2–5 of the second-site order wait on it; nothing was created on that site.
- **RELEASE.md:** an install link needs **production** (the answer is in part B).
- **Polish item 2:** investigated. 49→46 was This site mode; demo gives 67→59. Resilience already prices in single-holder work, so it barely moves (≤6.4 points on demo). No formula or seed change. The fix is the on-screen wording plus the hero headline (next).

## UPDATE 2026-12-12T16:09:11+01:00 (after Jarvis's review decisions 1–6)
- **Evidence gaps (d)(e)(f): closed with tests.** 34 → 61 tests, mocked Forge runtime for the server writes. A mutation check showed they catch real bugs (after one extra test). One new test **found a real scan bug** (short Jira pages → items skipped; fails closed, no leak; no live result affected) — fixed. Cap defined once. Merged to main.
- **(d) live:** team read verified on dev and on staging; evidence `2026-12-12-twg-team-scenario-live.png` (crop, no person names).
- **Graph scopes (decision 1): not clean → recommend removal.** All reads work as the user, but they add 0 new person→page edges, 0 new links, 0 team spaces over REST; "updated by" is blocked by the server (`roles` filter not implemented). Removal prepared on `release/judges`.
- **Judges' build (decision 4):** `release/judges` 5d09f09, trigger + probe + 4 scopes removed; deployed to **staging 2.0.0 only**; **`forge eligibility`: eligible for Runs on Atlassian**; team read still works there. **Not in production.**
- **Freeze (3):** PLAN updated: last production deploy Mon Dec 21 18:00, hotfix rule, no deploys after Dec 22 21:00.
- **npm audit (5):** the 5 highs were build-only (not in the bundle); cleared with a non-breaking override. 8 moderate left (no non-breaking fix). Install scripts flagged: esbuild, iframe-resizer.
- **Needs Jarvis:** confirm scope removal (then merge `release/judges`) and the scaled Teamwork Graph claim. **Needs Joani:** second account/site by Tue Dec 15 (PLAN, BLOCKED 3–4).
- **Next:** UI polish queue (Jarvis's list), starting with the score-clarity investigation, demo-company mode only.

## STATE OF PLAY (2026-12-12T15:22:30+01:00, from files and git, for Jarvis's review)

All branches below are merged into `origin/main` (checked with `git merge-base --is-ancestor`). Tests: `npm test` in app/ → 34/34; every test name is in DEVLOG. "No automated test" means only live runs logged in DEVLOG cover it.

| Step | Status | Branch → main | Automated tests | Evidence (docs/evidence) | Gaps |
|---|---|---|---|---|---|
| a) Permission-leak fix | **DONE** | committed on main: 40468de | visibility.test.js (3): per-user visible sets; "two users, same question"; finding audience = intersection | none (the two-user test and the real Rovo call are logged as text in DEVLOG; screenshots would show real accounts) | No screenshot. Pages are checked only for the person asking (scope proposal open) |
| b) Load demo data, confirmed, on an empty site | **DONE on an empty *project***; an empty *site* is **not proven** | 74fddb3, 2c44781 on main; dialog in feat/xray (a1d3d22); picker in feat/seed-picker (a7d2032) | seedplan.test.js (4): plan, two round trips, label+property rule. **The Jira write/remove code (demoseed.js) has no automated test** | load-demo-data-confirm(-tarnwick).png, seed-picker-default.png, seed-confirm-step.png | Empty-site run needs the second site (RELEASE part C) |
| c) Real UI on feat/xray: x-ray, cascade, scrubber, explain, presets, foreground measurement, screenshots | **DONE** | feat/xray → a1d3d22 | No UI tests; the engine underneath has 21 (cascade, reason chains, criticality, resilience, determinism) | xray-landing-(demo/tarnwick).png (map, presets, score), xray-cascade-explain-(demo/tarnwick).png (ripple, scrubber at day 56, explain chain), perf-322-nodes-site-in-frame.png | Perf: p95 8.3–8.5 ms in the frame, foreground; ~0.5 s stalls are not app JS, cause unproven (Joani's normal-Chrome run pending) |
| d) Teamwork Graph team data (45 min) | **DONE (team read only)** | committed on main: 06abe2f; applied after the scan via feat/scan-steps (3a24fa5) | withteams.test.js (2), pure apply only. **The GraphQL read (`readTeams`) has no automated test** | **none showing it working.** twg-introspection.jpg is the stage-5b schema dump from *before* the read worked (`AtlassianUserInTeamsResponse: []`), so it doesn't count | No screenshot (site views show real names). Live result in DEVLOG: 1 real team, 9 of 23 real people |
| e) Background scan with cap and "scanned N of M" | **DONE** | feat/scan-steps → 3a24fa5; provenance added in a7d2032 | **No automated test for scanstep.js** | scan-progress-in-frame.png: "Scanning (access lists): 1000 of 1000 · 1000 work items so far" | Real runs: 144.9–149 s for 1000; 0 hidden after the retry queue. `SCAN_CAP = 1000` is defined twice (service.js, scanstep.js), same value; a trap, not yet fixed |
| f) Stretch: healing | **PARTIAL** | stretch/healing → 39cf10a | heal.test.js (3), engine only. **The Jira task create/remove code (healing.js) has no automated test** | heal-panel-priya-synthetic.png (ticked handovers, 49→51, 25→11, 24→12, "Create 6 handover task(s)…") | Built: suggestions, before/after, approved Jira handover tasks and exact removal. **Not built:** Confluence handover docs, issue/page panels, weekly scheduled scan |

**(d) exactly.**
- *Read, as the user who pressed Scan, right after the scan (`scanTeams` → `readTeams`, service.js):* for up to 60 scanned real people (those with account ids, not synthetic), `atlassianUserInTeams(userId: "ari:cloud:identity::user/<accountId>", first: 25)`, selecting only `... on AtlassianTeam { id displayName }`.
- *How teams are formed:* a team's members are the scanned people who list it. Each person gets one team, the one with the most scanned members. Teams with fewer than 2 scanned members are dropped. Failures become a warning, never an error.
- *Not read:* team members who weren't scanned; `atlassianTeamMembers` (used only in the About → diagnostics probe, `twgIntrospect`); names or emails of members; teams beyond the first 25 per person (no paging); people beyond the first 60; work items, pages, projects or spaces through the graph (all of those come from REST).
- So the scopes `read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence` and `read:graph:space:confluence` are declared but used by no query (decision in RELEASE part A step 3).
- *No background reads:* `asApp()` has no graph access (S4).
- *Writes (stage 5, not part of d):* findings as `atlassian:document` objects through the connector, linked to their work items.

**(e) exactly.** The cap is the 1000 most recently updated work items (`updated >= -3650d order by updated DESC`). M comes from `POST /rest/api/3/search/approximate-count`. The person who started the scan sees "Scanning (<phase>): N of M (capped at the 1000 most recently updated of about X) · K work items so far"; everyone else sees a percentage. The phases are: work items, page links, access lists, pages, saving. The scan resumes after the page closes (now labelled "resumed"), retries 429/5xx, and runs a slow retry queue for access lists.

**(f) exactly.** Engine: `app/src/engine/heal.js`. Server writes: `app/src/healing.js` (checks CREATE_ISSUES as the user, then creates as the app; label `fault-line-healing`; links "relates to"; exact removal). UI: `app/static/app/src/heal.js` (scenario panel → Heal → Suggest handovers; About → Handover tasks…).

**Next (unblocked, docs only until the review):** README judge section (DRAFT), docs/RELEASE.md, freeze plan in PLAN.md: all done this session. Waiting on Jarvis's review before any code; waiting on Joani for the second account (PLAN, BLOCKED ON JOANI 3–4).

## MORNING REPORT (session after the overnight crash, 2026-12-12 afternoon)

**Recovery:** nothing was lost. main = origin/main, the tree was clean, and the last DEVLOG entry was complete. The 40468de permission-leak fix still passes (25/25 at that commit; main 34/34). Work order steps b–f had already been done before the crash, so this session applied only the new decisions.

**Done this session (all on main, pushed, deployed to development 4.35.0):**
- Demo company is now **Tarnwick Labs** (one constant, `ORG_NAME`; every label derives from it; no "Halden" left in code, bundle or site data).
- Our demo site: the old 150 labelled items were removed (0 left), our project was renamed "Tarnwick Labs demo (synthetic)" (key HWDS), and 150 new Tarnwick items were seeded (HWDS-157…), all labelled and read back through REST.
- Rescan: 1000 of about 48,388 work items in 145.6 s; the map matches the numbers from before the reseed.
- New evidence: `docs/evidence/2026-12-12-*-tarnwick.png` (demo data only).
- PLAN.md: category **Apps for Software Teams**, code freeze **Mon Dec 21 evening**.
- **Demo-data picker (approved):** it defaults to "Choose a project…" with Continue disabled. It lists only projects you can create work items in, and the server checks that permission again. A second step shows the project key, name and "150 new work items will be created in HWDS" before anything is written. Tested live; the demo data was re-seeded through it (HWDS-307…).
- **Leftover scan:** it was started from the Jira page by the browser's own account (proved from code). Invocation metrics put it in last night's final half hour, before the crash. The exact job record was overwritten, so the cause is "most likely", not proven. Scans now record how they were started and every resume, and the page says "resumed" out loud (tested).
- **Work order c–f:** already done before the crash (feat/xray merged as a1d3d22, evidence in docs/evidence). Nothing to rebuild; next is stage 9.

**My mistakes this session (in DEVLOG):** "tests 0" (my shell lacked nvm), and I briefly claimed "Forge login lost" (my script didn't source the env file). Both are corrected; the scripts now source both.

**What Jarvis/Joani must decide (carried over, still open):**
1. Scope proposals (NOT deployed): `read:content.permission:confluence`, `manage:jira-project`.
2. Scan cap 1000 (about 2.5 min): keep it, or lower it for the judges' demo?
3. Commit author email: switch to the GitHub noreply address?
4. Create a "Tarnwick Labs demo (synthetic)" Confluence space so demo pages and handover docs can be seeded?
5. Old unlabelled test items FLPTS and CLSD-6/7/8: who deletes them?
6. Joani: run "Measure frame rate" once in a normal Chrome (no automation extension) to settle the 0.5 s stall question.
7. Before the judges' build: remove the spike web trigger, the Teamwork Graph probe button and twgIntrospect.
8. Untested: the picker as a user who lacks CREATE_ISSUES in some projects (it needs a second account set up). OK to use the permission-test account from 40468de for this?

## Done
- a) permission fix · b) seed · c) UI · d) Teamwork Graph teams · e) capped resumable scan · f) healing stretch (partial) · Tarnwick Labs rename and reseed · demo-data picker and confirmation · scan provenance.

## In progress
- Nothing. Waiting for Jarvis's state-of-play review before code.

## BLOCKED
- Items 1, 4 and 6 above, S9 (Rovo-off test), and the install-link test (second account, PLAN BLOCKED ON JOANI 3).

## Last commit
9d86f33 DEVLOG/PLAN/STATUS: judges' build on staging (eligible), scope result, evidence
