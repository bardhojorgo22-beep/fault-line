# Deploy gate, 24 December: agent v42 against the live agent v40

Written before any of these runs (at 11:29 Tirana).

- **Repositories:** the first five of the held-out set in `eval/sets.json`: encode/httpx, axios/axios, urfave/cli,
  serde-rs/json, square/retrofit. Neither version was tuned on them. One run each per version, at the pinned commit.
- **Same harness and grader:** `eval/run.mjs` from each checkout (identical files). Old: `main` (v40, the live code).
  New: `cloud/polish` (v42). The order alternates by repository.
- **Rule (set by the person who owns the project):** if v42's share of claims passed (kept / filed, summed over the five
  runs) is at least v40's and v42 shows no kind of error that v40 does not, deploy it. Otherwise deploy everything except
  the new agent version.
- A run that fails counts as an error for its version. No run is repeated to get a better number.

## Result

| Five runs each | v40 (live) | v42 |
|---|---|---|
| Claims passed | 54 of 55 (98.2%) | 56 of 61 (91.8%) |
| Claims fully shown, frozen grader | 27 of 35 (77.1%) | 20 of 36 (55.6%) |
| Agent time, mean | 18.2 s | 30.2 s |
| Input tokens per run, mean | 21,273 | 46,512 |
| Failed runs | 0 | 0 |
| Model calls refused as overloaded | 1 | 9 |

v42 passed the smaller share of claims, so by the rule it is **not** deployed. Both showed the same kinds of error
(a model overloaded or unreachable, claims refused by a check). Five runs a side is a small sample, and how busy the
model service was may explain part of the time and overload difference.
