<!-- DRAFT for Joani. Nothing is posted by Claude. Tags: devchallenge, sentrychallenge. Fill the [SCREENSHOT n] marks from
docs/SENTRY-SCREENSHOTS.md, check every sentence, and rewrite anything that does not sound like you. -->

# What leaves with them? A handover agent that has to prove every line

## What I Built

When one person leaves a project, the code stays and the reasons go. **Fault Line** already maps which files only one
person has really written. For this challenge I added an agent that writes the handover: pick a public repository and
a contributor, and it reads the files only they wrote, their history, what imports them and who else has touched them,
then writes what is at risk, what the code does, what to ask before they go, and who could take over.

The rule it lives by: **every claim cites a file or a commit, and the citation is checked twice.** First a program:
the file must have been read before the brief was written and the quote must be in it, the commit must exist and have
been retrieved, a successor must be an active person who changed a cited file. Then a second model reads each claim
beside its quotes and says whether they show it. What fails goes back once, then gets thrown out, and the page shows
what was thrown out.

- **Users:** whoever inherits code, and whoever is about to lose a maintainer.
- **Model:** Google Gemini on the free tier (3.5 Flash-Lite, falling back to 3.1 Flash-Lite and 3.6 Flash).
- **Harness:** no framework. A tool-calling loop of my own over Gemini's Interactions API, in plain Node on Vercel.

## Demo

[LINK: https://fault-line-alpha.vercel.app/agent] — saved runs open by themselves, no sign-in and no quota.

## Code

https://github.com/bardhojorgo22-beep/fault-line (the agent: `api/_lib/agent/`, the log: `AGENT_LOG.md`)

## How I Traced My Agent with Sentry

Manual instrumentation with `@sentry/node` and `@sentry/browser` 11:

- `ui.action.click` in the browser, `http.server` for the request, so one trace runs from the click to the brief
- `gen_ai.invoke_agent` around the run, `gen_ai.chat` per model call (messages, tokens, latency, errors),
  `gen_ai.execute_tool` per tool call (arguments, result, errors)
- a span for every wait caused by the free tier's rate limit, so slow runs explain themselves
- `verify citations`, with `claims_total`, `claims_with_evidence`, `claims_unsupported` and what backed each claim
- the second reader as its own agent (`invoke_agent support-judge`), with `claims_shown`, `claims_not_shown`
- `gen_ai.conversation.id` on every AI span for Conversations, and the agent's version as the **release**, so one
  query compares versions

Two choices that mattered on a serverless host: flush before ending the response, and send the browser's span through
a small tunnel on my own domain, so the Content-Security-Policy stays `default-src 'self'` and the DSN stays on the
server.

## What the Traces Showed

[NUMBERS: the two tables from AGENT_LOG.md "Before and after": the fixed test set, and the outside grader]

1. **Every citation was real, and many showed nothing.** `claims_unsupported` was 0 on all five saved runs. Reading them,
   a claim about a request size limit cited the line `@property`. A second model judging claim against quote found about
   half were not fully shown. Asking the writer for better quotes changed nothing measurable; putting the second reader
   in the loop did.
2. **The links pointed to the wrong lines.** A test for a repair hint failed and showed that the check reported where its
   search began, not where the quote was: up to 11 lines early, in every version until then.
3. **A retry could erase good work.** One run's first filing had 8 claims accepted. On the retry the model turned every
   citation into the same commit, and that filing replaced the first.
4. **Lines it had not seen counted as seen.** A live run read two files and filed its brief in the same turn. The reads
   finished first, so the check accepted lines the model never saw before writing.
5. **It only read the tops of files.** 0 of 29 file citations pointed below line 60. An outline tool fixed the depth.
6. **The trace itself was lying.** Tool arguments showed only `[attribution line removed]`: my name remover ran over the
   JSON, and a `"contributor":` key looked like an author line.

## Traces and Screenshots

[SCREENSHOT 1 … 8 with the captions from docs/SENTRY-SCREENSHOTS.md]

## Bonus

- **Conversations:** [SCREENSHOT]
- **A broken tool call:** [SCREENSHOT]
- **Wasted tokens found and cut:** [NUMBERS]

## Credit and honesty

The Jira app and the website existed before the agent; the agent and its tracing are the new work. Built with AI coding
tools (Claude Code wrote most of the code). The model of who wrote what is a heuristic from commit history (Avelino,
Passos, Hora and Valente). The program proves the evidence is real and was read; the second reader is a model judging a model and
can be wrong. Claude Code graded nothing by hand that is reported as a number: the numbers come from the two checks and
from a third model used only for grading.
