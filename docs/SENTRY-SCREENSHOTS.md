# Sentry screenshots to take, with captions

In your Sentry project, set the date range to "last 14 days" and the environment to **All** (runs from the laptop are
`development` or `eval`, runs from the website are `production`). View names are as Sentry's docs give them; if a menu differs,
search for the trace ID instead: **Explore → Traces**, then search `trace:<id>`. If that finds nothing, open any trace
and replace the ID in the browser's address with the one you want.

The exact query syntax for your own numbers is not spelled out in Sentry's docs, so steps 12 and 18 say what to pick
rather than what to type. Sentry's agent pages are under **Explore → Agents** (tabs: Conversations, Traces, LLM Calls).

Captions are drafts. Change them if the screenshot shows something else. Claude has seen numbers 1, 2, 7, 8, 10 to 13 and 18 to 21 in Sentry;
the others not yet. Set the time range to 7D or more. Website runs before 09:53 on 23 December have no click span (AGENT_LOG 37).

If a view shows a dollar cost, Sentry has calculated it from the models' list prices. The key is on the free tier with no
billing, so nothing was charged: say so under any screenshot that shows a cost.

**If you only take seven, take 1, 2, 7, 8, 10, 11 and 13.** Claude took these seven on 23 December and sent them to you
(copies on the laptop in `C:\Users\HP\Pictures\fault-line-sentry`), then 18 (two images), 19, 20 and 21.

**New on 24 December, and now the first picture of the article:** `new-17-filed-11-checked-4.png` and
`new-18-all-green.jpg`, both from trace `834a202fb6ea4a85821bc2f26f174117` (spf13/cobra, v41). The first `submit_brief` span,
its input folded so that the field names show, and the attributes of the `verify citations` span under it (type `claim` in
the attribute search). *"Eleven items filed, four checked, every span green."* Still to take: the same two spans in a version 44
run whose check says `fault_line.verify.fields_put_right`, if a real run has one.

## Before

1. **The first version's trace.** Trace `630e95c66b554b7baac01252d51fb96d` (click, v1), the whole waterfall.
   *"v1, one run: model calls, tool calls, and a check that rejected 6 of 8 claims."*
2. **The check span, before.** Same trace, the first `verify citations` span, its attributes.
   *"claims_total 8, claims_with_evidence 2, claims_unsupported 6."*
3. **Waiting on the free tier.** Trace `d12146de700f45559a608c5e70ea4ef8` (cobra, v1), the `wait:` span.
   *"19 of 33 seconds was the rate limit, not the model. A span for every wait makes that visible."*
4. **It only read the tops of files.** Trace `9c602a5911a94d9aa6203ecb0a105786` (the very first run), a `read_file`
   span with its result. *"Every read returned lines 1 to 50, so the briefs quoted imports."*
5. **One slow tool.** Trace `b7035301fafe436fa37227edbd1e871d` (express), the `execute_tool caveats` span.
   *"Over a fifth of the run was one tool fetching files one at a time."*

## After

6. **The current agent's trace.** Trace `77a2c0893875457ea827ad9463b2a7f7` (requests, v38), the whole waterfall.
   *"Facts are fetched before the first model call, a program checks every citation and a second agent reads every
   claim. One model call failed and was tried again."*
7. **The check span, after.** Trace `93d0e6108cb146febea8a05c4efc5c6f` (markupsafe, from the website), the first
   `verify citations` span, its attributes (type `claim` in the attribute search). Seen: 9 claims, 7 backed, 2 refused,
   one of the nine blanked by Sentry's scrubbing.
   *"claims_total, claims_with_evidence and claims_unsupported, and one attribute per claim with what backs it."*
8. **The second reader.** Same trace, the first `decide` span under `invoke_agent support-judge`, its input and output.
   *"A second agent reads each claim beside its quotes: one question per claim in, one verdict per question out."*
9. **The slow tool, fixed.** The `execute_tool caveats` span of the same trace (0.6 s here; or compare by release,
   number 12). *"The same tool, its files fetched together."*
10. **One trace from the click.** Trace `bd9648e038f14c24835bedb01eb813d4` (live, from the website, pallets/markupsafe): `Investigate a
    handover` (`ui.action.click`), `POST /api/agent`, the scan and the agent.
    *"From the button to the brief in one trace, across browser and server."*
11. **Conversations.** Explore → Agents → Conversations, the conversation holding the trace in number 10 and the
    follow-up `ce50d8129cfb45ec8a8c3d19e43ccab1`.
    *"Two turns, two traces, one conversation: the brief and the question asked about it."*
12. **Versions side by side.** [Open this view](https://joani.sentry.io/explore/traces/?project=4512648261861456&statsPeriod=7d&query=span.description%3A%22verify%20citations%22&mode=aggregate&aggregateField=%7B%22groupBy%22%3A%22release%22%7D&aggregateField=%7B%22yAxes%22%3A%5B%22avg%28tags%5Bclaims_unsupported%2Cnumber%5D%29%22%5D%7D)
    (checked at 10:07 on 23 December), then scroll down to the table. Over 24 hours it showed 2.2 refused claims per
    check on `v1` and 0.39 on `v39`. The runs cover different repositories and the check's rules changed between
    versions, so do not call it a controlled comparison.
    *"Refused claims per check, by version of the agent."*
13. **Agents view.** Explore → Agents: the three charts at the top.
    *"Estimated cost at list prices (nothing billed on the free tier), agent runs and tool calls."*

## Things that went wrong, each visible in a trace

14. **A model failure, survived.** Trace `947ea46d2e6d490eac4668a5b60ae484`: the failed `chat` span (503, "high
    demand"), the wait, the retry. *"The free tier said no. The trace shows the retry and what it cost."*
15. **A rejected claim.** Trace `5e71397e682d4ea996b58026bb986397` (click, v6): the `submit_brief` span in error.
    *"It quoted a line it had only seen in an outline. The check refused it."*
16. **A second attempt that erased the first.** Trace `10b35e2fa9014c15a176457fd676e507`, both `submit_brief` spans.
    *"Eight claims passed, then the retry replaced them all. A retry can now only add."*
17. **A question with no quote.** Trace `fab357ecf6c44129adc4871ebfb00722`, its `verify citations` spans.
    *"Asked what changed recently: seven claims, none passed. That question was removed."*
18. **Searching an almost empty repository.** Traces `712867e21c934409b87d285c2ede97d5` and
    `df74c1875d59494b9938d1d6150c75f0` side by side. *"Two lines of code: eight model calls before, four after."*
19. **A run that failed for real.** Issues: the error for pallets/markupsafe on 23 December, then its trace
    `a3bdb31151dc4208ace9203d4f11534d`. *"The free tier at its worst: out of quota, silent for 30 s twice, overloaded.
    The error leads to the trace that says why, and that is why a silent model is no longer asked twice."*
20. **A slow answer, asked twice.** Trace `535123d97e2f4d4eb6e61073bb882e61` (commander.js), the two `decide` spans
    under `invoke_agent support-judge`. *"No answer after 6 s, so the same request went again and was answered in
    1.5 s. The first is marked as dropped, not as failed."*
21. **A tool call with the wrong label.** Trace `cc069865943f46f9ba81730bcf104eb7`, the first `submit_brief` span: its
    input, `citations` opened. *"A quoted line arrived labelled \"authorship\". The check refused a correct quote until it
    read these as quotes."*

