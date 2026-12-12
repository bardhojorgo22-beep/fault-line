# STATUS (updated 2026-12-12T02:52:24+01:00)

## Done (all on main, pushed)
- a) Permission leak fixed, with a two-user before/after test (DEVLOG "Session 3"); also checked in a real Rovo call.
- Rename: the demo company is **Halden Works** (a software company), set in one constant, `ORG_NAME` in app/src/engine/org.js.
- b) "Load demo data": confirmed and step-wise; removal deletes only items that still carry the label. Ran on our demo site, creating 150 synthetic work items in project HWDS ("Halden Works demo (synthetic)").
- c) First real UI: org x-ray, cascade ripple, time scrubber, explain panel, presets. Merged after a fresh-run test.
  - Measured inside the frame, foreground tab: 322 nodes, p95 8.3 ms, avg 78.9 FPS; 215 nodes, p95 8.3 ms, avg 62 FPS. Each run had one unexplained frame of about 0.5 s.
  - Evidence: docs/evidence/2026-12-12-*.

## In progress
- d) Teamwork Graph team read (45-minute time-box).

## Next
- e) Background scan with a cap and "scanned N of M". The current scan takes about 20 s inside a 25 s resolver limit, so it is at risk on bigger sites.
- Look into the single ~0.5 s frame. Remove the spike trigger and twgIntrospect before the judges' build.

## BLOCKED / needs Jarvis
- Scope proposals (NOT deployed, PLAN.md):
  - `read:content.permission:confluence`: check pages for any user.
  - `manage:jira-project`: let "Load demo data" create its own project on an empty site. Today the user must create one first; the dialog says so.
- Commit author email is Joani's personal address (the existing git config, already in public history). Switch to the GitHub noreply address from now on?
- Demo pages: none were seeded, because no Confluence space on the demo site is ours. Should I create a "Halden Works demo (synthetic)" space in the UI?
- Deleted Teamwork Graph objects can still be fetched by id with 0 principals: probably tombstones, unproven.

## Last commit
a1d3d22 Merge feat/xray: org x-ray UI, cascade, scrubber, explain panel, presets, demo-data dialog (fresh-run test passed)
