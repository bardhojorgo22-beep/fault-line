# Evaluation of agent v39

**The code these runs ran on:** commit `7e65be1` of branch `feat/eval`: agent v39 as on main at 5adc3db, plus one line in api/_lib/agent/sentry.js that lets SENTRY_ENVIRONMENT name the Sentry environment. The later commits these runs were made from change only eval/.
- Run on 23 December 2026 in two sittings, about 11:10 to 12:00 and 17:10 to 17:30 Tirana, from one laptop.
- One run of square/retrofit had finished but was not yet written to disk when the session was stopped at about 12:00. Nobody read its result. It was run again; the harness now saves a run before grading it.
- origin/main (v40: accessibility, security, Sentry signals, doubts) was merged into this branch after the last run. Its system prompt, tools and second-reader rules are the same as v39; how a path that contains a name is shown to the model did change. v40 itself has not been evaluated. With the merge, the harness names its Sentry environment with main's FAULT_LINE_ENVIRONMENT.

Written by `node eval/summary.mjs` from the raw files beside it. Runs started on quota day(s) 2026-12-23. Gemini requests the evaluation sent on those days: 364, of which 236 counted as writer requests (all versions together).

## Development set

8 repositories, 24 runs finished with a brief, 0 failed, 24 graded. Successor named in 24 of 24. The writing model was switched in 4 of 24 runs.
**Claims fully shown by their quotes: 83 of 141 (58.9%)**, by the frozen grader.
The agent's own second reader (the grader's model and prompt) had given the same verdict on 108 of 141 of these claims (77%): one reading differs from the next by about that much.

| Per run | Mean | Median | Range | Runs |
|---|---|---|---|---|
| Claims in the final brief | 5.9 | 6 | 3 to 10 | 24 |
| Fully shown by their quotes | 3.5 | 3 | 1 to 8 | 24 |
| Partly shown | 2.3 | 2 | 0 to 4 | 24 |
| Not shown | 0.1 | 0 | 0 to 1 | 24 |
| Share fully shown, % | 58 | 59 | 20 to 100 | 24 |
| Claims and questions filed | 9.8 | 10 | 6 to 15 | 24 |
| Kept | 9 | 9 | 5 to 14 | 24 |
| Left out | 0.8 | 0.5 | 0 to 4 | 24 |
| Unsupported on the first filing | 2 | 2 | 0 to 6 | 24 |
| Input tokens | 31,702 | 26,569 | 11,516 to 74,769 | 24 |
| Output tokens | 2,101 | 1,939 | 794 to 4,677 | 24 |
| Model calls | 5.3 | 5 | 3 to 8 | 24 |
| Tool calls | 8 | 7 | 5 to 13 | 24 |
| Agent time, s | 17.7 | 15.5 | 7.1 to 48.4 | 24 |
| of which waiting, s | 1.2 | 1.5 | 0 to 3 | 24 |

Per repository, each cell mean / median / range over its finished runs:

| Repository | Runs (failed) | Successor | Share fully shown, % | Claims | Left out | Unsupported first | Input tokens | Agent time, s |
|---|---|---|---|---|---|---|---|---|
| DaveGamble/cJSON | 3 (0) | 3 of 3 | 24 / 20 / 20 to 33 | 5.3 / 5 / 5 to 6 | 0 / 0 / 0 to 0 | 0.3 / 0 / 0 to 1 | 18,552 / 19,708 / 11,516 to 24,432 | 20 / 20 / 8 to 31 |
| expressjs/express | 3 (0) | 3 of 3 | 50 / 50 / 40 to 60 | 5.3 / 5 / 5 to 6 | 0.7 / 1 / 0 to 1 | 2.3 / 3 / 0 to 4 | 39,543 / 42,689 / 32,623 to 43,316 | 16 / 14 / 12 to 22 |
| google/gson | 3 (0) | 3 of 3 | 54 / 50 / 33 to 80 | 4.7 / 5 / 3 to 6 | 0.7 / 1 / 0 to 1 | 0.7 / 0 / 0 to 2 | 25,375 / 25,214 / 14,913 to 35,999 | 14 / 17 / 7 to 17 |
| pallets/click | 3 (0) | 3 of 3 | 87 / 86 / 75 to 100 | 5.3 / 5 / 4 to 7 | 1.3 / 1 / 0 to 3 | 1.7 / 2 / 0 to 3 | 45,160 / 37,752 / 34,829 to 62,899 | 22 / 20 / 16 to 28 |
| sharkdp/fd | 3 (0) | 3 of 3 | 72 / 71 / 60 to 83 | 7.7 / 7 / 6 to 10 | 1 / 1 / 1 to 1 | 4.7 / 5 / 3 to 6 | 21,833 / 21,993 / 21,418 to 22,088 | 15 / 13 / 10 to 23 |
| sinatra/sinatra | 3 (0) | 3 of 3 | 44 / 33 / 33 to 67 | 6 / 6 / 6 to 6 | 0.3 / 0 / 0 to 1 | 1 / 1 / 0 to 2 | 46,951 / 38,887 / 27,198 to 74,769 | 17 / 15 / 10 to 26 |
| sindresorhus/ky | 3 (0) | 3 of 3 | 72 / 71 / 57 to 89 | 7.7 / 7 / 7 to 9 | 1 / 0 / 0 to 3 | 4.3 / 5 / 3 to 5 | 30,840 / 25,940 / 21,998 to 44,581 | 27 / 25 / 9 to 48 |
| spf13/cobra | 3 (0) | 3 of 3 | 56 / 50 / 43 to 75 | 5 / 4 / 4 to 7 | 1.3 / 0 / 0 to 4 | 1 / 1 / 0 to 2 | 25,358 / 19,805 / 19,288 to 36,982 | 11 / 11 / 10 to 13 |

## Held-out set (nobody tunes on these)

6 repositories, 18 runs finished with a brief, 0 failed, 18 graded. Successor named in 16 of 18. The writing model was switched in 4 of 18 runs.
**Claims fully shown by their quotes: 61 of 96 (63.5%)**, by the frozen grader.
The agent's own second reader (the grader's model and prompt) had given the same verdict on 71 of 96 of these claims (74%): one reading differs from the next by about that much.

| Per run | Mean | Median | Range | Runs |
|---|---|---|---|---|
| Claims in the final brief | 5.3 | 5 | 2 to 7 | 18 |
| Fully shown by their quotes | 3.4 | 4 | 0 to 5 | 18 |
| Partly shown | 1.3 | 1 | 0 to 4 | 18 |
| Not shown | 0.7 | 0 | 0 to 4 | 18 |
| Share fully shown, % | 62 | 69 | 0 to 100 | 18 |
| Claims and questions filed | 10.4 | 10 | 6 to 16 | 18 |
| Kept | 8.6 | 8.5 | 4 to 11 | 18 |
| Left out | 1.8 | 1 | 0 to 9 | 18 |
| Unsupported on the first filing | 1.9 | 2 | 0 to 8 | 18 |
| Input tokens | 38,594 | 32,746 | 11,910 to 77,283 | 18 |
| Output tokens | 2,298 | 1,998 | 1,141 to 4,049 | 18 |
| Model calls | 5.8 | 5 | 3 to 9 | 18 |
| Tool calls | 8.7 | 9 | 5 to 13 | 18 |
| Agent time, s | 18.7 | 15.8 | 5.3 to 40.9 | 18 |
| of which waiting, s | 1.3 | 1.5 | 0 to 4.5 | 18 |

Per repository, each cell mean / median / range over its finished runs:

| Repository | Runs (failed) | Successor | Share fully shown, % | Claims | Left out | Unsupported first | Input tokens | Agent time, s |
|---|---|---|---|---|---|---|---|---|
| axios/axios | 3 (0) | 3 of 3 | 61 / 60 / 40 to 83 | 5.3 / 5 / 5 to 6 | 1.7 / 1 / 0 to 4 | 1.7 / 2 / 1 to 2 | 37,116 / 38,722 / 26,770 to 45,856 | 25 / 27 / 19 to 29 |
| encode/httpx | 3 (0) | 2 of 3 | 53 / 80 / 0 to 80 | 4.7 / 5 / 4 to 5 | 1 / 1 / 0 to 2 | 0.7 / 0 / 0 to 2 | 37,473 / 23,431 / 11,910 to 77,078 | 14 / 12 / 5 to 25 |
| guzzle/guzzle | 3 (0) | 2 of 3 | 52 / 50 / 33 to 71 | 5 / 6 / 2 to 7 | 5.3 / 5 / 2 to 9 | 5 / 5 / 2 to 8 | 43,065 / 40,377 / 26,129 to 62,688 | 30 / 37 / 13 to 41 |
| serde-rs/json | 3 (0) | 3 of 3 | 57 / 50 / 40 to 80 | 5.3 / 5 / 5 to 6 | 1.3 / 1 / 0 to 3 | 3.3 / 4 / 2 to 4 | 24,545 / 24,742 / 23,893 to 24,999 | 16 / 15 / 12 to 20 |
| square/retrofit | 3 (0) | 3 of 3 | 85 / 83 / 71 to 100 | 6 / 6 / 5 to 7 | 0 / 0 / 0 to 0 | 0 / 0 / 0 to 0 | 43,388 / 56,120 / 12,203 to 61,842 | 14 / 14 / 9 to 20 |
| urfave/cli | 3 (0) | 3 of 3 | 66 / 67 / 50 to 80 | 5.7 / 6 / 5 to 6 | 1.7 / 2 / 0 to 3 | 0.7 / 0 / 0 to 2 | 45,975 / 47,340 / 13,302 to 77,283 | 13 / 13 / 8 to 16 |

## Independent check of the grader

`gemini-3.6-flash` read 9 of the same briefs with the same prompt. Over 47 claims: the same verdict on 37 (79%), the same answer to "fully shown or not" on 40 (85%). Fully shown: 33 by the frozen grader, 32 by the other.

