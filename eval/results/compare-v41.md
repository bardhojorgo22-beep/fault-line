# Version 41 alone against the live version 40, on five repositories new to both

Written before any of these runs, 24 December at 11:56 Tirana.

- **Why:** version 42 failed the deploy gate (`compare-24dec.md`). Version 41 is the part of it that only quotes more of the
  code under a claim; it was never compared with 40 on unseen repositories.
- **Repositories** (set `fresh` in `eval/sets.json`): pallets/jinja, chalk/chalk, gin-gonic/gin, BurntSushi/ripgrep, jqlang/jq. One run each per version, contributor c1,
  pinned commits. Same harness and frozen grader. The order alternates.
- **Rule:** version 41 is worth proposing if it passes at least as large a share of claims as version 40, has a larger share
  fully shown, and shows no new kind of error. A failed run counts as an error. No run is repeated.
- Putting it on the live site needs a yes from the person who owns the project.
