# Version 44 against the live version 40: a second look on ten more repositories

Written before any of these runs, 26 December, at 01:50 Tirana. **Version 44 failed the first comparison** (41 of 51 claims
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
  failures and claim counts were kept. Versions 40 and 44 never have. (Added at 01:52, while the first runs were going.)

## Result (26 December, 01:51 to 02:08 Tirana): version 44 meets the rule over the fifteen, narrowly

| | v40 (live) | v44 |
|---|---|---|
| First five, claims passed | 42/45 (93%) | 41/51 (80%) |
| These ten, claims passed | 94/106 (89%) | 99/103 (96%) |
| **All fifteen, claims passed** | **136/151 (90.1%)** | **140/154 (90.9%)** |
| Fully shown, of those graded (15) | 59/89 (66%) | 62/87 (71%) |
| Agent time, median / mean (15) | 11.4 / 11.1 s | 9.3 / 12.4 s |
| Input tokens, total (15) | 419,589 | 491,748 |
| Failed runs | 0 of 15 | 0 of 15 |

The two are about equal: a difference of one point on one run each proves nothing. Version 44 is not shown to be better at
writing, nor faster: its typical run is a little shorter, its average a little longer, and it read 17% more tokens.
