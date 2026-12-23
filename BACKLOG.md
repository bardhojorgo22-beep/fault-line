# Backlog, ranked by what helps win

Sentry challenge (due 28 December 08:59 Tirana) and Checkpoint x Lineage (27 December 13:00). Code freeze 26 December 20:00.

## After the free quota resets (09:00 Tirana, 23 December)

1. Re-record flask, requests, tornado and fastify with the main model; read every brief.
2. Run the fixed test set on the current version and grade the briefs with the outside grader; add to AGENT_LOG.md and
   the DEV draft.

## From reviewing the live site as a judge (23 December, 05:00)

3. Some "at risk" claims describe history rather than risk ("Colorama is no longer used"). Sharpen the instruction and
   measure it with the outside grader before keeping it.
4. A tiny repository takes 8 model calls and 46 s (`712867e21c934409b87d285c2ede97d5`): the model wanders when there is
   almost nothing to read. Offer the few lines up front.
5. Claims about code often cite only a `def` line, which the second reader rightly marks "partly".
6. The click saved run still shows the provider's raw quota message: fixed by re-recording.
7. Judges may paste an SSH address (`git@github.com:owner/repo.git`): it is refused with a clear message.
8. Done in this review: thrown-out reasons written for the agent; "1 files"; no link preview; no cover for the post.

## Next

9. Link to /agent from the main page: only after the Checkpoint video is recorded.
10. A live run repeats the repository scan for each follow-up: keep the scan in memory for a few minutes.
11. Keyboard and screen reader pass with a real screen reader (only the markup has been checked).

## Needs Joani

12. Confirm traces, Conversations and dashboards in Sentry's interface and take the screenshots.
13. Age rule (18+), then post the DEV draft in your own words.

## Done

/agent page, saved runs, live deploy, stress tests, second reader, "what the traces showed", follow-up questions, spans
on the page, completed quotes (measured), span waterfall, slow tool fixed, crash found by fuzzing fixed, one trace per request.
