# Version 43 (`next/v43`) against the live version 40, on five repositories new to both

Written before any of these runs, 24 December at 12:38 Tirana. The runs are made after the quota resets on 25 December.

- **Repositories** (set `fresh2`): encode/starlette, sindresorhus/got, labstack/echo, tokio-rs/bytes, redis/hiredis. One run each per version, contributor c1, commits
  pinned today. Same harness and frozen grader as `compare-v41.md`; the order alternates.
- **Rule, the one Joani set for version 42:** version 43 is worth proposing if it passes at least as large a share of claims
  as version 40 and shows no new kind of error. A failed run counts as an error. No run is repeated.
- **Also reported:** share fully shown, agent time, input tokens. Version 41's results are not pooled with these.
- Putting it on the live site needs Joani's yes.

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
