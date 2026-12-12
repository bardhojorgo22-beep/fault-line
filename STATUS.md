# STATUS (updated 2026-12-12T14:34:58+01:00)

## MORNING REPORT (session after the overnight crash, 2026-12-12 afternoon)

**Recovery:** nothing was lost. main = origin/main, the tree was clean, and the last DEVLOG entry was complete. The 40468de permission-leak fix still passes (25/25 at that commit; main 34/34). Work order steps b–f had already been done before the crash, so this session applied only the new decisions.

**Done this session (all on main, pushed, deployed to development 4.35.0):**
- Demo company is now **Tarnwick Labs** (one constant, `ORG_NAME`; every label derives from it; no "Halden" left in code, bundle or site data).
- Our demo site: the old 150 labelled items were removed (0 left), our project was renamed "Tarnwick Labs demo (synthetic)" (key HWDS), and 150 new Tarnwick items were seeded (HWDS-157…), all labelled and read back through REST.
- Rescan: 1000 of about 48,388 work items in 145.6 s; the map matches the numbers from before the reseed.
- New evidence: `docs/evidence/2026-12-12-*-tarnwick.png` (demo data only).
- PLAN.md: category **Apps for Software Teams**, code freeze **Mon Dec 21 evening**.

**My mistakes this session (in DEVLOG):** "tests 0" (my shell lacked nvm), and I briefly claimed "Forge login lost" (my script didn't source the env file). Both are corrected; the scripts now source both.

**What Jarvis/Joani must decide (carried over, still open):**
1. Scope proposals (NOT deployed): `read:content.permission:confluence`, `manage:jira-project`.
2. Scan cap 1000 (about 2.5 min): keep it, or lower it for the judges' demo?
3. Commit author email: switch to the GitHub noreply address?
4. Create a "Tarnwick Labs demo (synthetic)" Confluence space so demo pages and handover docs can be seeded?
5. Old unlabelled test items FLPTS and CLSD-6/7/8: who deletes them?
6. Joani: run "Measure frame rate" once in a normal Chrome (no automation extension) to settle the 0.5 s stall question.
7. Before the judges' build: remove the spike web trigger, the Teamwork Graph probe button and twgIntrospect.
8. NEW: approve the stage-9 UX proposal in PLAN.md (the demo-data project picker defaults to "Choose a project…", because today it defaults to CLSD).

## Done
- a) permission fix · b) seed · c) UI · d) Teamwork Graph teams · e) capped resumable scan · f) healing stretch (partial) · Tarnwick Labs rename and reseed.

## In progress
- Nothing.

## BLOCKED
- Items 1, 4 and 6 above, and S9 (Rovo-off test).

## Last commit
20b7774 DEVLOG: Tarnwick deploy, demo data replaced on our site, rescan; evidence; PLAN: stage-9 picker proposal
