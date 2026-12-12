# STATUS (updated 2026-12-12T02:22:47+01:00)

## Done
- Permission leak fixed and proven with two users (DEVLOG "Session 3"); commit 40468de.
  - Answers are filtered per caller. With no caller, nothing from the site is returned.
  - Findings are readable only by the people who can browse every item they mention.
  - The old EVERYONE-visible findings were deleted.

## In progress
- Seed "Halden Works" (software company, synthetic) as real Jira issues via a confirmed "Load demo data" action.

## Next
- Org x-ray UI on `feat/xray` → cascade, scrubber, explain panel, presets; performance measured inside the frame.
- Teamwork Graph team read (45-minute time-box).
- Background scan with a cap and "scanned N of M".

## BLOCKED / needs Jarvis
- Scope proposal (NOT deployed): `read:content.permission:confluence`, to check pages for any user (see PLAN.md).
- Deleted Teamwork Graph objects can still be fetched by id with 0 principals: probably tombstones, unproven. Will recheck.

## Last commit
40468de Fix permission leak: answers filtered to what the caller can see (scan-time browse lists + live page check as the user, fail closed), findings readable only by everyone who can open every item they mention; two-user before/after test in DEVLOG
