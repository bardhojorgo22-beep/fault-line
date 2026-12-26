# STATUS (updated 2026-12-26 01:35 Tirana)

**Live:** <https://fault-line-alpha.vercel.app> and <https://fault-line-alpha.vercel.app/agent> (agent version 40, deployed
24 Dec 11:51). Nothing on the live site has changed since. Joani is told before any further change to it.
Run continues until 28 Dec 08:00. Ranked work list: `BACKLOG.md`. Older entries: `docs/STATUS-HISTORY.md`.

**Nothing was done from 24 Dec about 14:20 to 26 Dec 01:30.** The usage limit stopped the work, and it went on when Joani
wrote "Try again". **Only the Sentry entry is worked on now** (Joani, 26 Dec): Checkpoint is submitted with its video, and no
Lineage report is uploaded.

## Where the work is (if it stops, go on from here)
1. DONE, 02:08: over 15 repositories v40 passed 136/151 claims, v44 140/154; no failures (`compare-v44b.md`). v44 meets the rule.
2. WAITING: Joani was asked in chat (26 Dec, 02:12) for a yes to merge version 44 into `main`, deploy it and replace the five saved
   examples. Nothing is deployed before that. The release is ready and tested: branch `next/live44` (297 + 121 tests).
   RUNNING: `S/rec.sh` records the five examples on that branch (worktree `page44`; copies in `/home/hp/fl-run/saved-26dec`).
3. Then: the five saved runs again, and the article's numbers final by tonight (26 Dec).

## Ready, not live: version 44 (branch `next/v44`, 297 scanner and page tests pass)
- **The check reads what the agent files.** Sentry's traces showed that about half of the refused claims were our own
  program's fault. On the same 94 filings, without the model: 82 refusals became 42, and 33 items never seen before are now
  checked. 4,005 altered quotes tried, none accepted. (`AGENT_LOG.md` §48 and §51, `eval/results/traces/`)
- **A true quote can stop a run on the live site** (found by a random test; no recorded run is known to have hit it). Fixed.
- **`/agent` rebuilt** so a visitor who knows no code sees what it is, what to press and why.
- **Names:** usernames in profile links, and names in Chinese, Japanese, Korean and Thai, are removed. On the live site both
  can still reach the model.
- One-commit contributors no longer rank first to take over; the plan on the main page links to the agent.

**Being measured now (26 Dec, 01:32 on):** version 43 against the live one (rule in `eval/results/compare-v43.md`), then
version 44 on the same repositories (`compare-v44.md`), then the five saved runs again. Then Joani is asked once.

## Also on a branch
`next/v45`: the second reader also refuses a question that has the code the wrong way round. Test set and pass mark written
beforehand (`eval/results/questions-v45.md`); needs about 16 model requests.

## Roll back the live site
From `C:\Users\HP\fault-line-deploy`: `vercel rollback https://fault-line-h6cqpsg92-bardhojorgo22-beeps-projects.vercel.app`

## Put the laptop back when you are home
- **`monitor-timeout-ac` must go back to 10.** It was set to 0 (screen never off on mains) on 24 Dec so the laptop stays
  reachable. Undo: `powercfg /change monitor-timeout-ac 10`.
- **The locked-screen timeout on mains was 30 seconds** and was set to 0 (never) on 24 Dec. Undo:
  `powercfg /setacvalueindex SCHEME_CURRENT SUB_VIDEO VIDEOCONLOCK 30` then `powercfg /setactive SCHEME_CURRENT`.
- Screen brightness was set from 100% to 0%. Turn it back up.
- Remote Control now starts with every session (`remoteControlAtStartup: true` in `.claude\settings.json`). Keep it or
  remove it, as you like.

## Broken or weak
- The live saved Tornado run suggests an AI tool's account as successor. Fixed once the runs are recorded again.
- The live page says "10 of 10 passed both checks" for Tornado; the second reader does not read questions. Fixed in v44.
- The agent is not faster yet. 37 of 50 saved runs filed their brief twice, which costs a median of 5.7 s.
- Safari itself and a real phone are untested (WebKit and phone sizes are).
- A first name or surname on its own is not removed before text goes to Gemini and Sentry.

## Needed from Joani
1. **A yes or no to the new version on the live site,** asked in chat once the comparison is done.
2. **The DEV post, by 28 Dec 08:59:** rewrite `docs/DEV-POST.md` in your own words once its numbers are final (tonight).
   `docs/DEV-POST-NOTES.md` lists what to confirm first.
3. **Sentry is signed out in Chrome on the laptop** since a restart on 26 Dec 01:21. One more picture waits for it: trace
   `42a4a9d007274bd98277623ca8c4667a`, where version 44 put field names right in a real run. The article works without it.
4. **Optional:** the repository's "About" line on GitHub still describes only the Jira app.
