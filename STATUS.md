# STATUS (updated 2026-12-24 12:38 Tirana)

**Live:** <https://fault-line-alpha.vercel.app> and <https://fault-line-alpha.vercel.app/agent>
Long run in progress until 28 Dec 08:00 at the latest. Ranked work list: `BACKLOG.md`. Older entries: `docs/STATUS-HISTORY.md`.
Work is on the branch `cloud/polish`. Any further change to the live site: Joani is told first.

## Standby test: passed (24 Dec, 01:23 to 01:48)
Idle and unlocked on mains for 25 minutes: 49 heartbeats 30 to 32 s apart, screen on throughout, no standby and no
network drop in the Windows logs. Not covered: lid closed, screen locked, charger unplugged (on battery it still
sleeps after 15 minutes).

## Deployed 24 December, 11:51
`cloud/polish` is merged into `main` and live, with the **agent still at version 40**: the new `/agent` first screen, the
handover percentage and scan fixes, smaller fixes. Checked live: both pages in Chromium, Firefox and WebKit at 320 and
1280 px (no errors, overflow or accessibility violations), the API, and one real run (7 of 7 passed, 23 s).

**Roll back** (from `C:\Users\HP\fault-line-deploy`):
`vercel rollback https://fault-line-h6cqpsg92-bardhojorgo22-beeps-projects.vercel.app`

**Why version 42 is not live:** on five repositories neither version was tuned on, it passed 56 of 61 claims (92%)
against 54 of 55 (98%) for version 40, fully shown 20 of 36 against 27 of 35, and took 30 s against 18 s. Five runs a
side is a small sample. Details: `AGENT_LOG.md` §45.

## Your answer is needed (nothing waits on it)
1. **Put newly recorded saved runs on the live site?** The saved tornado run still suggests an AI tool as successor. I can
   record the five again with version 40 on a branch, and show you before anything goes live.

2. **Put agent version 41 live?** It only quotes more of the code under a claim. Against the live version on five new
   repositories: claims passed 93% (50 of 54) against 79% (42 of 53), fully shown 74% against 57%, same time, fewer
   tokens. One run had the model misname a tool, which the live version did not do in its five. It is built and tested on
   `next/live`. Rolling back is one command. (`AGENT_LOG.md` §46.)

**Coming on 25 December, probably the better question:** `next/v43` adds to version 41:
- a one-commit contributor no longer ranks first to take over;
- usernames in profile links are removed. **On the live site now, a `github.com/<username>` link inside a file can still
  reach the model;**
- claims the second reader refused keep their quotes, so the page can show them;
- a comment quoted across several lines is no longer refused;
- the handover plan on the main page links to the agent (public repositories only).

The agent changes are not measured with the model yet. After the quota resets at 09:00 I compare them with the live version
and record the saved runs again (`AGENT_LOG.md` §47).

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

## In progress
- Working through `BACKLOG.md` until 28 Dec 08:00.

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
