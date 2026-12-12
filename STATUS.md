# STATUS (updated 2026-12-12T15:08:33+01:00)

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
- Nothing.

## BLOCKED
- Items 1, 4 and 6 above, and S9 (Rovo-off test).

## Last commit
a7d2032 Merge feat/seed-picker: safer demo-data picker and confirmation, scan provenance (fresh-run test passed)
