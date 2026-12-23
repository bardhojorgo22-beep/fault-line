# STATUS (updated 2026-12-23 17:48 Tirana)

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

## In progress
- Redesign of `/agent`.
- Better evidence for claims, measured with the evaluation (`feat/substance`).

## Broken or weak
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
