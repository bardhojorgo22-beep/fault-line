---
title: "My agent filed 11 items. The check saw 4. Sentry showed no error."
published: false
tags: devchallenge, sentrychallenge
cover_image: https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/dev-cover.png
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

My agent writes a handover: the notes you want from a maintainer before they leave a project. Every claim must point at a line of code or a commit, and a program checks each one.

In one run, on [spf13/cobra](https://github.com/spf13/cobra), that check recorded 4 claims and 0 unsupported. No span had an error, and there was no issue.

![Two spans of one trace: the filing holds 4, 3 and 3 items and a successor; the check recorded claims_total 4 and claims_unsupported 0](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-17-filed-11-checked-4.png)

**Two spans of the same trace.** Top: what the agent filed. Bottom: what the check counted. ([The filing as text](https://github.com/bardhojorgo22-beep/fault-line/blob/main/eval/results/traces/cobra-834a202f.json). Sentry's data scrubbing made the `[Filtered]`: see Bonus.)

The agent had filed eleven items, not four. Look at the first two names: `"how_it_works` and `"questions` start with a stray quotation mark. That is how the model's call came back from the API. The program looked for `how_it_works`, found nothing by that name, and counted nothing.

The agent filed once more, but nobody had told it that its three questions were gone. So the finished brief had no questions to ask the person who is leaving.

The counts could not show this, because they only count what the program found. The trace could, because it also kept what the model sent.

## What I Built

When a person leaves a project, the code stays and the reasons go. **Fault Line** reads a public repository's git history and finds, for each person, the files where they count as the only author. That is a rule of thumb, not a measure of what anyone knows.

This entry adds an agent that writes the handover, for whoever takes the code over. You pick a repository and one contributor. The agent reads that person's files and writes a brief: what is at risk, what the code does, what to ask them, and who could take over.

Every claim is checked before it goes into the brief:

1. **A program checks every citation.** Is that line in that file, at that commit? Was the agent shown it?
2. **A second model reads each claim about the code beside its quotes.** Do they show it, partly show it, or not?

What fails goes back to the agent once. If it is not fixed, it is left out. (Only the short summary is not checked, and the page says so.)

Gemini 3.5 Flash-Lite writes and 3.1 Flash-Lite is the second reader, both on Google's free tier. There is no agent framework, only a tool-calling loop in plain Node, on Vercel.

## Demo

**https://fault-line-alpha.vercel.app/agent** (no sign-in).

![The agent page: a real comment from Tornado, the question to ask, and a saved run below](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/agent-page.jpg)

Open one of the real examples first. They are saved runs: they use no model quota, and show the brief, the lines behind each claim, what was thrown out and the spans sent to Sentry. Live runs share a small free quota, and Google's terms close them to visitors in the EEA, UK and Switzerland.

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
- **Both checks** put claim counts on their spans. The first adds one attribute per claim, the second one verdict per claim.
- A brief and its follow-up question share one **conversation**. Each version of the agent is a **release**.

Three things the spans do not say by themselves. The first three tool calls of a run are made by the program, to give the model its facts. Those facts reach the model as user input but are recorded under the role `system`, so that the conversation view opens with the reader's question. And on the call that files a brief, the program adds the finished brief to the recorded answer, so that the view ends with it.

![The whole trace of one run, from the click to the finished brief](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-19-click-to-brief.png)

**One run on the live site, from the click to the brief.** Yellow model calls were refused as overloaded; each was tried again, then another model took over. The striped bar is the first filing: some of its claims were refused, which raised a warning, and the agent filed again.

## What the Traces Showed

### 1. Half of the refusals were our check's mistakes

The lost questions led to a bigger one: when a claim is refused, is that the model's fault or ours?

The `submit_brief` span holds the filing and the `verify citations` span holds the verdict. They were read in Sentry for 54 runs of five versions: 94 filings, 645 claims, 80 refused. All 94 were then put through the live version's check again, without the model. It refused 82, and each refusal was sorted by cause.

| Why it was refused | Refused | Still refused after the fix |
|---|---|---|
| Field names wrong (`"questions`, `citation`) | 16 | 1 |
| A code comment quoted without its marks (`*`, `//`, `#`), or with others | 15 | 0 |
| The quote is not in the lines the agent had read | 15 | 15 |
| Evidence for the successor that does not hold | 11 | 11 |
| A quote of only a few characters | 9 | 3 |
| A line our own tool had cut at 160 characters | 7 | 7 |
| A line of a file filed as a commit | 6 | 0 |
| Something else | 3 | 2 |

The third row is what the check is for, and all 15 are still refused. But 43 of the 82 pass once our program reads them properly. The 7 cut lines were our fault too: the tool now shows 400 characters, which cannot help a filing already made.

**The fix.** Field names are put right before the check. Comments are compared by their words. A quote filed under the wrong type is checked as a quote.

**The rule we took from it: count what was sent, not only what was read.** The span now has `claims_filed` beside `claims_total`. If they differ, it is marked as an error, Sentry gets a warning, and the model is told which list went missing.

| The same 94 filings, no model involved | Before | After |
|---|---|---|
| Items the check saw | 645 | 678 |
| Refused | 82 | 42 |

The cobra filing from the top now counts 11 items, and all 11 pass. Of the 33 items the check had never seen, 30 pass and 3 are refused. Nothing that passed before is refused now.

**Is it just a weaker check?** One rule did get wider: a quote of a few characters now passes if it is a whole line that stands only once in the file. So every file quote it accepted was altered and tried again: a word changed, added or left out, a number changed, another file or an unknown commit named. All 4,025 altered copies were refused.

This is version 44. The live site runs version 46: the same agent, plus one more misplaced field name that a trace showed (evidence filed under `claims`). On new repositories its pass rate is about the same as before (see Evaluation): the fix is for filings that go wrong, not for better writing.

### 2. The quote was real and showed nothing

For [pallets/flask](https://github.com/pallets/flask) the agent claimed that some settings fall back to the application's config. Its only evidence was one line:

```python
@property
```

![The filing, with its one quote, and the check that passed it](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-1-property.jpg)

**Before:** `claims_unsupported 0`. The check only asked whether the line exists, and it does.

Asking the model for better quotes did not help. So a second model now reads each claim beside its quotes, as an agent of its own in the trace. It can only take claims away.

![The same claim twice: not_shown with a signature line, partly with line 80](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-13-flask-before-after.jpg)

**After:** a later run made nearly the same claim. With a function's signature as evidence it got `not_shown` and went back. Filed again with line 80, it got `partly`.

On three test repositories, one run each, another model found 6 of 17 claims fully shown before and 9 of 14 after. That is a direction, not proof. It cost half as many input tokens again (75,198 to 114,391).

The model name on each `gen_ai.chat` span gave away one more thing. In one of the first saved runs the daily quota ran out, another model took over the writing, and that model then checked its own claims, while the page said "a second model". The span now records it, and the page says so.

### 3. Sentry answered 200, and the click span never appeared

A run from the website should start with the browser's click. The traces started at `POST /api/agent`.

![A search for click spans that finds none](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-2-no-click-crop.jpg)

**Before:** no click span among thousands, though Sentry had answered 200 (OK) every time.

The browser's spans pass through a small relay on the same domain. It rebuilt each message's header and left out the part that says which trace the span belongs to. Of two test spans, the one sent without that part got 200 and never appeared.

**After:** the picture above starts at the button. An accepted message is not a stored span.

### 4. A silent model was asked twice

A live run failed after about 70 seconds: two 30-second calls to a model that was not answering. Now one silence is enough and the agent moves on, if there is another model. The next live run hit the same stall and finished, in 93 seconds. (Both trace IDs are below.)

### How it performs: latency, tokens, cost

Ten runs of version 39 from a laptop, on ten repositories, on 23 December:

- all ten finished; agent time 11.3 to 34.5 s, median 24.1 s
- 14 of 57 requests to the writing model failed (11 overloaded, 3 network), and every run carried on
- **cost: nothing was billed.** At list prices Sentry estimates about a cent a conversation

About four fifths of that time is model calls.

## The best thing it found: "I don't really understand why"

[tornadoweb/tornado](https://github.com/tornadoweb/tornado/blob/e57c0f31284b28e6233850bf3a4618679888d8a9/tornado/platform/asyncio.py#L71), `tornado/platform/asyncio.py`, line 71:

> SelectorThread.close joins our (daemon) thread. If we don't join it here, we may get a deadlock during interpreter shutdown. **I don't really understand why.** This deadlock happens every time in CI (both travis and appveyor) but I've never been able to reproduce locally.

One contributor counts as the only author of that file. (15 other people have changed it, so the comment may not be theirs. The page says that too.)

This is what a handover is for. A small program, not the model, looks for comments like this one, shows the strongest above the brief and asks: "what happens there, what have you ruled out, and what should nobody change until it is understood?"

In an earlier run the model wrote a question about it too, and got it backwards: "Why does SelectorThread.close cause a deadlock…". The comment says that *not* joining the thread may cause it. The quotes were real, so the check passed it. The second reader does not judge questions.

## Evaluation

One run says little, so version 39 was run three times on each of 14 public repositories. Eight were used to develop on. Six were held out: nobody had looked at them before these results.

| Version 39 | Development (8) | Held out (6) |
|---|---|---|
| Runs finished | 24 of 24 | 18 of 18 |
| Claims fully shown by their quotes | 83 of 141 (59%) | 61 of 96 (64%) |
| Partly shown / not shown | 55 / 3 | 23 / 12 |
| Agent time, median | 15.5 s | 15.8 s |

A model did the grading: a copy of the agent's second reader, so it is not independent. Asked twice, it changes its verdict about one time in four.

**This has already stopped a release.** Version 42 looked better on the development repositories. On five held-out ones it passed 56 of 61 claims, against 54 of 55 for the live version, and it was slower. It was not deployed.

**Does version 44 write better than version 40? No, about the same.** It has the fix from finding 1, version 40 does not. Both ran once on each of 15 repositories new to both:

| 15 repositories | Version 40 | Version 44 |
|---|---|---|
| Claims passed | 136 of 151 (90.1%) | 140 of 154 (90.9%) |
| Fully shown by their quotes, of those graded | 59 of 89 | 62 of 87 |
| Agent time, median / mean | 11.4 / 11.1 s | 9.3 / 12.4 s |
| Input tokens, total | 419,589 | 491,748 |

On the first five, version 44 did worse (41 of 51 against 42 of 45), which failed the rule I had set. I then added ten, with a new rule: all 15 count, and there is no third try. The difference over the 15 is too small to mean anything, and it read 17% more tokens. It went live for the filings that go wrong and for a clearer page, not for this number.

The method, the raw runs, the rules written down before each comparison and one mistake (the held-out runs were later read, and replaced) are in [`eval/`](https://github.com/bardhojorgo22-beep/fault-line/tree/main/eval).

## Traces and Screenshots

![Sentry's Agents view: estimated cost, agent runs, tool calls and a list of conversations](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/13-agents-view.jpg)

**The Agents view** (24 hours, mostly testing): cost at list prices, runs and tool calls, then one row per conversation.

![Dashboard table: why claims are refused, and by which check](https://raw.githubusercontent.com/bardhojorgo22-beep/fault-line/main/docs/evidence/sentry/new-14-why-refused.jpg)

**A custom metric** counts each refusal, with its reason and the check that made it. Each kind of refusal also raises one warning.

The free plan keeps traces for 30 days, so the screenshots are the lasting record.

{% details Trace IDs %}

| What it shows | Trace ID |
|---|---|
| 11 items filed, 4 checked | `834a202fb6ea4a85821bc2f26f174117` |
| `@property` accepted | `a780867ee0f94089b37f1f6a2f2962f1` |
| Same claim refused, then partly shown | `b5181f44e2854edaa252949061935fc4` |
| The writer checked its own claims | `6ccc9e7e15d642a597a7b3359cc13aeb` |
| Click to brief, the large picture | `5144fcf4ca0a429ba4b400802e813893` |
| Silent model, run failed | `a3bdb31151dc4208ace9203d4f11534d` |
| Same stall after the fix | `d5df3176de2041edb006ef1d774c3dea` |
| The tornado question, backwards | `ac5cfe629c844269a5d38c4bba107bfa` |

{% enddetails %}

## Bonus

**Conversations.** A brief and its follow-up question are two traces with one conversation ID, and one total for tokens and cost.

**Wasted tokens.** On a repository of one two-line file, the agent went searching. Small files are now read for it, and its first turn must be the brief: 8 model calls became 4, and 20,432 tokens became 7,987 (one run each).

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
