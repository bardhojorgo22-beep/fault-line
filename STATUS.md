# STATUS (updated 2026-12-24 13:48 Tirana)

**Live:** <https://fault-line-alpha.vercel.app> and <https://fault-line-alpha.vercel.app/agent> (agent version 40, deployed
24 Dec 11:51). Nothing on the live site has changed since. Joani is told before any further change to it.
Run continues until 28 Dec 08:00. Ranked work list: `BACKLOG.md`. Older entries: `docs/STATUS-HISTORY.md`.

## Ready, not live: version 44 (branch `next/v44`, 278 scanner and page tests pass)
- **The check reads what the agent files.** Sentry's traces showed that about half of the refused claims were our own
  program's fault: misspelt field names, comments quoted without their marks, short lines, quotes over 12 lines. On the same
  55 filings, without the model: 82 refusals became 42, and 33 items it had never seen are now checked. 2,319 altered quotes
  tried, none accepted. (`AGENT_LOG.md` §48, `eval/results/traces/`)
- **`/agent` rebuilt** so a visitor who knows no code sees what it is, what to press and why. 14.8 phone screens became 7.
- **Names:** usernames in profile links are removed. On the live site a `github.com/<username>` link inside a file can still
  reach the model.
- One-commit contributors no longer rank first to take over; the plan on the main page links to the agent.

**Not measured with the model yet.** 25 Dec after 09:00: version 43 against the live one (rule fixed in
`eval/results/compare-v43.md`), then version 44 on the same repositories (`compare-v44.md`), then the five saved runs again.
Then Joani is asked once about the whole change.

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

## Needed from Joani (nothing waits on it)
1. **One eligibility question about the Sentry entry**, asked in chat. Answer it before posting.
2. **Demo video for Checkpoint** (due Sunday 27 Dec 13:00): `docs/SUBMISSION.md` still lists it as to record.
3. **The DEV post, by 28 Dec 08:59:** rewrite `docs/DEV-POST.md` in your own words. `docs/DEV-POST-NOTES.md` lists what to
   confirm first.
4. **26 or 27 Dec:** read the Lineage terms and privacy pages before I upload the report.
5. **Before the Lineage upload:** the account step described in chat.
6. **Optional:** the repository's "About" line on GitHub still describes only the Jira app.
