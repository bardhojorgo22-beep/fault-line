# STATUS (updated 2026-12-23 19:15 Tirana)

**Live:** <https://fault-line-alpha.vercel.app> and <https://fault-line-alpha.vercel.app/agent>
Long run in progress until 25 Dec 08:00. Ranked work list: `BACKLOG.md`. Older entries: `docs/STATUS-HISTORY.md`.

## Changed today
- Live: private repository names stay out of logs, risk ranking and first week, "doubts left in their files and commits",
  accessibility and security fixes, refused claims and counters in Sentry (agent v40).
- Evaluation of v39 on 14 public repositories, 3 runs each, all 42 finished: claims fully shown by their quotes 59%
  (development) and 64% (held out). Harness and raw runs in `eval/`.
- In Sentry: a dashboard of nine widgets and a monitor for the daily quota.
- `docs/DEV-POST.md` rewritten, with screenshots and the evaluation table (about 2,800 words). README has a diagram.
  `docs/PLAIN-EXPLAINER.md` teaches the project from the start, with judge questions.
- Fixed: a rewrite that held only questions hid what the second reader had found.
- Fixed and live: commits an AI tool signs as itself counted as a person's (tornado's saved brief suggested one as
  successor). Also round three's page and article fixes.

- `/agent` redesigned and live: one run and its trace on the first screen; a visitor's own run fills the trace as it goes
  (checked with one live run: 31 spans, 35 s).
- The main page no longer makes Safari's engine report a loop; no overflow or axe findings at 320 and 1280 px in Chrome,
  Firefox and WebKit.
- Live: round two's page fixes (the program's question on the first screen, waterfall text, new cover) and a wider
  removal of names from the agent's sentences.

## In progress
- Better evidence for claims (`feat/substance`), to be graded after 09:00 on 24 Dec.
- Having the brief cover the first-week files (`feat/first-week`), to be measured after grading.
- After both: re-record the five saved runs. Until then the saved tornado run still shows the old successor.

## Broken or weak
- The writing model's free requests for 23 Dec ran out at about 17:39 (my testing). Until 09:00 on 24 Dec live runs use
  the second model. Saved runs are unaffected. The quota monitor fired (`FAULT-LINE-7`); I make no more model calls
  until 09:00.
- The saved Flask run shows "0 of 5 claims fully shown by their quotes".
- Safari and a real phone are untested.
- A contributor's first name or surname written on its own is not removed before text goes to Gemini and Sentry.

## Needed from Joani
1. **Age.** The Sentry challenge and Google's Gemini terms say 18 or older; Checkpoint says 13 to 18. If you are under 18,
   do not enter the Sentry one, and tell me so that I turn the agent's live runs off.
2. **The DEV post, by 28 Dec 08:59 Tirana:** rewrite it in your own words. Fix or delete each `CONFIRM` sentence, then
   post it.
3. **26 or 27 Dec:** read the Lineage terms and privacy pages before I upload the report.
4. **After the Lineage report:** new GitHub App client secret and `SESSION_SECRET` in Vercel.
5. **Optional:** the repository's "About" line on GitHub still describes only the Jira app.
