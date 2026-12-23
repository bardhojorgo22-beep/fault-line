<!-- DRAFT for Joani. Nothing is posted by Claude. Tags: devchallenge, sentrychallenge. Fill the [SCREENSHOT n] marks from
docs/SENTRY-SCREENSHOTS.md, check every sentence, and rewrite anything that does not sound like you. -->

# What leaves with them? A handover agent that has to prove every line

## What I Built

When one person leaves a project, the code stays and the reasons go. **Fault Line** already maps which files only one
person has really written. For this challenge I added an agent that writes the handover: pick a public repository and
a contributor, and it reads the files only they wrote, their history, what imports them and who else has touched them,
then writes what is at risk, what the code does, what to ask before they go, and who could take over.

The rule it lives by: **every claim cites a file or a commit, and a program checks each citation** before you see it.
The file must have been read and the quote must be in it word for word; the commit must exist and have been retrieved;
a successor must be an active person who changed a cited file. What fails goes back once, then gets thrown out, and the
page shows what was thrown out.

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
- `gen_ai.conversation.id` on every AI span for Conversations, and the agent's version as the **release**, so one
  query compares versions

Two choices that mattered on a serverless host: flush before ending the response, and send the browser's span through
a small tunnel on my own domain, so the Content-Security-Policy stays `default-src 'self'` and the DSN stays on the
server.

## What the Traces Showed

[NUMBERS: the before/after table from AGENT_LOG.md, and three or four of these stories, in your words]

1. **The trace itself was lying.** Tool arguments showed only `[attribution line removed]`: my name remover ran over
   the JSON, and a `"contributor":` key looked like an author line.
2. **True quotes were being rejected.** The rejected quotes on the check span held a literal `\n`: file contents
   reached the model as JSON, and it copied the escapes.
3. **It only read the tops of files.** 0 of 29 file citations pointed below line 60. An outline tool fixed the depth.
4. **The successor was guesswork** until the tool result carried who had really changed the files.
5. **A fix that made things worse.** The version that fixed the successor raised unsupported claims; the check span's
   reasons showed why within one run.

## Traces and Screenshots

[SCREENSHOT 1 … 8 with the captions from docs/SENTRY-SCREENSHOTS.md]

## Bonus

- **Conversations:** [SCREENSHOT]
- **A broken tool call:** [SCREENSHOT]
- **Wasted tokens found and cut:** [NUMBERS]

## Credit and honesty

The Jira app and the website existed before the agent; the agent and its tracing are the new work. Built with AI coding
tools (Claude Code wrote most of the code). The model of who wrote what is a heuristic from commit history (Avelino,
Passos, Hora and Valente). The check proves evidence is real, not that the conclusion follows from it.
