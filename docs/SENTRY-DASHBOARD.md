# One dashboard and one monitor for the agent

Both were created in Sentry on 23 December 2026: the dashboard with nine widgets, and the monitor built on spans (see
below). Eight widgets showed data. "Turned away for quota" was empty, because no quota refusal had been sent since the
counter was added.

## Before you start

- Metrics, refusal warnings and the conversation text exist only for runs made by agent **v40** or later, so deploy
  first, then make one or two live runs. Widgets 6 to 9 use spans and also work on older runs.
- Set the dashboard's environment to **production**. The environments are `production` (the live site), `eval` (the test
  set), `development` (other runs from the laptop) and `dev-test` (probes, such as `fault_line.probe`).

## What the agent sends besides the trace

| Signal | Name | Attributes or tags |
| --- | --- | --- |
| Counter | `fault_line.claims` (claims of a finished brief) | `verdict`: `shown`, `partly`, `git_only` (no second reading), `refused` |
| Counter | `fault_line.refusals` (every refusal, including ones put right on a second try) | `reason`, `checker` (`program` or `second reader`), `section` |
| Counter | `fault_line.runs` (every run that was let in) | `outcome`: `ok`, `cached` or the error code (`quota`, `model_unavailable`, `timeout`, `left`, `no_brief`, ...); `kind`: `brief`, `follow_up` |
| Counter | `fault_line.quota_refusals` | `model`, `limit` (`daily_quota`, `rate_limit`), `role` (`writer`, `second_reader`) |
| Warning event | `Claim refused: ...`, one Issue per reason | `refusal`, `checker`, `section`, `repo`, `model`; linked to the check's trace |

Warnings are capped at 4 per run and 20 per hour on one server instance, so **count refusals with the metric, not with
the Issue's event count**.

## Dashboard "Fault Line: evidence quality"

Dashboards, Create Dashboard, Add Widget. Choose the dataset first.

| # | Title | Dataset, type | What to plot | Filter | Group by |
| --- | --- | --- | --- | --- | --- |
| 1 | What happened to the claims | Application Metrics, bar | `fault_line.claims`, sum | | `verdict` |
| 2 | Why claims are refused | Application Metrics, table | `fault_line.refusals`, sum | | `reason`, `checker` |
| 3 | Runs by outcome | Application Metrics, bar over time | `fault_line.runs`, sum | | `outcome` |
| 4 | Turned away for quota | Application Metrics, bar over time | `fault_line.quota_refusals`, sum | | `model`, `limit` |
| 5 | Refusal Issues | Issues, table | title, events, first seen, last seen | `has:refusal` | |
| 6 | Failed model calls | Spans, table | `count(span.duration)` | `gen_ai.operation.type:ai_client has:error.type` | `error.type`, `gen_ai.request.model` |
| 7 | Model latency | Spans, table | `p50(span.duration)`, `p95(span.duration)` | `gen_ai.operation.type:ai_client !has:error.type !has:fault_line.request.cancelled` | `gen_ai.request.model` |
| 8 | Tokens and cache | Spans, table | sum of `gen_ai.usage.input_tokens`, `gen_ai.usage.cache_read.input_tokens`, `gen_ai.usage.output_tokens` | `gen_ai.operation.type:ai_client` | `gen_ai.request.model` |
| 9 | Claims by agent version | Spans, table | sum of `claims_total`, `claims_with_evidence`, `claims_shown`, `claims_partly_shown` | `span.description:"invoke_agent handover-agent"` | `release` |

**Any sum of tokens or cost needs `gen_ai.operation.type:ai_client`.** The `invoke_agent` span carries the run's totals
too, so an unfiltered sum counts every run twice. Its cost is also priced at one model, whichever the run started on.

## The monitor: the free quota ran out

"Daily model quota ran out": project Fault Line, environment `production`, dataset **Spans**, count, filter
`error.type:daily_quota`, interval 1 hour, above 0, priority high, resolves on its own.

It is built on spans and not on `fault_line.quota_refusals`, because Sentry's picker only offers a metric that has
arrived at least once. No separate alert was added: the project's own issue alerts apply to it.

Why this one: a spent quota is what would stop a judge's live run, and nothing else tells you.

It first fired on 23 December (Issue `FAULT-LINE-7`), when testing used up the writing model's requests for the day, and the project's default high-priority alert (email) was triggered.

## After the first live run on v40, check

1. Explore, Metrics: `fault_line.runs` is listed and has `environment:production`.
2. Explore, Agents, Conversations: the run reads as a question and an answer, and a follow-up as a second turn. Two
   known limits: Sentry may show the last `submit_brief` and second reader under the *next* turn, and its scrubbing
   replaces a whole message that contains a word such as "auth" or "secret" with `[Filtered]`. We leave that as it is.
3. The `invoke_agent handover-agent` span has `gen_ai.usage.input_tokens`.
4. Issues, search `has:refusal` (only if a claim was refused): one Issue per reason, and the event opens its trace.
