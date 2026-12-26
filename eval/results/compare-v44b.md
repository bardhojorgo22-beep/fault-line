# Version 44 against the live version 40: a second look on ten more repositories

Written before any of these runs, 26 December, about 01:55 Tirana. **Version 44 failed the first comparison** (41 of 51 claims
against 42 of 45, `compare-v44.md`), and that result stays. This second look is made because five runs each is small, and
because the instructions to the writing model are the same in both versions, so the difference may be chance.

- **Repositories** (set `fresh3`): ten that neither version has run on, one run each, contributor c1, commits pinned today. Same
  harness and frozen grader; the order alternates.
- **Rule:** all 15 repositories count, the first five included. Version 44 is worth proposing if it passes at least as large a
  share of claims as version 40 over the 15 and shows no new kind of error. A failed run counts as an error. No run is
  repeated, and there is no third look at this version.
- **Also reported:** the ten alone, share fully shown, agent time, input tokens.
- Putting it on the live site needs Joani's yes.
- **Not quite new:** version 39 ran once on `pallets/itsdangerous` on 23 December, in the batch of ten of which only times,
  failures and claim counts were kept. Versions 40 and 44 never have. (Added at 01:58, while the first runs were going.)
