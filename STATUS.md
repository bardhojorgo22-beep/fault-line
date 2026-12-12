# STATUS (updated 2026-12-12T03:35:28+01:00)

## Done (all on main, pushed)
- a) Permission leak fixed, with a two-user before/after test (DEVLOG "Session 3"); also checked in a real Rovo call.
- Rename: the demo company is **Halden Works** (a software company), set in one constant, `ORG_NAME` in app/src/engine/org.js.
- b) "Load demo data": confirmed and step-wise. Ran on our demo site, creating 150 synthetic work items in project HWDS.
- c) Org x-ray UI: cascade, scrubber, explain panel, presets. Measured in the frame (foreground): 322 nodes, p95 8.3 ms, avg 78.9 FPS.
- d) Teamwork Graph teams: a clean read in 16 of 45 minutes, read as the signed-in user.
- e) Scan with a cap and on-screen progress: step-wise and resumable, with the cap at 1000 most recently updated work items.
  - Real numbers on the demo site: 1000 of about 48388 work items in 146–149 s; 0 hidden items after the rate-limit retry queue; 1 real team covering 9 of 23 real people.
  - A server-side Forge queue was tried first and rejected every push with "400 Bad Request". It was removed (DEVLOG). No scope change.
  - Evidence: docs/evidence/2026-12-12-scan-progress-in-frame.png

## In progress
- Look into the single ~0.5 s frame in the performance runs (time-boxed).

## Next
- f) stretch/healing (only because a–e are green).
- Before the judges' build: remove the spike web trigger, twgIntrospect and the probe button.

## BLOCKED / needs Jarvis
- Scope proposals (NOT deployed, see PLAN.md): `read:content.permission:confluence`, `manage:jira-project`.
- Commit author email is Joani's personal address (existing git config, already public). Switch to the GitHub noreply address?
- Demo pages: none were seeded, because no Confluence space on the demo site is ours. Should I create a "Halden Works demo (synthetic)" space?
- Old test items (project FLPTS, CLSD-6/7/8) are not labelled synthetic, so I left them alone. Who deletes them?
- S9 (Rovo-off test): needs a second developer site (creating an account is not allowed overnight) or Joani's OK to toggle Rovo. Left for daytime.
- Scan cost: about 150 s for 1000 items, with the page kept open. Is a 1000 cap right for judging, or should it be lower (faster first view)?

## Last commit
3a24fa5 Merge feat/scan-steps: capped resumable scan with progress
