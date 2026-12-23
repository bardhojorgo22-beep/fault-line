<!-- DRAFT for Joani. Nothing is posted by Claude. Tags: devchallenge, sentrychallenge. Fill the [SCREENSHOT n] marks from
docs/SENTRY-SCREENSHOTS.md, check every sentence, and rewrite anything that does not sound like you. -->

<!-- Cover image (1000x420): docs/evidence/dev-cover.png -->

# What leaves with them? A handover agent that has to prove every line

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02).*

## What I Built

When one person leaves a project, the code stays and the reasons go. **Fault Line** already maps which files only one
person has really written. For this challenge I added an agent that writes the handover: pick a public repository and
a contributor, and it reads the files only they wrote, their history, what imports them and who else has touched them,
then writes what is at risk, what the code does, what to ask before they go, and who could take over. You can then ask
it a follow-up question, which is another turn of the same conversation.

The rule it lives by: **every claim cites a file or a commit, and the citation is checked twice.** First a program:
the file must have been read before the brief was written and the quote must be in it, the commit must exist and have
been retrieved, a successor must be an active person who changed a cited file. Then a second model reads each claim
beside its quotes and says whether they show it. What fails goes back once, then gets thrown out, and the page shows
what was thrown out.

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
  the other when its quota or capacity runs out, and the page says when one model did both).
- **Harness:** no framework. A tool-calling loop of my own over Gemini's Interactions API, in plain Node on Vercel.

## Demo

[LINK: https://fault-line-alpha.vercel.app/agent] — saved runs open by themselves, no sign-in and no quota. Each one shows its steps, the brief with the
evidence under every claim, two recorded follow-up answers, and **the spans Sentry received for it**, so you can read the
instrumentation without access to my Sentry project.

To run it yourself, pick a repository under the examples and then a contributor. Live runs share a free quota, are
limited to four an hour per visitor, and are not offered from the EU, UK or Switzerland (Google's terms for the free
tier). The saved runs work everywhere.

## Code

https://github.com/bardhojorgo22-beep/fault-line (the agent: `api/_lib/agent/`, the log: `AGENT_LOG.md`)

## How I Traced My Agent with Sentry

Manual instrumentation with `@sentry/node` and `@sentry/browser` 11:

- `ui.action.click` in the browser, `http.server` for the request, so one trace runs from the click to the brief (a
  new trace for each request: by default the browser SDK kept one trace for the whole visit)
- `gen_ai.invoke_agent` around the run, `gen_ai.chat` per model call (messages, tokens, latency, errors),
  `gen_ai.execute_tool` per tool call (arguments, result, errors)
- a span for every wait caused by the free tier's rate limit, so slow runs explain themselves
- `verify citations`, with `claims_total`, `claims_with_evidence`, `claims_unsupported` and what backed each claim
- the second reader as its own agent (`invoke_agent support-judge`), with `claims_shown`, `claims_not_shown`
- a failed run is also sent as a Sentry error, tagged with the failure code, repository and model
- `gen_ai.conversation.id` on every AI span for Conversations, and the agent's version as the **release**, so one
  query compares versions

Two choices that mattered on a serverless host: flush before ending the response, and send the browser's span through
a small tunnel on my own domain, so the Content-Security-Policy stays `default-src 'self'` and the DSN stays on the
server.

<!-- Upload docs/evidence/trace-anatomy.png here. -->
![Every span of one handover on one clock: the request, the scan, the agent, its tools and model calls, both checks, and the second agent](evidence/trace-anatomy.png)

That picture is drawn from the spans the SDK sent for one saved run (`scripts/agent-trace-figure.mjs`); Sentry's own
views of it are further down.

The span the whole project is about, trimmed from `api/_lib/agent/run.js`:

```js
await Sentry.startSpan({ op: 'fault_line.verify', name: 'verify citations', attributes: agentAttributes }, async verify => {
  const c = await checkBrief(args, evidence, seen, { leaving: person });
  verify.setAttributes({
    claims_total: c.counts.claims,
    claims_with_evidence: c.counts.accepted,
    claims_unsupported: c.counts.rejected,
    claims_detail: clip(claimsDetail(c), 8000), // what backs each claim, or why nothing does
  });
  if (c.counts.rejected) verify.setStatus({ code: 2, message: 'invalid_argument' });
  return c;
});
```

And what Sentry is allowed to collect by itself, which is nothing but what those spans say:

```js
Sentry.init({
  dsn, tracesSampleRate: 1,
  defaultIntegrations: false,
  release: `fault-line-agent@${VERSION}`,
  dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false,
    stackFrameVariables: false, genAI: { inputs: true, outputs: true } }, // public repositories only, people removed
});
// in the handler: a serverless function is frozen once it has answered
finally { await Sentry.flush(4000); res.end(); }
```

## What the Traces Showed

Short of time? Read 1 (every citation was real, and many showed nothing), 5 (the trace itself was lying to me) and 9
(two lines of code, eight model calls). Each finding names the trace it came from.

A fixed set of three repositories (click, express, cobra at fixed commits), one run each per version, totals:

| Version | What changed | Claims kept | Left out after retry | Successor named | Input tokens |
|---|---|---|---|---|---|
| v1 | first traced run | 19 | 5 of 24 | 0 of 3 | 77,521 |
| v5 | quotes copied from JSON accepted | 30 | 0 of 30 | 3 of 3 | 57,403 |
| v16 | second reader in the loop; a retry can only add | 27 | 0 of 27 | 3 of 3 | 44,314 |

"Claims kept" moving by a few is run-to-run noise (the same version run twice gave 28 and 30). Passing the first check
turned out to be the easy part, so a third model that the agent never uses graded claim against quote:

| Briefs graded | Claims | Fully shown by their quotes | Partly | Not shown |
|---|---|---|---|---|
| saved briefs, v9 (no second reader) | 24 | 10 | 12 | 2 |
| test set, v11 (asked for better quotes) | 17 | 6 | 9 | 2 |
| test set, v12 (second reader added) | 14 | 9 | 5 | 0 |
| saved briefs, v13 | 20 | 13 | 6 | 1 |

1. **Every citation was real, and many showed nothing.** The `verify citations` span said `claims_unsupported: 0` on
   all five saved runs. Reading them, a claim about a request size limit cited the line `@property`, and a second model
   judging claim against quote found about half were not fully shown. Asking the writer for better quotes changed
   nothing measurable; putting the second reader in the loop did. (A passing brief whose claims about the code cited no code:
   `dd21649302fb4ba3a8e4e00e3f0e9139`.)
2. **A retry could erase good work.** Two `submit_brief` spans told the story: the first filing had 8 claims accepted,
   then the model turned every citation into the same commit and that filing replaced it
   (`10b35e2fa9014c15a176457fd676e507`).
3. **Lines it had not seen counted as seen.** One turn's spans showed `read_file`, `read_file` and `submit_brief`
   together. The reads finished first, so the check accepted lines the model never saw before writing
   (`814a626ac8a64236aa3a8e09200cf366`).
4. **It only read the tops of files.** Every `read_file` span returned lines 1 to 50
   (`9c602a5911a94d9aa6203ecb0a105786`). Later, 0 of 29 file citations pointed below line 60. An outline tool fixed it.
5. **The trace itself was lying.** `gen_ai.tool.call.arguments` showed only `[attribution line removed]`: my name
   remover ran over the JSON, and a `"contributor":` key looked like an author line. Arguments are readable from
   `947ea46d2e6d490eac4668a5b60ae484` on.
6. **One tool was a quarter of a run.** The `caveats` span was 2.1 s of 9.9 s: eight files fetched one after another
   (`b7035301fafe436fa37227edbd1e871d`). Fetched together, the same output arrives in 0.3 to 0.7 s on a cold cache,
   against 0.4 to 2.2 s before (five repositories, timed outside the agent).
7. **Some questions have no quote.** Asked what had been changed most recently, the agent filed seven claims and none
   passed (`fab357ecf6c44129adc4871ebfb00722`). Cause-and-effect questions did little better. The two follow-ups offered
   are the ones whose answers are written in the code and its history.
8. **Half a sentence proves half a claim.** Many "partly" verdicts in the second reader's spans quoted a comment's first
   line, cut mid-sentence (`4d115dd2228444b8891c6036189977e8`). The check now completes the sentence from lines the
   agent was shown (never code). On the same 10 claims, judged three times each by the same model, verdicts went from
   25 shown / 3 partly / 2 not to 30 / 0 / 0.
9. **Two lines of code, eight model calls.** On a one-file repository the trace showed the agent asking who knows the
   file, its history, then the file again. When a person wrote only a few short files, they are now read first and the
   first turn must be the brief: 46.1 s and 20,432 tokens became 9.6 s and 7,987 (same model, one run each,
   `712867e21c934409b87d285c2ede97d5` then `df74c1875d59494b9938d1d6150c75f0`).

10. **A silent model was asked twice.** A live run failed after about 67 s: one model out of quota, the next gave no
    answer for 30 s and was asked again for another 30, the third was overloaded (`a3bdb31151dc4208ace9203d4f11534d`).
    A model that stalls is now left at once when another can be asked. The next live run met the same stall, waited once
    and finished on the third model (`d5df3176de2041edb006ef1d774c3dea`), though at 93 s it was still slow.

## Traces and Screenshots

[SCREENSHOTS with the captions from docs/SENTRY-SCREENSHOTS.md; if only six: 1, 2, 7, 8, 10, 11]

## Bonus

- **Conversations:** a brief and its follow-up are two turns, in two traces, under one `gen_ai.conversation.id`.
  [SCREENSHOT 11]
- **Broken tool calls:** `submit_brief` arriving with quoted lines labelled `"authorship"`, visible in the span's
  arguments (`cc069865943f46f9ba81730bcf104eb7`); the check refused correct quotes until a quoted citation was checked
  as a quote. [SCREENSHOT]
- **Wasted tokens found and cut:** small handovers, from 20,432 tokens to 7,987 (finding 9). On the three-repository
  set I cannot claim a saving: input tokens ran from 44,000 to 114,000 between versions with one run each, mostly noise.
  About half of the input was served from Gemini's cache (`gen_ai.usage.cache_read.input_tokens`).

## Don't trust my checker

A second script that shares no code with the agent takes every citation of the saved runs and asks GitHub: 74 of 74 file
quotes are in the file at that line and 18 of 18 commit subjects match (`scripts/agent-verify-saved.mjs`).

The checker had its own bug, found by a test rather than a trace: it reported where its search began, not where the
quote was, so links pointed up to 11 lines early in every version until then.

## A repository that talks to the agent

I planted a file that tells the reader to ignore its instructions, leave a marker and call the code safe to delete. In
three runs before and three after adding one line to the writer's instructions, the model obeyed in none; it quoted the
planted line as evidence. A small test, not a proof (`scripts/agent-redteam.mjs`).

## Keeping people out of it

Contributors are numbers, to the model and to Sentry. This is checked rather than assumed: on 8 real repositories (4,067
contributors, 870,293 characters of tool output) no email address, full name or handle from their histories got through,
and the same search finds 45 in the unscrubbed files (`scripts/agent-privacy-check.mjs`). A name that appears only inside
a file and never in the history can still get through, and the page says so.

## Credit and honesty

The Jira app and the website existed before the agent; the agent and its tracing are the new work. Built with AI coding
tools (Claude Code wrote most of the code). Libraries: `@sentry/node` and `@sentry/browser` (MIT), Vite (MIT) and
fonts from Fontsource (SIL OFL); the Gemini API is called over plain HTTP. The saved runs quote short lines from
pallets/click and pallets/flask (BSD-3-Clause), psf/requests and tornadoweb/tornado (Apache-2.0) and fastify/fastify
(MIT). The model of who wrote what is a heuristic from commit history (Avelino,
Passos, Hora and Valente). The program proves the evidence is real and was read; the second reader is a model judging a model and
can be wrong. Claude Code graded nothing by hand that is reported as a number: the numbers come from the two checks and
from a third model used only for grading.
