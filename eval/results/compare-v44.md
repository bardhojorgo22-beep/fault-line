# Version 44 (`next/v44`) against the live version 40

Written before any run of version 44, 24 December at 13:18 Tirana. It does not change the rule for version 43 in
`compare-v43.md`, which stays as committed.

- **Repositories**: the same five as for version 43 (set `fresh2`), one run each, made on the same day after the runs of
  versions 40 and 43. Nobody has looked at them while changing version 44. Same harness, contributor and frozen grader.
- **Rule:** version 44 is worth proposing if it passes at least as large a share of claims as version 40 and shows no new kind
  of error. A failed run counts as an error. No run is repeated.
- **One thing that makes it harder for version 44:** it reads claims that version 40 loses without counting them (a list
  filed as `"how_it_works` with a stray mark, `AGENT_LOG.md` §48), so claims that would have vanished can now be refused. The
  number of such claims in version 40's and 43's filings is read from their traces and reported beside the shares.
- **A correction, added before any run:** `sindresorhus/got` is not quite new. Version 39 ran on it once on 23 December, in a
  batch of ten (`docs/agent-evals/live-10-v39.txt`) of which only times, failures and claim counts were kept. Nothing in the agent
  was changed because of it, and versions 40, 43 and 44 have never run on it. It stays in the set, since the set was fixed first.
- **Also reported:** share fully shown, how many runs filed a second time, agent time, input tokens.
- Putting it on the live site needs Joani's yes.
- **A second correction, before any run of version 44 (26 December, 01:33 Tirana):** the code changed after this file was
  written: what three reviewers found (`AGENT_LOG.md` §51) and better removal of names. The rule above has not changed. The
  runs are made on 26 December, not the 25th: the session stood still from 24 December 14:20 to 26 December 01:30.

## Result (26 December, 01:32 to 01:48 Tirana): neither version 43 nor version 44 meets the rule

| Repository | v40 (live) | v43 | v44 |
|---|---|---|---|
| encode/starlette | 3/5, 6.7 s | 10/11, 17.1 s | 7/7, 7.8 s |
| sindresorhus/got | 9/9, 15.8 s | 7/8, 12.6 s | 10/10, 7.7 s |
| labstack/echo | 12/12, 12.0 s | 10/13, 12.0 s | 8/11, 11.3 s |
| tokio-rs/bytes | 10/10, 11.9 s | 7/7, 9.2 s | 8/12, 12.4 s |
| redis/hiredis | 8/9, 19.9 s | 10/11, 18.9 s | 8/11, 9.1 s |
| **Claims passed** | **42/45 (93%)** | **44/50 (88%)** | **41/51 (80%)** |
| Fully shown, of those graded | 17/28 | 21/29 | 16/25 |
| Agent time, median | 12.0 s | 12.6 s | 9.1 s |
| Input tokens, total | 125,126 | 120,499 | 118,636 |

All 15 runs finished. One run each, so a small sample; the rule was fixed first and it stands.
