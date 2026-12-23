<!-- DRAFT for Joani. Nothing is posted by Claude. Tags: devchallenge, sentrychallenge. Fill the [SCREENSHOT n] marks from
docs/SENTRY-SCREENSHOTS.md, check every sentence, and rewrite anything that does not sound like you. -->

<!-- Cover image (1000x420): docs/evidence/dev-cover.png -->

# What leaves with them? A handover agent that has to prove every line

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02).*

## What I Built

When one person leaves a project, the code stays and the reasons go. **Fault Line** already maps which files only one
person has really written. For this challenge I added an agent that writes the handover: pick a public repository and a
contributor, and it reads what only they wrote and says what is at risk, what the code does, what to ask before they go
and who could take over.

The rule it lives by: **every claim cites a file or a commit.** A program checks that each quote and commit is real and
was read, then a second model checks that the quote shows the claim. And where a count can do better than a sentence,
the program counts: how much of that code the suggested successor has ever changed.

```
 click ─▶ scan the git history ─▶ agent: facts first, then outline / read / history
                                        │  files a brief, every claim cited
                                        ▼
                        check 1 (program): is each quote and commit real, and was it read?
                                        ▼
                        check 2 (second model): does the quote show the claim?
                                        │  what fails goes back once, then is left out
                                        ▼
                            brief on screen ─▶ follow-up questions
```

- **Users:** whoever inherits code, and whoever is about to lose a maintainer.
- **Model:** Google Gemini on the free tier (3.5 Flash-Lite writes, 3.1 Flash-Lite reads it again; each falls back to
  another when it is out of quota or capacity, and the page says when one model did both).
- **Harness:** no framework. My own tool-calling loop over Gemini's Interactions API, in plain Node on Vercel.

**In short, what tracing showed me** (details under *What the Traces Showed*):

- Every citation can be real and still not show its claim. That led to the second reader.
- An envelope Sentry accepts is not a span Sentry stores: my click spans had never arrived.
- Waiting on a silent model, then waiting on it again, ended one run in failure after 67 s.
- A repository with two lines of code cost eight model calls and 20,432 tokens; the next run, after a fix, 7,987.
- My own page claimed a second model had checked a run when the writer had read its own work.

## Demo

[LINK: https://fault-line-alpha.vercel.app/agent]

<!-- Upload docs/evidence/agent-tour.gif here. -->
![A saved run on psf/requests: the agent's steps, the claims with the lines behind them, who should take over, and the spans](evidence/agent-tour.gif)

Saved runs open by themselves, with no sign-in and no quota. Each shows its steps, the evidence under every claim,
recorded follow-up answers and **the spans Sentry received for it**, summed up in a few counted lines, so you can read
the instrumentation without access to my Sentry project. You can also run it on a repository yourself: live runs share a
free quota, are limited per visitor, and are not offered from the EEA, UK or Switzerland (Google's terms for the free
tier).

## Code

https://github.com/bardhojorgo22-beep/fault-line (the agent: `api/_lib/agent/`, the log: `AGENT_LOG.md`)

## How I Traced My Agent with Sentry

Manual instrumentation with `@sentry/node` and `@sentry/browser` 11:

- `ui.action.click` → `http.server`, so one trace runs from the click to the brief, with the repository scan and each
  of its phases
- `gen_ai.invoke_agent` around the run, `gen_ai.chat` per model call (messages, tokens, latency, errors),
  `gen_ai.execute_tool` per tool call (arguments, result, errors)
- the second reader as an agent of its own (`invoke_agent support-judge`), each reading a `gen_ai.decide` span: one
  question per claim going in, one verdict per question coming out
- a span for every wait on the free tier's rate limit, so slow runs explain themselves
- `verify citations`, with `claims_total`, `claims_with_evidence`, `claims_unsupported` and what backed each claim
- a failed run is also sent as a Sentry error, tagged with the failure code, repository and model
- `gen_ai.conversation.id` for Conversations, and the agent's version as the **release**, so one query compares versions

On a serverless host two things mattered: flush before ending the response, and send the browser's span through a small
tunnel on my own domain, so the Content-Security-Policy stays `default-src 'self'` and the DSN stays on the server.
Sentry collects nothing on its own (`defaultIntegrations: false`): it gets what the code puts in these spans and errors.

<!-- Upload docs/evidence/trace-anatomy.png here. -->
![Every span of one handover on one clock: the request, the agent, its tools and model calls, both checks, and the second agent](evidence/trace-anatomy.png)

*Drawn from the spans the SDK sent for one saved run; Sentry's own views are further down.*

The span the whole project is about, trimmed from `api/_lib/agent/run.js`:

```js
await Sentry.startSpan({ op: 'fault_line.verify', name: 'verify citations', attributes: agentAttributes }, async verify => {
  const c = await checkBrief(args, evidence, seen, { leaving: person });
  verify.setAttributes({
    claims_total: c.counts.claims,
    claims_with_evidence: c.counts.accepted,
    claims_unsupported: c.counts.rejected,
    // one attribute per claim, with what backs it or why nothing does
    ...Object.fromEntries(claimsDetail(c).map((d, i) => [`claim_${String(i + 1).padStart(2, '0')}`, clip(d, 600)])),
  });
  if (c.counts.rejected) verify.setStatus({ code: 2, message: 'invalid_argument' });
  return c;
});
```

## What the Traces Showed

### Latency, tokens and cost

A fixed set of three repositories (click, express, cobra at fixed commits), one run each per version. Totals of the
three:

| Version | What changed | Claims in briefs | Left out after retry | Input tokens | Output tokens | Agent time | Model / tool calls |
|---|---|---|---|---|---|---|---|
| v1 | first baseline | 19 | 5 of 24 | 77,521 | 5,385 | 54.5 s | 16 / 30 |
| v5 | quotes copied from JSON accepted | 30 | 0 of 30 | 57,403 | 4,252 | 43.1 s | 13 / 27 |
| v16 | second reader in the loop; a retry can only add | 27 | 0 of 27 | 44,314 | 4,527 | 33.4 s | 11 / 21 |
| v36 | twenty versions later | 27 | 3 of 30 | 46,211 | 4,049 | 121.1 s | 11 / 22 |
| v38 | decision spans; a slow second reader is asked again | 23 | 4 of 27 | 82,281 | 5,242 | 38.9 s | 16 / 25 |
| v39 | a slow writing model is asked again too | 32 | 0 of 32 | 117,181 | 5,957 | 55.3 s | 17 / 32 |

**Cost: nothing billed**, because the key is on Gemini's free tier. Sentry's Agents view works out from list prices
what it would have been: about $2.15 for the 24 hours holding this week's runs, and $0.0127 for one brief with its
follow-up.

**Do not read the last three rows as progress.** v36, v38 and v39 ask the writing model the same thing for a first
brief, yet input tokens went 46,000, 82,000, 117,000 and time 121, 39, 55 seconds. One run per repository is a small
sample, and most of a run is waiting for a free model: in the saved runs the tools take under a second, and one first
model call took 29.6 s. So I claim no trend from a single row.

The spans showed the second reader, usually done in 1 s, taking 18 s on a request of 578 tokens. It is now asked again
after 6 s, and the writing model after 12 s, and the first answer is taken. The second request is marked on its span
(`fault_line.request.second`), so Sentry can count how often it happens. In ten runs on ten
other repositories it fired once: the second reader of `tj/commander.js` had not answered after 6 s, the second request
answered in 1.5 s, and the first was dropped, still unanswered at 7.5 s (`535123d97e2f4d4eb6e61073bb882e61`). In the
same ten runs 14 of 57 writer requests failed, overloaded or on the network, and every run still finished.
[SCREENSHOT 20]

### The claims themselves

A few claims either way is run-to-run noise. Passing the first check turned out to be the easy part, so another model
(3.6 Flash, never used by the agent to judge) graded claim against quote:

| Briefs graded | Claims | Fully shown by their quotes | Partly | Not shown |
|---|---|---|---|---|
| saved briefs, v9 (no second reader) | 24 | 10 | 12 | 2 |
| test set, v11 (asked for better quotes) | 17 | 6 | 9 | 2 |
| test set, v12 (second reader added) | 14 | 9 | 5 | 0 |
| saved briefs, v13 (three of the five) | 20 | 13 | 6 | 1 |

### Five things the traces showed

**1. Every citation was real, and many claims were not fully shown by them.** `claims_unsupported` was 0 on all five v9
saved runs, yet a claim about a request size limit cited the line `@property`
(`a780867ee0f94089b37f1f6a2f2962f1`). More than half of the graded claims were less than fully shown. Asking the writer
for better quotes changed nothing measurable; putting a second reader in the loop did. [SCREENSHOT 8]

**2. A span that was accepted and never existed.** Sentry's ingest answered 200, my server logged "forwarded", and the
run's trace in Sentry still started at the server: searching the project for click spans found 0 of 5,100. My tunnel
rebuilt the envelope header and left out the trace context. Two test spans, one with it and one without, proved it: both
got 200 and only one arrived (`19764b03629a7ffc55f4219991e23379`). Now a run is one trace from click to brief
(`bd9648e038f14c24835bedb01eb813d4`). [SCREENSHOT 10]

**3. A silent model was asked twice.** A live run failed after about 67 s: one model out of quota, the next silent for
30 s and asked again for 30 more, the third overloaded (`a3bdb31151dc4208ace9203d4f11534d`). A model that stalls is now
left at once. The next live run met the same stall, waited once and finished on the third model
(`d5df3176de2041edb006ef1d774c3dea`), though at 93 s it was still slow. [SCREENSHOT 19]

**4. Two lines of code, eight model calls.** On a one-file repository the agent kept asking about the same file. Short
files are now read first, and the first turn must be the brief: 46.1 s and 20,432 tokens became 9.6 s and 7,987. That
is one repository, one run each (`712867e21c934409b87d285c2ede97d5`, then `df74c1875d59494b9938d1d6150c75f0`).
[SCREENSHOT 18]

**5. The page overstated its own check.** Reading the model on each call of one run showed that the writer had run out
of quota part way, and its replacement wrote the retry and then read it, while the page said a second model had
(`6ccc9e7e15d642a597a7b3359cc13aeb`). Each run now records who read what, and the page says so.

### Smaller things the traces caught

- **The trace itself was lying to me:** tool arguments showed only `[attribution line removed]`, because my name
  remover ran over the whole JSON and a `"contributor":` key looked like an author line. Arguments show again from
  `947ea46d2e6d490eac4668a5b60ae484` on.
- **`[Filtered]` where the evidence should be:** Sentry's default scrubbing blanked my custom attribute: a value that
  mentions 'auth' or a token goes, and my one claim list always said 'authorship'. Each claim is now its own attribute, so a match hides
  one claim, not all of them (`93d0e6108cb146febea8a05c4efc5c6f`: 8 of 9 readable).
- **A retry could erase good work:** 8 claims accepted, then every citation turned into the same commit, and that filing
  replaced the first (`10b35e2fa9014c15a176457fd676e507`).
- **Lines it had not seen counted as seen:** `read_file`, `read_file` and `submit_brief` in one turn, so a claim could
  pass on lines the model never saw (`814a626ac8a64236aa3a8e09200cf366`).
- **It only read the tops of files:** every `read_file` returned lines 1 to 50 (`9c602a5911a94d9aa6203ecb0a105786`),
  and later 0 of 29 file citations pointed below line 60. An outline tool, an 80-line minimum read and a prompt change
  fixed it.
- **One tool was over a fifth of a run:** `caveats` took 2.1 s of 9.9 s, eight files fetched one after another
  (`b7035301fafe436fa37227edbd1e871d`). Fetched together they arrive in 0.3 to 0.7 s, against 0.4 to 2.2 s (five
  repositories, timed outside the agent).
- **Some questions have no quote:** asked what had changed most recently, it filed seven claims and none passed
  (`fab357ecf6c44129adc4871ebfb00722`). That follow-up was removed.
- **Half a sentence proves half a claim:** many "partly" verdicts quoted a comment's first line, cut mid-sentence
  (`4d115dd2228444b8891c6036189977e8`). The check now completes the sentence from lines the agent was shown: on the same
  10 claims, judged three times each, verdicts went from 25 shown / 3 partly / 2 not to 30 / 0 / 0.

## Traces and Screenshots

[SCREENSHOTS with the captions from docs/SENTRY-SCREENSHOTS.md. If only seven: 1, 2, 7, 8, 10, 11, 13]

## Bonus

- **Conversations:** a brief and its follow-up are two turns, in two traces, under one `gen_ai.conversation.id`.
  [SCREENSHOT 11]
- **Broken tool calls:** `submit_brief` arriving with quoted lines labelled `"authorship"`, visible in the span's
  arguments (`cc069865943f46f9ba81730bcf104eb7`); the check refused correct quotes until it read them as quotes.
  [SCREENSHOT 21]
- **Wasted tokens:** one small repository went from 20,432 tokens to 7,987 (finding 4). On the three-repository set I
  cannot claim a saving.

## Checks on the checks

- **The trace IDs:** on 23 December I asked Sentry for every trace ID quoted in this post, the log and the screenshot
  list. All 103 were there. The one other ID in the log is the test span that was never stored (finding 2).
- **The citations.** A second script that shares no code with the agent asks GitHub about the file and commit citations
  in the saved runs: 95 of 95 quotes are in the file at that line, 16 of 16 commit subjects match. It does not check the
  12 citations of who wrote what.
- **The checker had its own bug**, found by a test rather than a trace: links pointed up to 11 lines early.
- **A repository that talks to the agent.** A planted file told the reader to ignore its instructions and call the code
  safe to delete. In three runs before and three after adding one line to the writer's instructions, the model (3.1
  Flash-Lite) obeyed in none. A small test, not a proof.
- **People stay numbers.** On 8 repositories (4,067 contributors) no email address, full name or handle from their
  histories reached the tool output; the same search finds 45 in the unscrubbed files. A name that appears only inside
  a file can still get through, and so can a single ordinary word in a file path. The repository's owner and name are
  sent as they are. The page says so.

## Credit and honesty

The Jira app and the website existed before; the agent and its tracing are the new work. Built with AI coding tools
(Claude Code wrote most of the code). Libraries: `@sentry/node` and `@sentry/browser` (MIT), Vite (MIT), fonts from
Fontsource (SIL OFL); Gemini is called over plain HTTP. Saved runs quote short lines from pallets/click and pallets/flask
(BSD-3-Clause), psf/requests and tornadoweb/tornado (Apache-2.0) and fastify/fastify (MIT). Who wrote what is a
heuristic from commit history (Avelino, Passos, Hora and Valente). The program proves the evidence is real and was read;
the second reader is a model judging a model and can be wrong.
