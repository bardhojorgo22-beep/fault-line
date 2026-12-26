# Before you post the article

The article is `docs/DEV-POST.md`. It has no hidden comments, so it can be pasted into DEV as it is, after this list.

## Change these if they are no longer true
1. **Which version is live.** Finding 1 ends with "This is version 44. The live site still runs version 40". After the
   comparison on 26 December, put its result there, and say which version is live.
   The limits say that in version 40 a handle inside a profile link gets through: delete that once version 43 or later is live.
2. **The picture of the page** (`docs/evidence/agent-page.jpg`): take it again when the new page is live.
3. **An "after" picture for finding 1:** a version 44 trace with `fields_put_right` on the `verify citations` span, if one
   of the real runs has it. Do not stage one.
4. Image links point at the `main` branch: the new pictures must be merged there first.

## Only you can confirm these
Each is written as if you said it. Correct it or delete it.
- "My part was to choose the project and the challenge, set the goals and the rules, and create the accounts and keys."
- "I did not grade any claim by hand."
- "I built this with Claude Code. It did most of the work you can see."
- The project's first commit is from 11 December and no code came from an older project. The article only says the first half.
- Rewrite the article in your own words. That is the part only you can do.

## Good to know if a judge asks
- All 94 filings were put through the check again. 55 of them had a refusal or an unknown field name; the other 39 had
  neither, and neither version refuses anything in them.
- Sentry recorded 80 refusals; putting the same filings through version 40 again gives 82. The two extra are in one filing
  (`ec838542`). The table uses the 82, so that before and after are counted the same way.
- Still refused adds up to 39 in the table, plus the 3 refused among items never seen before: 42.
- "Something else" is 2 odd ones and 1 quote longer than the 12 lines the old check could compare (gin's `reset()`).
- Of the 15 quotes that are "not in the lines the agent had read", one is real code it had never been shown (fastify); the
  others differ from the file.
- The green mark beside each span in Sentry is the Node.js icon, not a status. Do not write that spans were "green".
- For 9 of the 11 successor refusals the person is still named, with what git shows instead of the model's sentence.
- 8 of the 15 refusals for comments come from one run (`385258ba`, google/gson).
- After version 4, unsupported claims on the first try fell from 8 of 32 to 0 of 30 once JSON escape characters were taken
  out of quotes; but version 6 had 5 of 29 and version 38 had 5 of 26, so the article does not use it.
- 6 of 17 against 9 of 14 is too small to prove anything (Fisher's exact test: p = 0.16).

## Other titles
- The quote was real. It was just @property.
- "I don't really understand why": tracing an agent that writes code handovers

## Details that were cut from the article
The five saved runs one by one, versions 41 and 42 in full, the slow second reader, the quota monitor and the mislabelled
citation are in `AGENT_LOG.md`. The older, longer article is in the git history of `docs/DEV-POST.md` (commit `a195fbf`).
