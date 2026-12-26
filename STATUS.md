# STATUS (updated 2026-12-26, 12:39 Tirana)

**The article is posted (Joani):** <https://dev.to/bardhojorgo22beep/my-agent-filed-11-items-the-check-saw-4-sentry-showed-no-error-2gfg>
**Work has stopped.** The site and the repository are not changed after this. Until 7 January the main page and `/agent` are checked
once a day; if something breaks, Joani is told first.

**Live:** <https://fault-line-alpha.vercel.app> and <https://fault-line-alpha.vercel.app/agent>, **agent version 46** (version 44 plus the
Click fix), deployed 26 Dec with Joani's yes. Checked live in Chromium, Firefox and WebKit at desktop and phone size, all five
examples, and one real run (8 of 8 claims). **No other changes** (Joani): only broken things are fixed, after asking.
Only the Sentry entry is worked on: Checkpoint is submitted, and no Lineage report is uploaded.

## Roll back the live site
From `C:\Users\HP\fault-line-deploy`: `vercel rollback https://fault-line-d266i5onj-bardhojorgo22-beeps-projects.vercel.app` (version
44, before the Click fix)

## Done on 26 December
- Version 44 against 40 on 15 repositories: 140/154 against 136/151 claims, about the same (`eval/results/compare-v44b.md`).
- Five examples recorded again. None of the suggested successors is a bot or AI account.
- `docs/DEV-POST.md`: numbers and pictures final. `docs/DEV-POST-NOTES.md` lists what only Joani can confirm.

## Known and left as it is
- On 24 Dec 14:20 the usage limit stopped the work until 26 Dec 01:30.

## Put the laptop back when you are home
- **`monitor-timeout-ac` must go back to 10.** It was set to 0 (screen never off on mains) on 24 Dec so the laptop stays
  reachable. Undo: `powercfg /change monitor-timeout-ac 10`.
- **The locked-screen timeout on mains was 30 seconds** and was set to 0 (never) on 24 Dec. Undo:
  `powercfg /setacvalueindex SCHEME_CURRENT SUB_VIDEO VIDEOCONLOCK 30` then `powercfg /setactive SCHEME_CURRENT`.
- Screen brightness was set from 100% to 0%. Turn it back up.
- Remote Control now starts with every session (`remoteControlAtStartup: true` in `.claude\settings.json`). Keep it or
  remove it, as you like.

## Weak
- Safari itself and a real phone are untested (WebKit and phone sizes are).
- A first name or surname on its own is not removed before text goes to Gemini and Sentry.

## Needed from Joani
1. DONE: the DEV post is up (26 December).
2. **Optional:** sign in to Sentry in Chrome on the laptop, for one more picture.
3. **Optional:** the repository's "About" line on GitHub still describes only the Jira app.
