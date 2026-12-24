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
