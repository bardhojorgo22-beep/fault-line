# Sentry screenshots to take, with captions

In your Sentry project, set the date range to "last 14 days" and the environment to **All** (runs from the laptop are
`development`, runs from the website are `production`). View names are as Sentry's docs give them; if a menu differs,
search for the trace ID instead: **Explore → Traces**, then paste `trace:<id>`.

Captions are drafts. Change them if the screenshot shows something else.

## Before

1. **The first version's trace.** Explore → Traces → `630e95c66b554b7baac01252d51fb96d` (click, v1), whole waterfall.
   *"v1, one run: the model calls, the tool calls, and the check that rejected 6 of 8 claims."*
2. **The check span, before.** Same trace, select the first `verify citations` span, show its attributes.
   *"claims_total 8, claims_unsupported 6: each rejection says why."*
3. **Waiting on the free tier.** Trace `d12146de700f45559a608c5e70ea4ef8` (cobra, v1), the `wait:` span.
   *"19 of 33 seconds was the rate limit, not the model. A span for every wait makes that visible."*
4. **It only read the tops of files.** Trace `9c602a5911a94d9aa6203ecb0a105786` (the very first run), a `read_file` span
   with its arguments and result. *"Every read returned lines 1 to 50. The briefs quoted imports."*

## After

5. **The same repository now.** Explore → Traces → the v10 click run in `docs/agent-evals/v10.json`, whole waterfall.
   *"Three facts are fetched before the first model call, so the model asks for less and reads the right lines."*
6. **The check span, after.** Same trace, `verify citations` attributes.
   *"claims_total and claims_unsupported, with claims_detail showing what backs each claim."*
7. **Versions side by side.** Explore → Traces, query `span.description:"verify citations"`, visualise
   `avg(claims_unsupported)` and `count()`, group by `release`.
   *"One query over every run: unsupported claims by agent version, including the versions that made it worse."*

## The rest

8. **One trace from the click.** A live run from the website: the trace starting with `Investigate a handover`
   (`ui.action.click`), then `POST /api/agent`, the scan and the agent. *"From the button to the brief in one trace."*
9. **Conversations.** Explore → Agents → Conversations, open a run. *"The run as a transcript: the task, each tool call
   and its result, the brief."*
10. **Agents dashboard.** Dashboards, filter "agents": Overview, then Tools. *"Model calls, tokens, latency and tool
    errors across all runs."*
11. **A model failure, survived.** Trace `947ea46d2e6d490eac4668a5b60ae484`: the failed `chat` span (503, "high
    demand"), the wait, the retry. *"The free tier said no. The trace shows the retry, and what it cost."*
12. **A rejected claim.** Trace `5e71397e682d4ea996b58026bb986397` (click, v6): the `submit_brief` span in error and the
    `verify citations` reasons. *"It quoted a line it had only seen in an outline. The check refused it."*

13. **The second reader.** Trace `b7035301fafe436fa37227edbd1e871d` (express), the `invoke_agent support-judge` span.
    *"A second agent reads each claim beside its quotes. Its own span, with claims_shown and claims_not_shown."*
14. **One slow tool.** Same trace, the `execute_tool caveats` span (2.1 s of 9.9 s). Then the same span in a v22 run.
    *"A quarter of the run was one tool fetching files one at a time. Now they are fetched together."*
15. **A second attempt that erased the first.** Trace `10b35e2fa9014c15a176457fd676e507`, both `submit_brief` spans.
    *"Eight claims passed, then the retry replaced them all. A retry can now only add."*

For the post, 1, 5, 7, 8 and 9 carry the story if you only take five.
