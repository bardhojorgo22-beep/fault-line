# STATUS (updated 2026-12-12T03:49:37+01:00)

## MORNING REPORT

**What works (all on main, pushed):**
- **Permission leak fixed.** It was proven with two users and in a real Rovo call. Each person sees only the work items and pages they can open.
- **Halden Works** is the synthetic software company, set in one constant (`ORG_NAME`). "Load demo data" creates it as real Jira work items on an empty project, but only after you confirm.
- **Org x-ray UI** inside Jira: map, cascade ripple, time scrubber, explain panel, preset scenarios.
- **Teamwork Graph teams** are read as the signed-in user. The site now shows a real team preset ("Product Team").
- **Scan with a cap and on-screen progress** ("Scanning (access lists): 720 of 1000 · …"). It resumes if the page is closed. It scans the 1000 most recently updated of about 48,388 work items.
- **Healing loop (stretch):** "Heal → Suggest handovers" proposes a backup per item with a live before/after. After you confirm the exact list, it creates handover tasks in Jira: unassigned, labelled, linked. "Handover tasks…" removes exactly those tasks.

**What's measured (real runs, details in DEVLOG):**
- Scan: 1000 work items in 146–149 s, with 0 hidden after the rate-limit retry queue (the first runs had 43, then 20, hidden by HTTP 429). One real team covers 9 of 23 real people.
- Frame rate in the Atlassian frame (foreground) at 1130 nodes: p95 8.4–8.5 ms. There are periodic ~0.5 s stalls. Instrumentation shows they are **not** our JavaScript (our draw takes 0–1 ms in those frames, and the browser logs no long tasks), but the cause is unproven.
- Healing on this site (Priya, synthetic): 6 handovers move resilience 49→51, stalled if out 25→11, missed due dates 24→12 (HEURISTIC). The real create→verify→remove of HWDS-151…156 worked.
- Tests: 34/34. The fresh-clone install, test, build and lint passed for stretch/healing.

**What's skipped or failed:**
- The Forge async-events queue: every push returned "400 Bad Request" with no detail. I replaced it with the page-driven step scan.
- Not built in the stretch: Confluence handover docs, issue/page panels, the weekly scheduled scan.
- S9 (Rovo-off test) was not done: it needs a second site (no account creation overnight) or Joani's OK to toggle Rovo.

**What Jarvis/Joani must decide:**
1. Scope proposals (NOT deployed, see PLAN.md): `read:content.permission:confluence` and `manage:jira-project`.
2. The scan cap is 1000 (about 2.5 min with the page open). Keep it, or lower it for a faster first view in the judges' demo?
3. Commit author email is Joani's personal address (existing git config, already public). Switch to the GitHub noreply address?
4. Create a "Halden Works demo (synthetic)" Confluence space so demo pages and handover docs can be seeded?
5. Old test items FLPTS and CLSD-6/7/8 are not labelled synthetic, so I left them. Who deletes them?
6. Joani: run "Measure frame rate" once in a normal Chrome (no automation extension) to settle the 0.5 s stall question.
7. Before the judges' build: remove the spike web trigger, the Teamwork Graph probe button and twgIntrospect (planned, not done yet).

## Done
- a) permission fix · b) seed · c) UI · d) Teamwork Graph teams · e) capped resumable scan · f) healing stretch (partial) · frame-stall diagnosis.

## In progress
- Nothing. I stopped at the end of the list.

## BLOCKED
- Items 1, 4 and 6 above, and S9.

## Last commit
39cf10a Merge stretch/healing: healing loop with human approval (fresh-run test passed)
