---
title: "The quote was real. It was just @property. Tracing a code-handover agent with Sentry"
published: false
tags: devchallenge, sentrychallenge
cover_image: https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/dev-cover.png
---

<!-- DRAFT for the author to rewrite and post. Claude posts nothing. Before posting:
1. Search for CONFIRM. Each one marks a first-person sentence about what you did or decided. Fix it or delete it.
2. The screenshots and the evaluation table are filled in. Look at every picture once before posting.
3. Image links point at the main branch.
4. If the saved runs are recorded again, redo the saved-run table and every "of 30" number.

Other titles:
- My handover agent's evidence check passed a claim proven by one line: @property
- "I don't really understand why": tracing an agent that writes code handovers
-->

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

My agent writes a handover: what you want from a maintainer before they leave. In one brief, for [pallets/flask](https://github.com/pallets/flask), it claimed:

> Request wrappers define configurable properties like max_content_length and max_form_memory_size falling back to application config.

The claim had one piece of evidence, one line from one file:

```python
@property
```

The check passed it. The check asked whether the quote was real: the file had been read, and the line was in it. It was. The trace said `claims_total 8`, `claims_unsupported 0`.

Then another model, Gemini 3.6 Flash, was asked to grade each claim beside its quotes. Of the five claims about the code in that brief, it found 2 fully shown, 1 partly and 2 not shown. Across all five briefs saved from that version, 10 of 24 claims were fully shown.

This post is about what the traces showed and what changed. It also covers the best thing the agent has found since: a code comment that says "I don't really understand why."

![The filing, with its one quote, and the check that passed it](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-1-property.jpg)

**Before:** the claim and all of its evidence, in the tool call's arguments, and below it the check's own numbers: 8 claims, 0 unsupported.

## What I Built

When a person leaves a project, the code stays and the reasons go. **Fault Line** reads a public repository's git history and works out which files each person is counted as the only author of. That is a heuristic (degree of authorship), not a measure of what anyone knows.

<!-- CONFIRM -->
For this challenge I added an agent that writes the handover. Pick a repository and one contributor. It reads the files only they are counted as author of, their history and who else has changed them, and files a brief:

- what is at risk, and what the code does
- what to ask them before they go
- who could take over, with a count of how much of that code this person has ever changed
- the files ranked by risk, a plan for the first week, and a download
- **doubts left in their files and commits**: comments and commit messages that admit something is not understood, is a workaround or is unfinished. A program finds these by pattern. No model is asked.

The rule it works under: **every claim cites a line of a file or a commit.** Then it is checked twice.

```text
git history -> agent: facts first, then outline / read / history -> files a brief
   check 1 (a program):      are the quote and the commit real, and were they read?
   check 2 (a second model): does the quote show the claim?
   what fails goes back once, then is left out
```

- **Who it is for:** whoever inherits code, and whoever is about to lose a maintainer.
- **Model:** Google Gemini, free tier. 3.5 Flash-Lite writes, 3.1 Flash-Lite reads it again, and each falls back to another model when one is out of quota or overloaded.
- **Harness:** no framework. A tool-calling loop over Gemini's Interactions API in plain Node, on Vercel.

## Demo

**https://fault-line-alpha.vercel.app/agent**, no sign-in.

Saved runs need no quota, and each shows the brief, the lines behind each claim, what was thrown out and the spans it sent to Sentry. You can also run it on a repository yourself, within a small shared quota (not from the EEA, UK or Switzerland, by Google's free-tier terms).

## Code

https://github.com/bardhojorgo22-beep/fault-line. The agent is in `api/_lib/agent/`. The build log, with trace IDs, is [`AGENT_LOG.md`](https://github.com/bardhojorgo22-beep/fault-line/blob/main/AGENT_LOG.md).

## How I Traced My Agent with Sentry

Manual instrumentation with `@sentry/node` and `@sentry/browser` 11.29.0. Automatic capture is off (`defaultIntegrations: false`), so Sentry gets only what the code writes.

```text
ui.action.click              the button                   (browser)
  http.server                POST /api/agent
    fault_line.scan          the repository scan, one child span per phase
    gen_ai.invoke_agent      handover-agent               run totals, claim counts
      gen_ai.execute_tool    read_file, file_history ...  arguments, result, error.type
      gen_ai.chat            one per model call           messages, tokens, latency, error.type
      fault_line.wait        one per wait or retry pause  the reason
      gen_ai.execute_tool    submit_brief
        fault_line.verify    check 1                      claims, backed, unsupported
        gen_ai.invoke_agent  support-judge                check 2, an agent of its own
          gen_ai.decide      one question per claim in, one verdict each out
```

**Model calls and token usage** are on the `gen_ai.chat` spans, and on `gen_ai.decide` for the second reader. Trimmed from `api/_lib/agent/run.js`:

```js
Sentry.startSpanManual({ op: 'gen_ai.chat', name: `chat ${name}`, attributes: {
  ...agentAttributes, 'gen_ai.operation.name': 'chat', 'gen_ai.request.model': name,
  'gen_ai.input.messages': fitMessages(messages(input, evidence.scrub, asked), 30000),
} }, async span => {
  const res = await interact({ model: name, input, tools: TOOLS /* ... */ });
  const u = usageOf(res);
  span.setAttributes({
    'gen_ai.response.model': res.model || name,
    ...usageAttributes(u), // gen_ai.usage.input_tokens, output_tokens, cache_read.input_tokens, total_tokens
  });
});
```

**Tool calls** are `gen_ai.execute_tool` spans with their arguments, result and errors. **Both checks** put claim counts on their spans, and the first writes one attribute per claim: what backs it, or why nothing does. A brief and its follow-up share one `gen_ai.conversation.id`. The agent's version is the **release**, so one query compares versions.

Since version 40, Sentry also gets a warning Issue when a claim is refused, grouped by the kind of refusal and capped at 4 a run and 20 an hour on one server instance, and counters for claims, refusals, runs and quota refusals.

Two details mattered. A serverless function has to flush before it ends the response. And the browser's span goes through a small tunnel on the same domain, so the page keeps `Content-Security-Policy: default-src 'self'`.

## What the Traces Showed

### How it performs: latency, tokens, cost

Ten live runs of version 39 on ten different repositories, from a laptop on 23 December:

- all ten finished
- agent time: median 24.1 s, from 11.3 to 34.5 s
- 102 of 109 claims and questions kept
- 14 of 57 requests to the writing model failed (11 overloaded, 3 network errors), and every run carried on

The five saved runs you can open on the site:

| Repository | Agent time | Model / tool calls | Input / output tokens | Claims fully shown by their quotes |
|---|---|---|---|---|
| pallets/click | 16.8 s | 3 / 7 | 13,899 / 1,467 | 5 of 8 |
| pallets/flask | 13.6 s | 5 / 7 | 23,891 / 1,917 | 0 of 5 |
| psf/requests | 19.4 s | 5 / 5 | 23,643 / 1,463 | 3 of 5 |
| tornadoweb/tornado | 41.4 s | 7 / 9 | 41,548 / 2,012 | 5 of 6 |
| fastify/fastify | 32.6 s | 6 / 7 | 30,454 / 1,466 | 4 of 6 |

Nearly all of an agent run is model calls: tools took under a second per run. In the saved tornado run one call took 29.6 of 45.8 seconds. The repository scan was one opaque bar until it got child spans: 78 to 86% of it is downloading history from GitHub (three runs).

**Cost: nothing was billed**, because the key is on the free tier. Sentry works out what list prices would have been: $2.17 for 24 hours that held 507 agent runs (test runs included), and about a cent a conversation ($0.0113, under $0.01 and $0.0127 for the three in the picture).

![Sentry's Agents view: estimated cost, agent runs, tool calls and a list of conversations](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/13-agents-view.jpg)

**Sentry's Agents view:** list-price cost, agent runs and tool calls, then one row per conversation.

### What went wrong, and how I fixed it

#### 1. The quote was real and showed nothing

**What the trace showed.** In version 1 the check refused 6 of 8 claims on the first try:

![The verify citations span of version 1](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/02-check-before.jpg)

**Before:** `claims_total 8`, `claims_unsupported 6`.

The next versions fixed the causes one by one, such as a successor named with no evidence and quotes copied with JSON escapes still in them. By version 9 every claim in the saved briefs passed. That is when `@property` got through. `claims_unsupported 0` meant "every quote exists". It did not mean "every claim is shown".

Telling the writing model to quote better did nothing measurable. On a fixed set of three repositories the grader still found only 6 of 17 claims fully shown.

**The change.** A second model now reads each claim beside its own quotes and answers `shown`, `partly` or `not_shown`. A claim that is not shown goes back once with the reason, and is then left out. The second reader can only take claims away. Partly shown claims stay, and the page says so.

**The trace after.**

![A gen_ai.decide span: the claim, its quote, and the verdict not_shown](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/08-second-reader.jpg)

**After:** a `gen_ai.decide` span. The claim, the line quoted for it, and the verdict: `not_shown`.

The saved fastify run has the same shape as `@property`. The second reader removed "A fallback error handler serializes errors using the appropriate schema serializer or a default serializer" and said why: "The line is only the function definition; it does not show the serialization logic."

On the three-repository set the grader then found 9 of 14 fully shown, 5 partly and none not shown. It cost something: fewer claims survived (click's brief was left with four), and input tokens went from 75,198 to 114,391.

#### 2. Sentry answered 200 and stored nothing

**What the trace showed.** A run from the website should start with the browser's click span. In Sentry the trace started at `POST /api/agent`. A search of the whole project for `span.op:ui.action.click` found 0 of 5.1K spans. Yet Sentry's ingest had answered 200 every time, and the server had logged `forwarded`.

![No click spans](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-2-no-click.jpg)

**Before:** no click span in 4.6K spans, over the hours before the fix.

**The cause.** The tunnel rebuilt the header of the envelope (the package the SDK sends) with only the time and the DSN. It dropped the trace context that the browser SDK puts there. Two test spans proved it: the one sent without the context got 200 and never appeared, the one sent with it arrived.

**The trace after.**

![One trace from ui.action.click through the server, the scan and the agent](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/10-click-to-brief.jpg)

**After:** one trace of 28 spans, from the button to the brief, across browser and server.

The lesson: an accepted envelope is not a stored span.

#### 3. A silent model was asked twice

**What the trace showed.** A live run failed after about 67 seconds. The first model was out of quota. The second said nothing for 30 seconds, was asked again, and said nothing for 30 more. The third was overloaded.

![A failed run: two chat spans of 30 seconds each](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/19-failed-run.jpg)

**Before:** two 30-second `chat` spans in a row, to the same model, with the wait between them named on its own span.

**The change.** A model that says nothing for a whole timeout is now left at once when there is another to ask. A quick refusal is still tried once more.

**The trace after.** The next live run met the same stall. It waited once, moved on to 3.6 Flash and finished, with 11 of 16 claims kept. It still took 93 seconds: the 30-second stall, then two requests to 3.6 Flash that took 30 and 24 seconds.

![One stall, then another model](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-3-after-stall.jpg)

**After:** one 30-second `timeout`, no second try, then 3.6 Flash.

Later versions go further. The traces showed the second reader answering in about a second as a rule, and taking 18.1 s and 16.7 s once each. So if the second reader has not answered after 6 seconds, or the writer after 12, the same request is sent again and the first answer wins. In the ten live runs this fired once.

One later run shows most of the machinery in a single waterfall (trace `eea4be37190149d1aba5416eb934af65`). The writing model was overloaded twice. The agent waited 1.5 seconds and moved to 3.1 Flash-Lite. The program's check refused 1 of 12 claims and questions, the second reader read the claims that were left, and a second filing of 2 passed. It took 43 seconds from the click.

![One run: overload, wait, another model, both checks and a second filing](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-9-overload-fallback.jpg)

**One click:** yellow spans are the two overloaded calls and the filing that had a claim refused.

## The handover itself: "I don't really understand why"

In [tornadoweb/tornado](https://github.com/tornadoweb/tornado/blob/e57c0f31284b28e6233850bf3a4618679888d8a9/tornado/platform/asyncio.py#L71), at `tornado/platform/asyncio.py` line 71, there is this comment:

> SelectorThread.close joins our (daemon) thread. If we don't join it here, we may get a deadlock during interpreter shutdown. **I don't really understand why.** This deadlock happens every time in CI (both travis and appveyor) but I've never been able to reproduce locally.

It is in a file that only Contributor 1 is counted as author of. (The product numbers people instead of naming them.) Git shows that Contributor 1 wrote that sentence, in 2020. Fifteen other people have changed the file, so this is not a claim that nobody else has seen it.

This is what leaves with a person. The code joins the thread. The comment says its author did not know why that is needed, and does not say what they tried or ruled out.

The agent turned the comment into a question to ask them:

> Why does SelectorThread.close cause a deadlock during interpreter shutdown in CI environments?

The program also lists it first under "Doubts left in their files and commits", with its own question: "what happens there, what have you ruled out, and what should nobody change until it is understood?"

The size of the handover, from the same run:

- Contributor 1 is counted as the only author of 271 of the 348 files analysed. Nobody else has ever changed 135 of them.
- The pattern search found 118 doubts: 24 things not understood, 35 workarounds, 13 unfinished and 46 TODOs. A pattern can take a plain description for a doubt, and it misses doubts put in other words.

![The question and the comment it rests on](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-4-tornado-question.jpg)

**The same comment in the trace:** the three lines the agent quoted and the question it filed from them.

## Evaluation

The numbers above are one run per repository: a direction, not a rate. The larger evaluation uses 14 public repositories pinned to a commit: 8 to develop on and 6 held out, which nobody tunes on, with 3 runs each. Every brief is graded by a frozen copy of version 39's second reader. A different model reads the first run of each repository as a second opinion.

| Version 39, the baseline | Development | Held out |
|---|---|---|
| Runs finished | 24 of 24 | 18 of 18 |
| Claims fully shown by their quotes | 83 of 141 (59%) | 61 of 96 (64%) |
| Partly shown / not shown | 55 / 3 | 23 / 12 |
| Claims and questions left out, per run | 0.8 | 1.8 |
| Unsupported on the first filing, per run | 2.0 | 1.9 |
| Successor named | 24 of 24 | 16 of 18 |
| Input tokens per run, mean | 31,702 | 38,594 |
| Agent time, median (range) | 15.5 s (7 to 48) | 15.8 s (5 to 41) |

Nothing has been tuned on either set yet: this is the line later versions have to beat. Single runs vary a lot (a repository's runs range from no claim fully shown to all of them), and guzzle was the hard case, with 5 claims and questions left out per run.

A second model, Gemini 3.6 Flash, graded 47 of the same claims and gave the same verdict on 37 (79%). The grader's own model changes about one verdict in four on a second reading, so a few points between versions would mean nothing. The harness and every raw run are in [`eval/`](https://github.com/bardhojorgo22-beep/fault-line/tree/main/eval).

One limit to state before reading any result: the frozen grader is the same model with the same prompt as the second reader in the agent, which already removes what it calls "not shown". So "not shown" is close to zero by construction, and this grader is not independent.

## Traces and Screenshots

![The evidence quality dashboard](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-5-dashboard.jpg)

**Dashboard:** what became of the claims, why they were refused, how the models behaved and what failed. Most of the traffic in it is testing, not visitors.

![The quota monitor's Issue](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-10-monitor-fired.jpg)

**Monitor:** fires when a model call fails because the day's free quota is gone. It first fired on the afternoon of 23 December, after my own testing had used up the writing model's requests for the day. In that run (trace `5dd09327573041a9aab0ef6904401987`) the call was refused in 86 ms, the second model took over and the brief was filed. The project's default alert for high-priority issues went off. The larger hump on the left is the night before, when there was no monitor yet.

<!-- CONFIRM: the alert is set to email; check that the message reached your inbox before saying it did. -->

![A refused claim as an Issue](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-7-refusal-issue.jpg)

**A refused claim as an Issue:** what was filed, why the check refused it and the trace it came from.

The traces behind this post (the free plan keeps them for 30 days, so the screenshots are the lasting record):

| What it shows | Trace ID |
|---|---|
| `@property` accepted | `a780867ee0f94089b37f1f6a2f2962f1` |
| Version 1, 6 of 8 refused | `630e95c66b554b7baac01252d51fb96d` |
| Second reader refusing a claim | `93d0e6108cb146febea8a05c4efc5c6f` |
| Click to brief | `bd9648e038f14c24835bedb01eb813d4` |
| Silent model, run failed | `a3bdb31151dc4208ace9203d4f11534d` |
| Same stall after the fix | `d5df3176de2041edb006ef1d774c3dea` |
| Second request fired | `535123d97e2f4d4eb6e61073bb882e61` |
| The tornado question | `ac5cfe629c844269a5d38c4bba107bfa` |

## Bonus

**Conversations.** A brief and its follow-up question are two turns in two traces under one conversation ID.

![A brief and a follow-up as a conversation](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-8-conversation.jpg)

**One conversation:** the end of the handover, then, under a second trace, the follow-up question and its answer.

**Sentry's scrubbing.** The evidence attribute arrived as `[Filtered]`. Sentry's default scrubbing blanks a value that mentions "auth" or a token, and the claims said "author". Each claim is now its own attribute, so a match hides one claim and not all of them.

## Limits

- The second reader is a model judging a model of the same family. It can be wrong. In the saved click run it still counts "format_eta calculates and formats remaining time" as fully shown on the bare line `def format_eta(self) -> str:`.
- In the five saved runs 17 of 30 claims are fully shown, and in flask's none of 5. The rest are marked "partly".
- The second reader judges claims only. Questions and the summary paragraph are not judged.
- "Only author" is a heuristic from commit history. It cannot see reviews or conversations, and a moved file looks new.
- A comment in such a file was not necessarily typed by that person, and the doubt search reads only the source files the scan had already opened, plus their commit messages.
- **Names.** Email addresses, and the names and handles found in the history, are removed before text goes to Gemini or Sentry. A contributor's first name or surname on its own, in a file or a commit message, is **not** removed. It reaches both.
- Gemini's free tier may use what it is sent to improve Google's products, and people may review it. The agent works on public repositories only.
- Most before-and-after numbers are one run per repository, and the free tier's speed changes by the hour.

## What existed before

The entry period opened on 9 December. The repository's first commit is 11 December.

| When (2026) | What |
|---|---|
| 11 to 13 December | A Jira app on Atlassian Forge: the same question for a team's work items |
| 22 to 23 December | A website: repository scanning, authorship and a handover plan |
| From 23 December | **The agent and its Sentry tracing**, which this entry is about |

The agent builds on the website's scanner.

<!-- CONFIRM -->
I did not bring in code from any older project.

## AI assistance and credit

<!-- CONFIRM -->
I built this with Claude Code, and it did most of the work you can see: it wrote the code and the tests, ran the experiments, read the traces in Sentry, took the screenshots and wrote the first draft of this post. Of the first 416 commits made on 22 and 23 December, 412 carry a Claude co-author line; the other four are merges. Other Claude agents reviewed the site as judges and found bugs.

<!-- CONFIRM -->
My part was to choose the project and the challenge, set the goals and the rules, and create the accounts and keys.

<!-- CONFIRM -->
I did not grade any claim by hand either: every "fully shown" here is a model's verdict.

<!-- CONFIRM -->
I checked this post against the live site and Sentry, and rewrote it in my own words.

Libraries: `@sentry/node` and `@sentry/browser` (MIT), Vite (MIT), fonts from Fontsource (SIL Open Font License). Gemini is called over plain HTTP. The authorship model is from Avelino, Passos, Hora and Valente. Saved runs quote short lines from pallets/click and pallets/flask (BSD-3-Clause), psf/requests and tornadoweb/tornado (Apache-2.0) and fastify/fastify (MIT).
