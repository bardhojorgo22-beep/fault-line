---
title: "My agent filed 11 claims. The check saw 4. Every span was green."
published: false
tags: devchallenge, sentrychallenge
cover_image: https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/dev-cover.png
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

My agent writes a handover: the notes you want from a maintainer before they leave a project. Every claim must point at a line of code or a commit, and a program checks each one.

In one run, on [spf13/cobra](https://github.com/spf13/cobra), that check recorded 4 claims and 0 unsupported. No errors, no issues, every span green.

![Two spans of one trace: the filing holds 4, 3 and 3 items and a successor; the check recorded claims_total 4 and claims_unsupported 0](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-17-filed-11-checked-4.png)

**Two spans of the same trace.** Top: what the agent filed. Bottom: what the check counted.

The agent had filed eleven items, not four. Look at the first two names: `"how_it_works` and `"questions` start with a stray quotation mark. That is how the model's call came back from the API. The program looked for `how_it_works`, found nothing by that name, and counted nothing.

So the finished brief had no questions to ask the person who is leaving. The agent had written three.

The counts could not show this, because they only count what the program found. The trace could, because it also kept what the model sent.

## What I Built

When a person leaves a project, the code stays and the reasons go. **Fault Line** reads a public repository's git history and finds, for each person, the files where they count as the only author. That is a rule of thumb, not a measure of what anyone knows.

This entry adds an agent that writes the handover, for whoever takes the code over. You pick a repository and one contributor. The agent reads that person's files and writes a brief: what is at risk, what the code does, what to ask them, and who could take over.

Nothing goes into the brief on the model's word alone:

1. **A program checks every citation.** Is that line in that file, at that commit? Was the agent shown it?
2. **A second model reads each claim about the code beside its quotes.** Do they show it, partly show it, or not?

What fails goes back to the agent once. If it is not fixed, it is left out.

Gemini 3.5 Flash-Lite writes and 3.1 Flash-Lite is the second reader, both on Google's free tier. There is no agent framework, only a tool-calling loop in plain Node, on Vercel.

## Demo

**https://fault-line-alpha.vercel.app/agent** (no sign-in).

![The agent page on a saved run](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/agent-page.jpg)

Open a saved run first. It uses no model quota, and shows the brief, the lines behind each claim, what was thrown out and the spans sent to Sentry. Live runs share a small free quota, and Google's terms close them to visitors in the EEA, UK and Switzerland.

## Code

https://github.com/bardhojorgo22-beep/fault-line. The agent is in `api/_lib/agent/`. The build log, with trace IDs, is [`AGENT_LOG.md`](https://github.com/bardhojorgo22-beep/fault-line/blob/main/AGENT_LOG.md).

## How I Traced My Agent with Sentry

The spans are written by hand with `@sentry/node` and `@sentry/browser` 11.29.0. Automatic capture is off, so Sentry gets only what the code sends.

```text
ui.action.click             the button (browser)
  http.server               POST /api/agent
    fault_line.scan         the repository scan, one child span per phase
    gen_ai.invoke_agent     handover-agent: run totals, claim counts
      gen_ai.execute_tool   read_file and others: arguments, result, error
      gen_ai.chat           each model call: messages, tokens, latency
      fault_line.wait       each wait or retry pause, with the reason
      gen_ai.execute_tool   submit_brief: the whole filing
        fault_line.verify   check 1: claims, backed, unsupported
        gen_ai.invoke_agent support-judge: check 2, an agent of its own
          gen_ai.decide     each claim in, one verdict each out
```

- **Model calls and token usage** are on `gen_ai.chat`, and on `gen_ai.decide` for the second reader.
- **Tool calls** carry their arguments, results and errors.
- **Both checks** put claim counts on their spans, and one attribute per claim.
- A brief and its follow-up question share one **conversation**. Each version of the agent is a **release**.

Two things the spans do not say by themselves. The first three tool calls of a run are made by the program, to give the model its facts. And on the call that files a brief, the program adds a line with the result to the recorded answer, so the conversation view can be read.

## What the Traces Showed

### 1. Half of the refused claims were our fault

The lost questions raised a bigger question: when a claim is refused, is it the model's fault or ours?

The `submit_brief` span holds the filing and the `verify citations` span holds the verdict. Both were read for 54 runs: 94 filings, 645 claims, 80 refused. The 55 filings with a problem were then put through the same check again, without the model, and each refusal was sorted by cause:

| Why it was refused | Refused | Still refused after the fix |
|---|---|---|
| Field names wrong (`"questions`, `citation`) | 16 | 1 |
| Words that are not in the lines it had read | 16 | 16 |
| A code comment quoted without its `//` or `#` | 15 | 0 |
| Untrue evidence for the successor | 11 | 11 (in 9 the person is kept, with what git shows) |
| A quote of only a few characters | 9 | 3 |
| A line our own tool had cut short | 7 | 7 (the tool now shows the whole line, which a replay cannot show) |
| A line of a file filed as a commit | 6 | 0 |
| Something else | 2 | 2 |

The second row is what the check is for, and all 16 are still refused. But 42 of the 82 had real evidence, and our own program had turned them away.

**The fix.** Field names are put right before the check. A name that still means nothing is counted on the span, so a lost list can no longer look like a clean run. Comments are compared by their words. A quote filed under the wrong type is checked as a quote.

**Before and after.** The same 55 filings went through both versions of the check. No model was called, so both judged the same claims:

| | Before | After |
|---|---|---|
| Claims the check saw | 440 | 473 |
| Refused | 82 | 43 |

Of the 33 claims it had never seen, 30 pass and 3 are refused.

This is version 44. The live site still runs version 40, until the two have been compared on repositories new to both.

**Is it just a weaker check?** Every quote it accepted was altered and tried again: a word changed, added or left out, a number changed, another file named. It accepted none of 2,313.

### 2. The quote was real and showed nothing

For [pallets/flask](https://github.com/pallets/flask) the agent claimed that some settings fall back to the application's config. Its only evidence was one line:

```python
@property
```

![The filing, with its one quote, and the check that passed it](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-1-property.jpg)

**Before:** `claims_unsupported 0`. The check only asked whether the line exists, and it does.

Asking the model for better quotes did not help. So a second model now reads each claim beside its quotes, as an agent of its own in the trace. It can only take claims away.

![The same claim twice: not_shown with a signature line, partly with line 80](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-13-flask-before-after.jpg)

**After:** a later run made the same claim. With a function's signature as evidence it got `not_shown` and went back. Filed again with line 80, it got `partly`.

On three test repositories, one run each, another model found 6 of 17 claims fully shown before and 9 of 14 after. That is a direction, not proof. It cost half as many input tokens again (75,198 to 114,391).

Reading the model name on each `gen_ai.chat` span also showed that this second opinion was not always one. In a saved run the daily quota ran out, and the model that took over the writing then checked its own claims, while the page said "a second model". The span now records it, and the page says so.

### 3. Sentry answered 200, and the click span never appeared

A run from the website should start with the browser's click. The traces started at `POST /api/agent`.

![A search for click spans that finds none](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-2-no-click-crop.jpg)

**Before:** no click span among thousands, though Sentry had answered 200 (OK) every time.

The browser's spans pass through a small relay on the same domain. It rebuilt the envelope's header and dropped the trace context. Of two test spans, the one sent without it got 200 and never appeared.

![One trace from the click through the server, the scan and the agent](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/10-click-to-brief.jpg)

**After:** one trace of 28 spans that starts at the button. An accepted envelope is not a stored span.

### 4. A silent model was asked twice

A live run failed after about 70 seconds.

![A failed run: two chat spans of 30 seconds each](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/19-failed-run.jpg)

**Before:** two 30-second calls to a model that was not answering. Now the agent leaves a silent model at once, if there is another. The next live run hit the same stall, moved on and finished, in 93 seconds.

### How it performs: latency, tokens, cost

Ten live runs of version 39, on ten repositories, on 23 December:

- all ten finished; agent time 11.3 to 34.5 s, median 24.1 s
- 14 of 57 requests to the writing model failed (11 overloaded, 3 network), and every run carried on
- **cost: nothing was billed.** At list prices Sentry estimates about a cent a conversation

Nearly all of the time is model calls. The tools that read files and history took under a second per run.

![Tokens, cost and duration on one model call](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-11-tokens-on-a-span.jpg)

**One model call:** tokens in and out, cost at list prices, duration and model.

## The best thing it found: "I don't really understand why"

[tornadoweb/tornado](https://github.com/tornadoweb/tornado/blob/e57c0f31284b28e6233850bf3a4618679888d8a9/tornado/platform/asyncio.py#L71), `tornado/platform/asyncio.py`, line 71:

> SelectorThread.close joins our (daemon) thread. If we don't join it here, we may get a deadlock during interpreter shutdown. **I don't really understand why.** This deadlock happens every time in CI (both travis and appveyor) but I've never been able to reproduce locally.

One contributor counts as the only author of that file. (15 other people have changed it, so the comment may not be theirs. The page says that too.)

This is what a handover is for. A small program, not the model, looks for comments like this one, puts them first in the brief and asks: "what happens there, what have you ruled out, and what should nobody change until it is understood?"

The model wrote a question about it too, and got it backwards: "Why does SelectorThread.close cause a deadlock…". The comment says that *not* joining the thread may cause it. The quotes were real, so the check passed it. The second reader does not judge questions.

## Evaluation

One run says little, so version 39 was run three times on each of 14 public repositories. Six of them were held out: nobody had looked at them while building.

| Version 39 | Development (8) | Held out (6) |
|---|---|---|
| Runs finished | 24 of 24 | 18 of 18 |
| Claims fully shown by their quotes | 83 of 141 (59%) | 61 of 96 (64%) |
| Partly shown / not shown | 55 / 3 | 23 / 12 |
| Agent time, median | 15.5 s | 15.8 s |

The grader is a copy of the agent's second reader, so it is not independent. Asked twice, it changes its verdict about one time in four.

**It has already stopped a release.** Version 42 looked better on the development repositories. On five held-out ones it passed 56 of 61 claims, against 54 of 55 for the live version, and took longer. It was not deployed.

Method, raw runs and the rules written down before each comparison are in [`eval/`](https://github.com/bardhojorgo22-beep/fault-line/tree/main/eval).

## Traces and Screenshots

![The whole trace with every span green, and the filing open beside it](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-18-all-green.jpg)

**The run from the top of this post.** 36 spans, no issues, and seven of its eleven items lost.

![Sentry's Agents view: estimated cost, agent runs, tool calls and a list of conversations](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/13-agents-view.jpg)

**The Agents view** (24 hours, mostly testing): cost at list prices, runs and tool calls, then one row per conversation.

![Dashboard table: why claims are refused, and by which check](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-14-why-refused.jpg)

**A custom metric** counts each refusal, with its reason and the check that made it.

The free plan keeps traces for 30 days, so the screenshots are the lasting record.

{% details Trace IDs %}

| What it shows | Trace ID |
|---|---|
| 11 items filed, 4 checked | `834a202fb6ea4a85821bc2f26f174117` |
| `@property` accepted | `a780867ee0f94089b37f1f6a2f2962f1` |
| Same claim refused, then partly shown | `b5181f44e2854edaa252949061935fc4` |
| The writer checked its own claims | `6ccc9e7e15d642a597a7b3359cc13aeb` |
| Click to brief | `bd9648e038f14c24835bedb01eb813d4` |
| Silent model, run failed | `a3bdb31151dc4208ace9203d4f11534d` |
| Same stall after the fix | `d5df3176de2041edb006ef1d774c3dea` |
| Tokens on one model call | `5144fcf4ca0a429ba4b400802e813893` |
| The tornado question | `ac5cfe629c844269a5d38c4bba107bfa` |

{% enddetails %}

## Bonus

**Conversations.** A brief and its follow-up are two traces with one conversation ID, and one total for tokens and cost.

![One conversation: 2 traces, 59K tokens, $0.0192, and the follow-up turn](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-15-conversation-turns.jpg)

**Wasted tokens.** On a repository of one two-line file, the agent went searching. Small files are now read for it before the first call: 8 model calls became 4, and 20,432 tokens became 7,987.

**Sentry's scrubbing.** The list of claims arrived as `[Filtered]`: by default Sentry blanks a value that mentions "auth", and the claims said "author". Now each claim is its own attribute, so a match hides one claim, not all.

## Limits

- The second reader is a model judging a model of the same family. It does not judge questions, the successor or the summary.
- "Only author" comes from commits alone. Reviews and conversations are not seen, and a moved file counts as new.
- Email addresses, names and handles found in the history are removed before text goes to Gemini or Sentry. A first name on its own, or a name that is also an ordinary word such as "Will", can get through.
- Gemini's free tier may use what it is sent to improve Google's products. The agent works on public repositories only.

## What existed before

The first commit is from 11 December, after the entry period opened. First came a Jira app (11 to 13 December), then a website with the repository scanner (22 and 23 December). **The agent and its tracing**, which this entry is about, began on 23 December and use that scanner.

## AI assistance and credit

I built this with Claude Code. It did most of the work you can see: the code and tests, the experiments, reading the traces, the screenshots and the first draft of this post. My part was to choose the project and the challenge, set the goals and the rules, and create the accounts and keys. I did not grade any claim by hand: every "fully shown" here is a model's verdict.

Libraries: `@sentry/node`, `@sentry/browser` and Vite (MIT), Fontsource fonts (SIL Open Font License). The authorship model is from Avelino, Passos, Hora and Valente. Code quoted here and in the saved runs is from spf13/cobra, tornadoweb/tornado and psf/requests (Apache-2.0), pallets/flask and pallets/click (BSD-3-Clause) and fastify/fastify (MIT).
