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

The check passed it. It asked only whether the quote was real: the file had been read, and the line was in it. The trace said `claims_total 8`, `claims_unsupported 0`. (The 8 are five claims about the code, two questions and a successor.)

Then another model, Gemini 3.6 Flash, graded the five claims beside their quotes. It found 2 fully shown, 1 partly and 2 not shown. Across all five briefs saved from that version, 10 of 24 claims were fully shown.

The fix was a second model that reads each claim beside its own quotes. On three test repositories (one run each), claims fully shown went from 6 of 17 to 9 of 14, and the grader marked none not shown.

Here is what the traces showed and what changed, and the best thing found since: a code comment that says "I don't really understand why."

![The filing, with its one quote, and the check that passed it](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-1-property.jpg)

**Before:** the claim and its one quote in the `submit_brief` arguments, then the numbers on the `verify citations` span. (The `[Filtered]` value is Sentry's scrubbing: see Bonus.)

## What I Built

When a person leaves a project, the code stays and the reasons go. **Fault Line** reads a public repository's git history and works out which files each person is counted as the only author of (a heuristic, not a measure of what anyone knows). The agent is for whoever takes the code over, or the maintainer planning that.

<!-- CONFIRM -->
This entry adds an agent that writes the handover. You pick a repository and one contributor. It reads the files only they are counted as author of, and files a brief: what is at risk, what the code does, what to ask them, and who could take over (with how much of that code the successor has ever changed). A program adds **doubts left in their files and commits**, such as comments that admit something is not understood. It finds them by pattern, with no model.

**Every claim and question must cite a line of a file or a commit** (a successor cites who changed what; the summary is not checked). A program checks each citation, and a second model then reads each claim.

```text
git history -> agent: facts first, then outline / read / history -> brief
   check 1 (a program):    are the quote and commit real, were they read?
   check 2 (second model): does the quote show the claim?
   what fails goes back once, then is left out
```

The models are Google Gemini's free tier: 3.5 Flash-Lite writes, 3.1 Flash-Lite reads it again, and each falls back to another. No framework: a tool-calling loop in plain Node, on Vercel.

## Demo

**https://fault-line-alpha.vercel.app/agent**, no sign-in.

Saved runs need no quota, and show the brief, the lines behind each claim, what was thrown out and the spans sent to Sentry. Live runs share a small quota and are closed to the EEA, UK and Switzerland (Google's free-tier terms).

## Code

https://github.com/bardhojorgo22-beep/fault-line. The agent is in `api/_lib/agent/`. The build log, with trace IDs, is [`AGENT_LOG.md`](https://github.com/bardhojorgo22-beep/fault-line/blob/main/AGENT_LOG.md).

## How I Traced My Agent with Sentry

Manual instrumentation with `@sentry/node` and `@sentry/browser` 11.29.0, with automatic capture off, so Sentry gets only what the code writes.

```text
ui.action.click             the button (browser)
  http.server               POST /api/agent
    fault_line.scan         the repository scan, one child span per phase
    gen_ai.invoke_agent     handover-agent: run totals, claim counts
      gen_ai.execute_tool   read_file and others: arguments, result, error
      gen_ai.chat           each model call: messages, tokens, latency
      fault_line.wait       each wait or retry pause, with the reason
      gen_ai.execute_tool   submit_brief
        fault_line.verify   check 1: claims, backed, unsupported
        gen_ai.invoke_agent support-judge: check 2, an agent of its own
          gen_ai.decide     each claim in, one verdict each out
```

**Model calls and token usage** are on the `gen_ai.chat` spans, and on `gen_ai.decide` for the second reader. Trimmed from `api/_lib/agent/run.js`:

```js
Sentry.startSpanManual({ op: 'gen_ai.chat', name: `chat ${name}`,
  attributes: {
    ...agentAttributes, 'gen_ai.operation.name': 'chat',
    'gen_ai.request.model': name,
    'gen_ai.input.messages':
      fitMessages(messages(input, evidence.scrub, asked), 30000),
  } }, async span => {
  const res = await interact({ model: name, input, tools: TOOLS /* ... */ });
  const u = usageOf(res);
  span.setAttributes({
    'gen_ai.response.model': res.model || name,
    ...usageAttributes(u), // gen_ai.usage.input_tokens and the rest
  });
  span.end();
});
```

**Tool calls** carry arguments, result and errors. **Both checks** put claim counts on their spans. A brief and its follow-up share one conversation ID. The version is the **release**, so the dashboard lists claims by version. Since version 40, a refused claim or question also raises a capped warning Issue, with counters for claims, refusals, runs and quota refusals. A serverless function also has to flush before it ends the response.

## What the Traces Showed

### What went wrong, and how I fixed it

#### 1. The quote was real and showed nothing

**What the trace showed.** In version 1, on pallets/click, the check refused 6 of 8 claims on the first try:

![The verify citations span of version 1](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/02-check-before.jpg)

**Before:** `claims_total 8`, `claims_unsupported 6`.

Later versions fixed the causes one by one, and two show in the numbers. The model was quoting JSON escapes, so true quotes were refused: unsupported on the first try went from 8 of 32 to 0 of 30. And it read only the tops of files: file citations below line 60 went from 0 of 29 to 17 of 21. By version 9 nothing was being left out of the saved briefs. Then `@property` got through: `claims_unsupported 0` meant "every quote exists", not "every claim is shown". Telling the writer to quote better was not enough: on three test repositories the grader then found 6 of 17 claims fully shown.

**The change.** A second model reads each claim beside its own quotes and answers `shown`, `partly` or `not_shown`. A claim not shown goes back once with the reason, then is left out. This reader can only take claims away. Partly shown claims stay, and the page says so.

**The trace after.**

![The same claim twice: not_shown with a signature line, partly with line 80](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-13-flask-before-after.jpg)

**After** (flask's saved run, version 38): the same claim in other words. With a signature line and a commit as evidence it gets `not_shown`. Filed again quoting line 80, it gets `partly`.

On the three repositories the grader then found 9 of 14 fully shown, 5 partly and none not shown. The price: fewer claims (click was left with four), and input tokens up from 75,198 to 114,391.

#### 2. Sentry answered 200, and the click span never appeared

**What the trace showed.** A run from the website should start with the browser's click span. It started at `POST /api/agent` instead. Yet Sentry's ingest had answered 200 every time.

![A search for click spans that matches none](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-2-no-click-crop.jpg)

**Before:** no click span among 4.6K spans, over the hours before the fix.

**The cause.** The browser's span goes through a small tunnel on the same domain. The tunnel rebuilt the envelope header with only the time and the DSN, and dropped the trace context. Of two test spans, the one sent without it got 200 and never appeared; the one sent with it arrived.

**The trace after.**

![One trace from ui.action.click through the server, the scan and the agent](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/10-click-to-brief.jpg)

**After:** one trace of 28 spans, from the button to the brief.

The lesson: an accepted envelope is not a stored span.

#### 3. A silent model was asked twice

**What the trace showed.** A live run failed after about 70 seconds. One model was out of quota. The next was silent for 30 seconds, was asked again, and was silent for 30 more. The third was overloaded.

![A failed run: two chat spans of 30 seconds each](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/19-failed-run.jpg)

**Before:** two 30-second `chat` spans to the same model.

**The change.** A model silent for a whole timeout is now left at once if there is another. A quick refusal is still tried once more.

**The trace after.** The next live run met the same stall, moved straight to 3.6 Flash and finished, with 11 of 16 claims kept. It still took 93 seconds: the stall, then two 3.6 Flash requests of 30 and 24 seconds.

![One stall of 30 seconds, then another model](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-3-after-stall-crop.jpg)

**After:** one 30-second call to 3.1 Flash-Lite, and no second try.

The traces also showed the second reader, which usually took about a second, once taking 18.1 s and once 16.7 s. So after 6 seconds without its answer, or 12 without the writer's, the same request is sent again alongside the first, and the first answer wins. In ten live runs this fired once.

A later run shows it (overlapping bars). The writer was overloaded twice, the agent moved to 3.1 Flash-Lite and sent slow requests again. The first filing was sent back, the second held only questions, and the run took 43 seconds from the click.

![One run: overload, wait, another model, second requests and a second filing](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-9-overload-fallback.jpg)

**One click:** yellow marks the two overloaded calls and the filing that was sent back.

### How it performs: latency, tokens, cost

Ten live runs of version 39, on ten repositories, from a laptop on 23 December:

- all ten finished; agent time 11.3 to 34.5 s, median 24.1 s
- 102 of 109 claims and questions kept
- 14 of 57 requests to the writing model failed (11 overloaded, 3 network), and every run carried on

The five saved runs:

| Repository | Agent time | Model / tool calls | Input / output tokens | Fully shown, by the agent's own second reader |
|---|---|---|---|---|
| pallets/click | 16.8 s | 3 / 7 | 13,899 / 1,467 | 5 of 8 |
| pallets/flask | 13.6 s | 5 / 7 | 23,891 / 1,917 | 0 of 5 |
| psf/requests | 19.4 s | 5 / 5 | 23,643 / 1,463 | 3 of 5 |
| tornadoweb/tornado | 41.4 s | 7 / 9 | 41,548 / 2,012 | 5 of 6 |
| fastify/fastify | 32.6 s | 6 / 7 | 30,454 / 1,466 | 4 of 6 |

In flask's saved run no claim is fully shown. The second reader takes away what is not shown; it does not make the rest fully shown. These verdicts do not compare with the 10 of 24 above, which another model gave.

Nearly all of a run is model calls: reading files and history took under a second per run (`submit_brief` takes longer, because both checks run inside it). In the saved tornado run one model call took 29.6 of 41.4 seconds. Child spans on the repository scan showed that most of it is downloading history (78 to 86% in three runs).

**Cost: nothing was billed** (free tier). At list prices Sentry estimates about a cent a conversation, and $2.17 for the 24 hours below. Its 507 "agent runs" (tests included) are not 507 handovers: the second reader's `invoke_agent` span counts as a run too.

![Sentry's Agents view: estimated cost, agent runs, tool calls and a list of conversations](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/13-agents-view.jpg)

**Sentry's Agents view:** list-price cost, agent runs and tool calls, then one row per conversation.

![Tokens, cost and duration on one model call](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-11-tokens-on-a-span.jpg)

**One model call:** tokens in and out, cost, duration and model, on a `gen_ai.chat` span.

![Dashboard tables: model latency, and tokens with cache reads](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-12-dashboard.jpg)

**From the dashboard** (24 hours, mostly testing): the Flash-Lite models have a median of 1.23 and 1.39 s. 3.6 Flash, the last fallback, has 24.26 s, from only 3 calls. 3.5 Flash-Lite read 181K of its 643K input tokens from cache.

## The handover itself: "I don't really understand why"

In [tornadoweb/tornado](https://github.com/tornadoweb/tornado/blob/e57c0f31284b28e6233850bf3a4618679888d8a9/tornado/platform/asyncio.py#L71), `tornado/platform/asyncio.py` line 71:

> SelectorThread.close joins our (daemon) thread. If we don't join it here, we may get a deadlock during interpreter shutdown. **I don't really understand why.** This deadlock happens every time in CI (both travis and appveyor) but I've never been able to reproduce locally.

Only Contributor 1 is counted as author of that file (the product numbers people instead of naming them). The words "I don't really understand why" first appeared on 11 October 2020, in commit `15832bc4`, written by the file's most frequent author. On 14 September 2026 an AI coding tool's commit (`95be3bd3`) replaced the code under the comment with a call to `close()` and rewrote its opening, so `git blame` on line 71 names the tool today. Fourteen other people have changed the file, so others have had the chance to see it.

This is what would leave with that person: the comment says they never reproduced it locally, not what they ruled out.

The program lists it first under "Doubts left in their files and commits", and asks: "what happens there, what have you ruled out, and what should nobody change until it is understood?"

The demo opens on that comment.

The model also wrote a question, and got it backwards:

> Why does SelectorThread.close cause a deadlock during interpreter shutdown in CI environments?

The comment says that *not* joining the thread may cause the deadlock. The three quotes are real, so the program passed it, and the second reader does not judge questions. That is the price of not judging questions.

A pattern search found 118 doubts in this contributor's files and commit messages. It can take a plain description for a doubt, and misses doubts put in other words.

![The model's question and the comment lines it quoted](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-4-tornado-question.jpg)

**The backwards question in the trace:** the `submit_brief` arguments, with the three quoted lines.

## Evaluation

The numbers above are one run per repository: a direction, not a rate. The baseline is 14 public repositories pinned to a commit (8 to develop on, 6 held out), 3 runs each, graded by a frozen copy of version 39's second reader.

| Version 39, the baseline | Development | Held out |
|---|---|---|
| Runs finished | 24 of 24 | 18 of 18 |
| Claims fully shown by their quotes | 83 of 141 (59%) | 61 of 96 (64%) |
| Partly shown / not shown | 55 / 3 | 23 / 12 |
| Claims and questions left out, per run | 0.8 | 1.8 |
| Unsupported on the first try, per run | 2.0 | 1.9 |
| Refused by the second reader on the first try, all runs | 12 | 15 |
| Left out because the second reader refused them, all runs | 5 | 17 |
| Successor named | 24 of 24 | 16 of 18 |
| Input tokens per run, mean | 31,702 | 38,594 |
| Agent time, median (range) | 15.5 s (7 to 48) | 15.8 s (5 to 41) |

The live agent is version 40, newer than the one evaluated. The grader is not independent: it has the same model and prompt as the agent's second reader, which drops what it calls "not shown". Even so, reading again, it calls 3 (development) and 12 (held out) of the kept claims not shown. It changes about one verdict in four, so a few points between versions would mean nothing. Gemini 3.6 Flash, reading 47 of the same claims, agreed on 37. The harness and raw runs are in [`eval/`](https://github.com/bardhojorgo22-beep/fault-line/tree/main/eval).

## Traces and Screenshots

![The quota monitor's Issue](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-10-monitor-fired.jpg)

**Monitor:** fires when a model call fails because the day's free quota is gone. It first fired on 23 December, after testing had used up the writing model's requests for the day. In that run a call was refused in 86 ms, another model took over and a follow-up question was answered. The project's default alert went off. The earlier, larger bump is from before the monitor existed.

<!-- CONFIRM: the alert is set to email; check that the message reached your inbox before saying it did. -->

![Dashboard table: why claims are refused, and by which check](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-14-why-refused.jpg)

**A custom metric:** every refusal is counted with its reason and which check made it (cropped, 24 hours, mostly testing). The same dashboard charts what happened to claims and how runs ended.

The traces behind this post (the free plan keeps them for 30 days, so the screenshots are the lasting record):

{% details Trace IDs %}

| What it shows | Trace ID |
|---|---|
| `@property` accepted | `a780867ee0f94089b37f1f6a2f2962f1` |
| Version 1, 6 of 8 refused | `630e95c66b554b7baac01252d51fb96d` |
| Same claim refused, then partly shown | `b5181f44e2854edaa252949061935fc4` |
| Tokens on one model call | `5144fcf4ca0a429ba4b400802e813893` |
| Click to brief | `bd9648e038f14c24835bedb01eb813d4` |
| Silent model, run failed | `a3bdb31151dc4208ace9203d4f11534d` |
| Same stall after the fix | `d5df3176de2041edb006ef1d774c3dea` |
| The one second request in ten live runs | `535123d97e2f4d4eb6e61073bb882e61` |
| Overload, wait and second requests | `eea4be37190149d1aba5416eb934af65` |
| The tornado question | `ac5cfe629c844269a5d38c4bba107bfa` |
| Quota monitor's run | `5dd09327573041a9aab0ef6904401987` |
| Quotes filed as authorship | `cc069865943f46f9ba81730bcf104eb7` |
| Two-line repository, before | `712867e21c934409b87d285c2ede97d5` |
| Two-line repository, after | `df74c1875d59494b9938d1d6150c75f0` |

{% enddetails %}

## Bonus

**Conversations.** A brief and its follow-up are two traces under one conversation ID, with one total for tokens and list-price cost.

![One conversation: 2 traces, 59K tokens, $0.0192, and the follow-up turn](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-15-conversation-turns.jpg)

**One conversation:** its totals, then the second turn. The question shows twice: one model call in that trace was refused for quota, and a failed call carries the question too, which is the likely reason.

**Broken tool calls.** The arguments on one `submit_brief` span showed correct quotes filed as `"type": "authorship"`, which the check refuses as saying nothing about the code. A citation that carries a quote is now checked as a quote, the stricter test.

![submit_brief arguments: a quoted line filed with type authorship](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/21-broken-tool-call.jpg)

**Wasted tokens.** On a repository of one two-line file the agent went searching. Now a few small files are read before the model is asked, and the first turn must be the brief: 8 answered model calls became 4, and 20,432 tokens became 7,987. Claims passed: 3 of 6 both times. Most of the drop from 46 s to 10 s is a 30-second stall in the first run.

![Two traces of the two-line repository: 27 spans in 46 s, then 18 spans in 10 s](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-16-wasted-calls.jpg)

**Sentry's scrubbing.** The evidence attribute arrived as `[Filtered]`. The default scrubbing blanks a value that mentions "auth" or a token, and the claims said "author". Each claim is now its own attribute, so a match hides only one.

## Limits

- The second reader is a model judging a model of the same family. In the saved click run it counts "format_eta calculates and formats remaining time for progress bars" as fully shown on the bare line `def format_eta(self) -> str:`.
- In the five saved runs it counts 17 of 30 claims as fully shown. It does not judge questions or the summary.
- "Only author" comes from commit history, without reviews or conversations. Commits an AI tool signs as itself are left out, like bots, and a moved file looks new.
- The doubt search reads only the files the scan had opened, and their commit messages.
- **Names.** Email addresses, and names and handles found in the history, are removed before text goes to Gemini or Sentry. A first name or surname on its own, a very short name, or a name that is also an ordinary word such as "Will" is **not** removed, and reaches both.
- Gemini's free tier may use what it is sent to improve Google's products. The agent works on public repositories only.
- Most before-and-after numbers are one run per repository.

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
I built this with Claude Code, and it did most of the work you can see: the code and tests, the experiments, reading the traces in Sentry, the screenshots and the first draft of this post. Every commit made on 22 and 23 December carries a Claude co-author line, apart from four merges. Other Claude agents reviewed the site as judges and found bugs.

<!-- CONFIRM -->
My part was to choose the project and the challenge, set the goals and the rules, and create the accounts and keys.

<!-- CONFIRM -->
I did not grade any claim by hand: every "fully shown" here is a model's verdict.

<!-- CONFIRM -->
I checked this post against the live site and Sentry, and rewrote it in my own words.

Libraries: `@sentry/node`, `@sentry/browser` and Vite (MIT), Fontsource fonts (SIL Open Font License). The authorship model is from Avelino, Passos, Hora and Valente. Saved runs quote short lines from pallets/click and pallets/flask (BSD-3-Clause), psf/requests and tornadoweb/tornado (Apache-2.0) and fastify/fastify (MIT).
