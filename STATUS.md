# STATUS (updated 2026-12-23 11:45 Tirana)

**Live:** <https://fault-line-alpha.vercel.app> and <https://fault-line-alpha.vercel.app/agent>
Long run in progress until 25 Dec 08:00. Ranked work list: `BACKLOG.md`. Older entries: `docs/STATUS-HISTORY.md`.

## Changed today
- The two held branches are live: private repository names stay out of logs, a link to the agent, no 320 px overflow.
- The handover now ranks files by risk, gives a first-week plan and has a fuller download. Checked with one live run.
- Seven independent judge reviews, merged into a ranked backlog.

## Being fixed now
Accessibility, two denial-of-service weaknesses in the scanner, what Sentry actually stores, a section listing the doubts
the leaver never resolved, and a repeatable evaluation.

## Broken or weak
- The saved Flask run shows "0 of 5 claims fully shown by their quotes"; some quotes are printed two or three times.
- `/agent` does not explain itself or show its trace at a glance.
- The DEV post has no Sentry screenshots yet. Conversations are hard to read in Sentry.
- Safari and a real phone are untested.

## Needed from Joani
1. **Age.** The Sentry challenge and Google's Gemini terms say 18 or older; Checkpoint says 13 to 18. If you are under 18,
   do not enter the Sentry one, and tell me so that I turn the agent's live runs off.
2. **By 28 Dec 08:59 Tirana:** write the DEV article in your own words and post it.
3. **26 or 27 Dec:** read the Lineage terms and privacy pages before I upload the report.
4. **After the Lineage report:** new GitHub App client secret and `SESSION_SECRET` in Vercel.
5. **Optional:** the repository's "About" line on GitHub still describes only the Jira app.
