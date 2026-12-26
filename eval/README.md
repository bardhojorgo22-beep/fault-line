# Evaluating the handover agent

Runs the agent's own code (the same path as the website, `runFor` in `api/agent.js`) on public repositories, several
times each, and keeps every run as raw JSON. Then a grader that is frozen apart from the agent reads each finished
brief: does each claim's quoted evidence show the claim?

## Run it

From the repository root, in WSL or Linux with Node 22 or newer. It makes real model calls on the free tier.

```
set -a; . ~/.config/fault-line/agent.env; set +a    # GEMINI_API_KEY and SENTRY_DSN; never print them
npm --prefix api ci
node eval/run.mjs --max-writer 60                    # both sets, 3 runs each; skips runs already on disk
node eval/summary.mjs                                # writes results/<version>/summary.md and summary.json
node eval/summary.mjs v39                            # an earlier version (the default is the current one)
node eval/summary.mjs v39 v40                        # two versions side by side
node eval/privacy.mjs                                # before committing: no names or addresses in eval/
node eval/grade.mjs --version v39                    # grade runs whose grading failed
node eval/grade.mjs --independent --limit 10         # a second model reads the first run of 10 repositories
node eval/replay.mjs                                 # what today's checker would change in saved briefs (no model)
node eval/replay.mjs --grade 5 --out eval/results/replay/quotes.json    # and grade those claims, old and new
```

- `--max-writer N` is required: the most writer-model requests this invocation may send. A request counts if the
  writer sent it (on any model) or it went to the writer's usual model, `gemini-3.5-flash-lite`. Retries count.
- `--day-cap N` (default 250) holds all invocations of one quota day together. Quota days turn over at midnight Pacific
  time (09:00 in Tirana).
- All Gemini requests from the harness are held under 12 a minute.
- It stops at a cap or when the day's quota is used up. A run that was cut off is not counted, and
  `results/<version>/not-run.json` lists what is missing and why. Nothing is filled in. Run it again the next day.
- A run that fails for another reason (the model overloaded, a timeout) is a result: it is stored with its error and
  is not tried again.
- The version comes from `api/_lib/agent/version.js`. Change it when the agent changes, or old results are skipped as
  already done.
- Traces go to Sentry with environment `eval`. Each result file holds its trace id, and how many spans Sentry's ingest
  accepted.

## The first week

The page lists six files for the successor to read in the first week (`web/src/week.js`). `first-week.mjs` counts how
many of them a brief cites, with the page's own code.

```
node eval/first-week.mjs saved v39                  # no model
set -a; . ~/.config/fault-line/agent.env; set +a
bash eval/first-week.sh                             # agent v41 and this checkout, 4 development repositories, 2 runs each
```

Measured on 23 December 2026, before the agent was told the files (v42): the page's saved runs cited 9 of 30, the v39
development runs 51 of 144. `first-week.sh` costs about 130 Gemini requests, about 80 of them to the writer's model
(estimated from the v39 runs of the same four repositories: 6.8 requests a run, plus 1.1 for grading, 16 runs). If v41
has already been run, point `BEFORE` at the checkout that holds those runs and only the new ones are made.

## Replaying a change to the checker

`replay.mjs` measures a change to how the checker finishes a brief (which lines a quote takes in, which repeats it drops)
without running the agent again. It reads the **development** set only. For each saved run it scans the repository at its
commit, rebuilds from the steps what the agent had been shown, and applies today's rules to the saved citations. With
`--grade N` the frozen grader reads every claim that changed N times both ways, in the same batches, so old and new are
compared like with like: `2 × N × ceil(changed claims ÷ 10)` requests to the grader, paced at 6 a minute.
Limits: the code handed back to the agent after a refusal is not among the saved steps, so a replayed quote can be
shorter than a live one would be; and the grader's batches mix claims from several repositories.

## The sets

`sets.json` pins each repository to a commit and one departing contributor.

- **Development** (8 repositories): look at anything, change the agent because of it.
- **Held out** (`heldOut2`, 6 repositories): **nobody tunes on these.** Look at the totals for the set, not at its briefs. If
  one of them ever leads to a change in the agent, it stops being held out: choose a new one.
- **`heldOut`** (6 repositories) was the held-out set until 24 December. That day its saved runs were read in detail together
  with the others, by mistake, and examples from them led to a change in version 43. The results from before then (the
  version 39 baseline, the version 42 gate) were made while it was still held out.
- **`fresh`** and **`fresh2`** (5 each): new repositories for one comparison between two versions, its rule written down
  before the first run. After that comparison they may be looked at.

## Files

| Path | What it is |
|---|---|
| `results/<version>/<set>/<owner>__<repo>.<n>.json` | One run: the numbers (`metrics`), the whole finished run as the page gets it (`run`: brief, checks, steps, token counts), the grade (`grade`), and `independent` where a second model read it |
| `results/ledger.jsonl` | One line for every Gemini request the harness sent, and one for each that was refused |
| `results/<version>/summary.md`, `summary.json` | Written by `summary.mjs` from the raw files |
| `results/traces/` | Every filing of 54 runs as Sentry recorded it (`filings-24dec.jsonl`), what the checks of version 40 and version 44 say about each (`replay-*.json`), and the result of altering every accepted quote (`tamper-v44.txt`) |
| `replay-filings.mjs`, `causes.mjs`, `lost-sections.mjs`, `refilings.mjs`, `tamper.mjs` | The scripts behind those files. No model. They need version 44's check, on the branch `next/v44-warn` until it is live |
| `results/<version>/not-run.json` | Runs asked for that did not happen, and why |

## What each number means

| Number | Meaning |
|---|---|
| Claims in the final brief | Sentences in "at risk" and "how it works" that survived both of the agent's checks. Questions and the successor are not in it. |
| Fully shown, partly, not shown | The frozen grader's verdict on each of those claims, reading only the claim and its quotes. |
| Share fully shown | Fully shown ÷ claims graded. The total for a set pools all its claims; the mean per run averages the runs' shares. |
| Claims and questions filed | The agent's own count: kept plus left out. Unlike the rows above, it includes questions and the successor. |
| Kept, left out | Of those, what is in the brief and what was refused and never repaired. |
| Unsupported on the first filing | Claims refused the first time the agent filed: by the check against git, plus by its second reader. |
| Successor named | Whether the brief suggests a person. Nothing here says whether that is the right person. |
| Input, output tokens | All model calls of the run that answered, the second reader included; output includes reasoning. Requests that failed or were dropped for a faster twin report no tokens. |
| Model calls, tool calls | Model calls that answered; tools the run used, including the three run for the model before its first turn. |
| Agent time | From the start of the agent loop to the finished brief, waits included. The repository scan before it is not in it (`totalSeconds` in the file has both). |
| of which waiting | Time the agent spent sleeping on rate limits and retries. |

## Stated limits

- **The grader is not independent of the agent.** It is a copy of v39's own second reader: the same model
  (`gemini-3.1-flash-lite`) and the same prompt. v39 removes what that reader calls "not shown", so "fully shown" is
  judged by much the same eye that filtered. It is frozen so that later versions are all measured with one ruler, not
  because the ruler is neutral.
- **One reading is noisy.** The same model and prompt, reading the same claim a second time beside different
  neighbours, gives a different verdict often enough to matter: the summary states how often, set by set. That includes
  claims the agent kept which the grader then calls "not shown".
- The writer and both graders are Gemini models. A blind spot shared by the family is invisible here.
- No person has labelled a sample, so how often the grader is right is unknown. The independent check says only how
  far two Gemini models agree, on a small sample.
- "Shown by its quotes" is not "useful" or "what a successor needs". Claims that are true but trivial score well. Whether
  the questions are good ones and the successor is the right one is not measured.
- At most three runs per repository and one contributor each. The same version varies from run to run; treat small
  differences as noise and look at the range.
- The free tier refuses requests ("overloaded") often. Retries and the switch to a second writing model are part of the
  agent, so they are in the numbers: times depend on the hour, and some runs were written partly by
  `gemini-3.1-flash-lite` (counted in the summary).
- Runs are made from one laptop, not from the deployed server.
- The repositories were chosen by hand: public, well known, mostly libraries, with English history. Nothing here says how
  the agent does on company code.
- A run cut off by a cap is left out, not counted as a failure.
- Holding the second set out is a rule people follow, not something the code enforces: its raw files are in the repo.
