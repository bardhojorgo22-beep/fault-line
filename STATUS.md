# STATUS (updated 2026-12-24 10:48 Tirana)

**Live:** <https://fault-line-alpha.vercel.app> and <https://fault-line-alpha.vercel.app/agent>
Long run in progress until 28 Dec 08:00 at the latest. Ranked work list: `BACKLOG.md`. Older entries: `docs/STATUS-HISTORY.md`.
Work is on the branch `cloud/polish`; nothing more goes to `main` or the live site without Joani's yes.

## Standby test: passed (24 Dec, 01:23 to 01:48)
Idle and unlocked on mains for 25 minutes: 49 heartbeats 30 to 32 s apart, screen on throughout, no standby and no
network drop in the Windows logs. Not covered: lid closed, screen locked, charger unplugged (on battery it still
sleeps after 15 minutes).

## Waiting for your yes: put `cloud/polish` on the live site
**Changed since the note of 01:56:** the measured agent changes (v41 and v42) are now part of it.

**What would change**
- The agent: claims keep fuller quotes, and the brief covers far more of the first-week files. Measured: 16 to 39 of
  48 first-week files cited; share of claims fully shown 86% to 80%; input tokens up 11% (`AGENT_LOG.md` §44).
- `/agent`: a new first screen. Three steps say what it does, it opens on the psf/requests run with the claim the check
  threw out beside the trace, the whole trace fits a laptop screen, the trace replays once, and there are three Sentry
  screenshots.
- Handover plans on the main page: the "% of changes" figures are corrected (58 of 271 differ on the saved examples).
- Live scans: files such as `history.js` or `news.py` are no longer skipped as release notes, and a commit dated in the
  future no longer makes other people look inactive, so some numbers can change.
- Live runs: a saved answer or a wrong request no longer uses one of the 60 daily runs. Smaller fixes: a cut-off
  connection, punctuation in names in plan headings, a commit subject quoted with escapes.

**What could break:** `/agent` changed a lot. One real live run on the new code worked end to end (39 s, no console
errors), but only 7 of its 14 claims and questions passed, on a repository with tiny setup scripts.
Screenshots or a video that show a handover plan may no longer match its percentages. The Jira app is not touched.

**How it was tested:** 252 scanner tests and 121 Jira app tests pass and the site builds. The built site, served here
with the live security policy, showed no overflow, console errors or accessibility violations in Chromium, Firefox and
WebKit at 320 and 1280 px (before the agent changes, which do not change the pages' layout). Not tested: Safari, a
real phone, a screen reader.

**Roll back:** in `C:\Users\HP\fault-line-deploy` run
`vercel rollback https://fault-line-h6cqpsg92-bardhojorgo22-beeps-projects.vercel.app` (the version live now, from 23 Dec
20:48). After a deploy I would do one live run and check both pages before calling it done.

## Put the laptop back when you are home
- **`monitor-timeout-ac` must go back to 10.** It was set to 0 (screen never off on mains) on 24 Dec so the laptop stays
  reachable. Undo: `powercfg /change monitor-timeout-ac 10`.
- **The locked-screen timeout on mains was 30 seconds** and was set to 0 (never) on 24 Dec. Undo:
  `powercfg /setacvalueindex SCHEME_CURRENT SUB_VIDEO VIDEOCONLOCK 30` then `powercfg /setactive SCHEME_CURRENT`.
- Screen brightness was set from 100% to 0%. Turn it back up.
- Remote Control now starts with every session (`remoteControlAtStartup: true` in `.claude\settings.json`). Keep it or
  remove it, as you like.

## Changed today
- Live: private repository names stay out of logs, risk ranking and first week, "doubts left in their files and commits",
  accessibility and security fixes, refused claims and counters in Sentry (agent v40).
- Evaluation of v39 on 14 public repositories, 3 runs each, all 42 finished: claims fully shown by their quotes 59%
  (development) and 64% (held out). Harness and raw runs in `eval/`.
- In Sentry: a dashboard of nine widgets and a monitor for the daily quota.
- `docs/DEV-POST.md` rewritten, with screenshots and the evaluation table (about 2,800 words). README has a diagram.
  `docs/PLAIN-EXPLAINER.md` teaches the project from the start, with judge questions.
- Fixed: a rewrite that held only questions hid what the second reader had found.
- Fixed and live after a Checkpoint-style review of the main page: Python imports pointed at same-named files (on
  flask, a one-line test stub "imported by 43 files"); the handover plan now starts with source code; "After the
  handover" says what it costs; plus smaller faults. One scan can no longer run the function out of memory.
- **Main page numbers changed (real errors, fixed and live).** Files were shown as stalled although other active people
  had changed them, and some imports were read wrongly or missed. Flask now says 108 stall, 38 slow (was 113 and 33);
  express 56 and 94 (was 72 and 23); tornado 211 and 81 (was 259 and 33). The spoken video lines still hold. Record from
  the site as it is now.
- Live: source files under `bin/` folders count (Rust's `src/bin/` was invisible). The article is tighter (about 2,500
  words, 12 pictures) with a new cover.
- The laptop was on battery and asleep from 20:49 to 00:47 (charger disconnected, lid closed), so nothing ran then.
- Fixed and live: commits an AI tool signs as itself counted as a person's (tornado's saved brief suggested one as
  successor). Also round three's page and article fixes.

- `/agent` redesigned and live: one run and its trace on the first screen; a visitor's own run fills the trace as it goes
  (checked with one live run: 31 spans, 35 s).
- The main page no longer makes Safari's engine report a loop; no overflow or axe findings at 320 and 1280 px in Chrome,
  Firefox and WebKit.
- Live: round two's page fixes (the program's question on the first screen, waterfall text, new cover) and a wider
  removal of names from the agent's sentences.

## On `cloud/polish`, not live
- `/agent` redesigned again around the saved runs; eight bugs fixed with tests; explainer rewritten and article made
  plainer. Details of what a deploy would change are above.

## In progress
- Nothing is running. Both improvement branches are measured and merged into `cloud/polish`.
- After a deploy: re-record the five saved runs and update the article's numbers. Until then the saved tornado run still
  shows the old successor.

## Broken or weak
- The saved Flask run shows "0 of 5 claims fully shown by their quotes".
- Safari and a real phone are untested.
- A contributor's first name or surname written on its own is not removed before text goes to Gemini and Sentry.

## Needed from Joani
1. **One eligibility question about the Sentry entry**, asked in chat. Answer it before posting.
2. **Demo video:** `docs/SUBMISSION.md` still lists it as to record. If it is recorded, add its link there and on
   Devpost. It matters more than any remaining fix.
3. **The DEV post, by 28 Dec 08:59 Tirana:** rewrite it in your own words. Fix or delete each `CONFIRM` sentence, then
   post it.
4. **26 or 27 Dec:** read the Lineage terms and privacy pages before I upload the report.
5. **Before the Lineage upload:** the account step described in chat.
6. **Optional:** the repository's "About" line on GitHub still describes only the Jira app.
