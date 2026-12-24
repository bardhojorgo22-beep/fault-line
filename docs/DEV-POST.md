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
4. If the saved runs are recorded again, redo the saved-run table, every "of 30" number and the picture of the page (docs/evidence/agent-page.jpg).

Other titles:
- My handover agent's evidence check passed a claim proven by one line: @property
- "I don't really understand why": tracing an agent that writes code handovers
-->

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

My agent writes a handover: the notes you want from a maintainer before they leave. In one brief, for [pallets/flask](https://github.com/pallets/flask), it claimed:

> Request wrappers define configurable properties like max_content_length and max_form_memory_size falling back to application config.

Its only evidence was one line of one file:

```python
@property
```

The check passed it. It only asked whether the quote was real: was the file read, and is the line in it? The trace said `claims_total 8`, `claims_unsupported 0`.

Then another model, Gemini 3.6 Flash, read the brief's five claims about the code, each beside its quotes. It found 2 fully shown, 1 partly shown and 2 not shown.

The fix was a second model that reads each claim beside its own quotes. On three test repositories, one run each, fully shown claims went from 6 of 17 to 9 of 14. The grader marked none as not shown.

Here is what the traces showed and what changed, and the best thing found since: a code comment that says "I don't really understand why."

![The filing, with its one quote, and the check that passed it](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-1-property.jpg)

**Before:** the claim and its one quote in the `submit_brief` arguments, then the numbers on the `verify citations` span. (Sentry's data scrubbing caused the `[Filtered]`: see Bonus.)

## What I Built

When a person leaves a project, the code stays and the reasons go. **Fault Line** reads a public repository's git history. For each person, it finds the files where they count as the only author. This is a rule of thumb, not a measure of what anyone knows. The agent is for whoever takes the code over, or the maintainer planning that.

<!-- CONFIRM -->
This entry adds an agent that writes the handover. You pick a repository and one contributor. The agent reads the files where that person is the only counted author. Then it writes a brief: what is at risk, what the code does, what to ask them, and who could take over (with how much of that code the successor has ever changed). A program also adds **doubts left in their files and commits**, such as comments that admit something is not understood. It finds them by pattern matching, with no model.

**Every claim and question must cite a line of a file or a commit.** The suggested successor is different: its citation is who changed which file. The summary is not checked. A program checks each citation. Then a second model reads each claim. What fails goes back once. If it is not fixed, it is left out.

The models are from Google Gemini's free tier. 3.5 Flash-Lite writes and 3.1 Flash-Lite is the second reader. Each has another model to fall back on. There is no agent framework, only a tool-calling loop in plain Node, on Vercel.

## Demo

**https://fault-line-alpha.vercel.app/agent** (no sign-in).

![The agent page on a saved psf/requests run: each step as Sentry recorded it, beside the claim the git check threw out and a doubt left in the code](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/agent-page.jpg)

**The page:** on the left, each step as Sentry recorded it. On the right, a claim the git check threw out, with the words it had quoted, and a doubt somebody left in the code.

Saved runs use no model quota. They show the brief, the lines behind each claim, what was thrown out and the spans sent to Sentry. Live runs share a small quota. Because of Google's free-tier terms, they are closed in the EEA, UK and Switzerland.

## Code

https://github.com/bardhojorgo22-beep/fault-line. The agent is in `api/_lib/agent/`. The build log, with trace IDs, is [`AGENT_LOG.md`](https://github.com/bardhojorgo22-beep/fault-line/blob/main/AGENT_LOG.md).

## How I Traced My Agent with Sentry

The tracing is added by hand, with `@sentry/node` and `@sentry/browser` 11.29.0. Automatic capture is off, so Sentry gets only what the code writes.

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

**Model calls and token usage** are on the `gen_ai.chat` spans. For the second reader they are on `gen_ai.decide`. Trimmed from `api/_lib/agent/run.js`:

```js
Sentry.startSpanManual({ op: 'gen_ai.chat', name: `chat ${name}`, attributes }, async span => {
  const res = await interact({ model: name, input, tools: TOOLS /* ... */ });
  span.setAttributes(usageAttributes(usageOf(res))); // gen_ai.usage.input_tokens and the rest
  span.end(); // a filing's span waits for the checks first
});
```

**Tool calls** carry their arguments, results and errors. **Both checks** put claim counts on their spans. A brief and its follow-up share one conversation ID. Each agent version is a Sentry **release**, so the dashboard lists claims by version. Since version 40, each refusal also adds to a custom metric and raises a warning Issue (with a cap). A serverless function also has to send its data (flush) before it ends the response.

## What the Traces Showed

### What went wrong, and how I fixed it

#### 1. The quote was real and showed nothing

**What the trace showed.** Nothing wrong. On the `@property` span above, `claims_unsupported 0` meant "every quote exists". It did not mean "every claim is shown". The problem turned up on reading the saved briefs. Telling the writer to quote better was not enough: after that, Gemini 3.6 Flash found 6 of 17 claims fully shown on three test repositories.

Two simpler causes had already shown up in numbers. First, the model was quoting JSON escape characters, so true quotes were refused. After the fix, unsupported claims on the first try went from 8 of 32 to 0 of 30. Second, it read only the tops of files. After the fix, file citations below line 60 went from 0 of 29 to 17 of 21.

**The change.** A second model reads each claim beside its own quotes. It answers `shown`, `partly` or `not_shown`. A claim not shown goes back once with the reason. If it still fails, it is left out. This reader can only take claims away. Partly shown claims stay, and the page says so.

**The trace after.**

![The same claim twice: not_shown with a signature line, partly with line 80](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-13-flask-before-after.jpg)

**After** (flask's saved run, version 38): the opening claim again, as a later run wrote it. With a signature line and a commit as evidence, it gets `not_shown`. Filed again with line 80 quoted, it gets `partly`.

On the three repositories the grader then found 9 of 14 fully shown, 5 partly and none not shown. The price: fewer claims (click was left with four), and input tokens up from 75,198 to 114,391 across the three runs.

![Dashboard table: why claims are refused, and by which check](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-14-why-refused.jpg)

**A custom metric** counts every refusal with its reason and which check made it (24 hours, mostly testing): 15 by the program, 4 by the second reader.

#### 2. Sentry answered 200, and the click span never appeared

**What the trace showed.** A run from the website should start with the browser's click span. It started at `POST /api/agent` instead. A search for click spans matched none of 5.1K. Yet Sentry had answered 200 (OK) every time.

**The cause.** The browser's span goes through a small relay, the "tunnel", on the same domain. The tunnel rebuilt the envelope header with only the time and the DSN, and dropped the trace context. Of two test spans, the one sent without it got 200 and never appeared. The one sent with it arrived.

**The trace after.**

![One trace from ui.action.click through the server, the scan and the agent](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/10-click-to-brief.jpg)

**After:** one trace of 28 spans, from the button to the brief.

The lesson: an accepted envelope is not a stored span.

#### 3. A silent model was asked twice

**What the trace showed.** A live run failed after about 70 seconds. One model was out of quota. The next was silent for 30 seconds, was asked again, and was silent for 30 more. The third was overloaded.

![A failed run: two chat spans of 30 seconds each](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/19-failed-run.jpg)

**Before:** two 30-second `chat` spans to the same model.

**The change.** When a model stays silent until the timeout, the agent now leaves it at once, if there is another model. A quick refusal is still tried once more.

**The trace after.** The next live run hit the same stall. It moved straight to 3.6 Flash and finished, with 11 of 16 claims kept. It still took 93 seconds: the stall, then two 3.6 Flash requests of 30 and 24 seconds.

![One stall of 30 seconds, then another model](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-3-after-stall-crop.jpg)

**After:** one 30-second call to 3.1 Flash-Lite, and no second try.

The traces also caught a slow second reader. It usually takes about a second, but once took 18.1 s. So now, after 6 seconds without an answer (12 for the writer), the same request is sent again, and the first answer wins. This happened once in ten live runs.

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

In flask's saved run no claim is fully shown. The second reader removes what is not shown. It does not make the rest fully shown.

Nearly all of the agent's time is model calls. The tools that read files and history took under a second per run. (`submit_brief` takes longer, because both checks run inside it.) In the saved tornado run, one model call took 29.6 of 41.4 seconds. The repository scan is separate from agent time. In three runs, child spans on the scan showed that downloading history is 78 to 86% of it.

**Cost: nothing was billed** (free tier). At list prices Sentry estimates about a cent a conversation.

![Sentry's Agents view: estimated cost, agent runs, tool calls and a list of conversations](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/13-agents-view.jpg)

**Sentry's Agents view** (24 hours, mostly testing): cost at list prices, runs and tool calls, then one row per conversation. The second reader counts as an agent run too.

![Tokens, cost and duration on one model call](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-11-tokens-on-a-span.jpg)

**One model call:** tokens in and out, cost, duration and model, on a `gen_ai.chat` span.

![Dashboard tables: model latency, and tokens with cache reads](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-12-dashboard.jpg)

**From the dashboard** (24 hours, mostly testing): the Flash-Lite models have a median of 1.23 and 1.39 s per call. 3.6 Flash, the last fallback, has 24.26 s, from only 3 calls. 3.5 Flash-Lite read 181K of its 643K input tokens from cache.

## The handover itself: "I don't really understand why"

In [tornadoweb/tornado](https://github.com/tornadoweb/tornado/blob/e57c0f31284b28e6233850bf3a4618679888d8a9/tornado/platform/asyncio.py#L71), `tornado/platform/asyncio.py` line 71:

> SelectorThread.close joins our (daemon) thread. If we don't join it here, we may get a deadlock during interpreter shutdown. **I don't really understand why.** This deadlock happens every time in CI (both travis and appveyor) but I've never been able to reproduce locally.

Only one contributor is counted as the author of that file. (The product gives people numbers, not names.) The comment says its writer never reproduced the deadlock locally. It does not say what they had ruled out.

The program lists it first under "Doubts left in their files and commits", and asks: "what happens there, what have you ruled out, and what should nobody change until it is understood?"

In the demo, it is in the saved run for `tornadoweb/tornado`.

The model also wrote a question, and got it backwards:

> Why does SelectorThread.close cause a deadlock during interpreter shutdown in CI environments?

The comment says that *not* joining the thread may cause the deadlock. The three quotes are real, so the program passed the question. The second reader does not judge questions.

## Evaluation

The numbers above are one run per repository: a direction, not a rate. So version 39 was run on 14 public repositories, each pinned to one commit, 3 runs each. 8 were used to develop on and 6 were held out. A frozen copy of the agent's second reader did the grading. This is a baseline for later versions, not a before-and-after of the second reader.

| Version 39, the baseline | Development | Held out |
|---|---|---|
| Runs finished | 24 of 24 | 18 of 18 |
| Claims fully shown by their quotes | 83 of 141 (59%) | 61 of 96 (64%) |
| Partly shown / not shown | 55 / 3 | 23 / 12 |
| Claims and questions left out, per run | 0.8 | 1.8 |
| Refused on the first try by either check, per run | 2.0 | 1.9 |
| Successor named | 24 of 24 | 16 of 18 |
| Input tokens per run, mean | 31,702 | 38,594 |
| Agent time, median (range) | 15.5 s (7 to 48) | 15.8 s (5 to 41) |

The live agent is version 40, newer than the one evaluated. The grader is not independent: it is the same model and prompt as the agent's second reader. When it reads the same claim a second time, it gives a different verdict about one time in four. So a difference of a few points between versions would mean nothing. Another model, Gemini 3.6 Flash, agreed with it on 37 of 47 claims. The test code and raw runs are in [`eval/`](https://github.com/bardhojorgo22-beep/fault-line/tree/main/eval).

### Two changes measured after that baseline

<!-- Measured on 24 December on the `cloud/polish` branch. The paragraph above says which version is live: keep it right. -->

Version 41 quotes more of the code under a claim. The claims in 24 saved runs whose quotes changed (67 of 141) were graded again, five times each: on average 53 of the 67 were fully shown by their new quotes, against 38 by the old ones. No new claims were written for this.

Version 42 also gives the agent the files the handover plan says to read in the first week. Against version 41, on four development repositories with two runs each:

| | Version 41 | Version 42 |
|---|---|---|
| First-week files the brief cites | 16 of 48 | 39 of 48 |
| Claims fully shown by their quotes | 44 of 51 (86%) | 45 of 56 (80%) |
| Input tokens per run, mean | 34,740 | 38,547 |

The brief covers far more of what a successor opens first. The price is a smaller share of claims fully shown, and more tokens. Eight runs a side is a small sample, and none of these repositories was held out.

Then came the test that decided it. Before deploying, the live version 40 and version 42 each ran five of the held-out repositories, once each. Version 42 passed a smaller share of its claims (56 of 61, against 54 of 55), fewer were fully shown (20 of 36, against 27 of 35), and the agent took 30 s against 18 s on average. So version 42 is not on the live site. On the development repositories it had looked like an improvement.

## Traces and Screenshots

![The quota monitor's Issue](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-10-monitor-fired.jpg)

**Monitor:** it fires when a model call fails because the day's free quota is gone. It first fired on 23 December, after testing had used up the writing model's requests for the day. In that run a call was refused in 86 ms, another model took over and a follow-up question was answered. The project's default alert fired. The earlier, larger bump is from before the monitor existed.

<!-- CONFIRM: the alert is set to email; check that the message reached your inbox before saying it did. -->

These are the traces behind this post. The free plan keeps them for 30 days, so the screenshots are the lasting record.

{% details Trace IDs %}

| What it shows | Trace ID |
|---|---|
| `@property` accepted | `a780867ee0f94089b37f1f6a2f2962f1` |
| Same claim refused, then partly shown | `b5181f44e2854edaa252949061935fc4` |
| Tokens on one model call | `5144fcf4ca0a429ba4b400802e813893` |
| Click to brief | `bd9648e038f14c24835bedb01eb813d4` |
| Silent model, run failed | `a3bdb31151dc4208ace9203d4f11534d` |
| Same stall after the fix | `d5df3176de2041edb006ef1d774c3dea` |
| The one repeated request in ten live runs | `535123d97e2f4d4eb6e61073bb882e61` |
| The tornado question | `ac5cfe629c844269a5d38c4bba107bfa` |
| Quota monitor's run | `5dd09327573041a9aab0ef6904401987` |
| Quotes filed as authorship | `cc069865943f46f9ba81730bcf104eb7` |
| Two-line repository, before | `712867e21c934409b87d285c2ede97d5` |
| Two-line repository, after | `df74c1875d59494b9938d1d6150c75f0` |

{% enddetails %}

## Bonus

**Conversations.** A brief and its follow-up are two traces with one conversation ID. They get one total for tokens and cost at list prices.

![One conversation: 2 traces, 59K tokens, $0.0192, and the follow-up turn](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-15-conversation-turns.jpg)

**One conversation:** its totals, then the second turn. The question shows twice. The likely reason: one model call in that trace was refused for quota, and a failed call carries the question too.

**Broken tool calls.** The arguments on one `submit_brief` span showed correct quotes filed as `"type": "authorship"`. The check refuses that type, because it says nothing about the code. Now a citation that carries a quote is checked as a quote, which is the stricter test.

![submit_brief arguments: a quoted line filed with type authorship](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/21-broken-tool-call.jpg)

**Wasted tokens.** On a repository of one two-line file, the agent went searching. Now a few small files are read before the model is asked, and the model must file the brief straight away. 8 answered model calls became 4, and 20,432 tokens became 7,987. Claims passed: 3 of 6 both times. Most of the drop from 46 s to 10 s is a 30-second stall in the first run.

**Sentry's scrubbing.** The evidence attribute arrived as `[Filtered]`. By default, Sentry blanks a value that mentions "auth" or a token, and the claims said "author". Now each claim is its own attribute, so a match hides one claim, not all of them.

## Limits

- The second reader is a model judging a model of the same family. In the saved click run it counts "format_eta calculates and formats remaining time for progress bars" as fully shown on the bare line `def format_eta(self) -> str:`.
- In the five saved runs it counts 17 of 30 claims as fully shown. It does not judge questions or the summary.
- "Only author" comes from commit history alone. Reviews and conversations are not seen. Commits signed by an AI tool are ignored, as bot commits are. A moved file counts as new.
- The search for doubts reads only the files the scan had opened, and their commit messages. It can take a plain description for a doubt, and it misses doubts put in other words.
- **Names.** Email addresses, and names and handles found in the history, are removed before text goes to Gemini or Sentry. Some names are **not** removed and reach both: a first name or surname on its own, a very short name, or a name that is also an ordinary word such as "Will".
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
I built this with Claude Code. It did most of the work you can see: the code and tests, the experiments, reading the traces in Sentry, the screenshots and the first draft of this post. Every commit made on 22 and 23 December carries a Claude co-author line, apart from four merges. Other Claude agents reviewed the site as judges and found bugs.

<!-- CONFIRM -->
My part was to choose the project and the challenge, set the goals and the rules, and create the accounts and keys.

<!-- CONFIRM -->
I did not grade any claim by hand: every "fully shown" here is a model's verdict.

<!-- CONFIRM -->
I checked this post against the live site and Sentry, and rewrote it in my own words.

Libraries: `@sentry/node`, `@sentry/browser` and Vite (MIT), Fontsource fonts (SIL Open Font License). The authorship model is from Avelino, Passos, Hora and Valente. Saved runs quote short lines from pallets/click and pallets/flask (BSD-3-Clause), psf/requests and tornadoweb/tornado (Apache-2.0) and fastify/fastify (MIT).
