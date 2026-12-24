# Version 41 alone against the live version 40, on five repositories new to both

Written before any of these runs, 24 December at 11:56 Tirana.

- **Why:** version 42 failed the deploy gate (`compare-24dec.md`). Version 41 is the part of it that only quotes more of the
  code under a claim; it was never compared with 40 on unseen repositories.
- **Repositories** (set `fresh` in `eval/sets.json`): pallets/jinja, chalk/chalk, gin-gonic/gin, BurntSushi/ripgrep, jqlang/jq. One run each per version, contributor c1,
  pinned commits. Same harness and frozen grader. The order alternates.
- **Rule:** version 41 is worth proposing if it passes at least as large a share of claims as version 40, has a larger share
  fully shown, and shows no new kind of error. A failed run counts as an error. No run is repeated.
- Putting it on the live site needs a yes from the person who owns the project.

## Result

| Five runs each | v40 (live) | v41 |
|---|---|---|
| Claims passed | 42 of 53 (79%) | 50 of 54 (93%) |
| Claims fully shown, frozen grader | 16 of 28 (57%) | 26 of 35 (74%) |
| Agent time, mean | 17.1 s | 17.4 s |
| Input tokens per run, mean | 31,187 | 28,441 |
| Failed runs | 0 | 0 |
| Model calls refused as overloaded | 5 | 4 |

By the letter of the rule it is **not** met: one v41 run shows an error v40 did not (`There is no tool called
default_submit_brief`: the model misnamed a tool, then carried on). v41 changes only the checker, not the tool names, and
no earlier run of any version shows it. The other two conditions are met.
