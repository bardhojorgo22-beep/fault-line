# Backlog, ranked by what helps win

Sentry challenge (due 28 December 08:59 Tirana) and Checkpoint x Lineage (27 December 13:00). Code freeze 26 December 20:00.

## Now (24 December, 14:00)

1. [no quota] Three fresh reviewers are reading the next version (phone visitor, breaker, Sentry judge). Fix what they find.
2. [no quota] Close the earlier breaker's findings that are still open: cut quotes not marked, a name split over lines, a
   finished brief lost when the connection drops, the same line standing in several places.
3. [quota, 25 Dec 09:00] v43 against v40, then v44 on the same repositories the same day, under the committed rules.
4. [quota] `eval/questions.mjs` on v45 (about 16 requests). Keep it only if it meets its pass mark.
5. [quota] Record the five saved runs with the winner; then the pinned page tests, the article's tables and pictures.
6. [no quota] Fewer second filings: 37 of 50 saved runs filed twice (median 5.7 s, a third of the run). In 23 of them the
   second reader had refused nothing, so the check alone caused it; v44 should remove 9 of those. Look at the rest.
7. [no quota] The main page: the demo company first among the examples, and say what to type.
8. [no quota] Assets cached for long (`vercel.json`, now `max-age=0`); very large repositories refused sooner than 26 s.
9. [no quota] The summary, a question's "why" and the successor's reason have no content check.
10. Judge round 4 on the final version, against the same rivals.

## Judge round 1 (23 December): tracing use / clarity of traces / originality, out of 10

| Judge | Fault Line | rival A | rival B | rival C |
|---|---|---|---|---|
| Sentry engineer | 7.5 / 5.5 / 8 | 8.5 / 9 / 7 | 9.5 / 8.5 / 8 | 8 / 8.5 / 9.5 |
| Writing | 7 / 4 / 7.5 | 8.5 / 9 / 7 | 9.5 / 8.5 / 8 | 8 / 8.5 / 9.5 |
| Originality | 7 / 5 / 7 | 8 / 9 / 6 | 10 / 8 / 7 | 7 / 9 / 9 |
| First-time user | 7 / 7 / 8.5 | 8.5 / 9.5 / 7.5 | 9.5 / 9 / 8 | 8 / 9 / 9.5 |
| Phone | 7 / 6 / 8 | 9 / 9 / 7 | 10 / 8 / 7 | 7 / 9 / 9 |
| Security | 7.5 / 6 / 8 | 8.5 / 9 / 7 | 9.5 / 8.5 / 8 | 8 / 8.5 / 9 |
| Accessibility | 7.5 / 6.5 / 8.5 | 8.5 / 9 / 7 | 9.5 / 8.5 / 7.5 | 7.5 / 9 / 9 |
| **Mean** | **7.2 / 5.7 / 7.9** | **8.5 / 9.1 / 6.9** | **9.6 / 8.4 / 7.6** | **7.6 / 8.8 / 9.2** |

Clarity is the widest gap. Rival scores rest mostly on research summaries, not full reads.

## Judge round 2 (23 December, evening): use of tracing / traces explained / originality

| Judge | Fault Line | rival A | rival B | rival C |
|---|---|---|---|---|
| Sentry engineer | 8.5 / 7.5 / 8 (round 1: 7.5 / 5.5 / 8) | 8.5 / 9 / 7.5 | 9.5 / 8.5 / 8 | 8 / 9 / 9.5 |
| First-time visitor | 8 / 8 / 8.5 (7 / 7 / 8.5) | 8.5 / 9 / 7 | 9.5 / 8.5 / 7.5 | 8 / 8.5 / 9.5 |
| Security and accessibility | 9 / 8 / 8.5 | 8.5 / 9 / 7 | 9.5 / 8.5 / 7.5 | 8 / 9 / 9 |

Writing judge: writing 7 (8.5 once its findings are fixed), originality 8. Rival scores rest on summaries or openings.

**Being fixed now:** cut-off text in the waterfall; a footnote that claims too much; rows reading "Claim 3."; the agent's
tornado question, which is backwards; wrong or unclear sentences and unreadable pictures in the post.

**Left after that, by effect on winning:**
1. [B, M, needs quota] 21 of 30 first-week files still say "the brief says nothing about this one". Give the agent the
   program's top-ranked files.
2. [B, S, needs quota] Content-free commit subjects ("fix dev", "fix typing") still serve as evidence.
3. [B, M, needs quota] Questions are not judged; one saved question is backwards.
4. [after grading v41] Re-record the five saved runs.
5. [S] Two refusal-counter tests failed once each under load.
6. [S, low] Fetched history may still unpack to 1.2 GB (`gitclient.js`).
7. [S, optional] No picture of claims compared across releases; a failed model call repeats the user turn in Conversations.

## After the article and page reviews (23 December, night)

Article: use of tracing 7, traces explained 6, originality 8, writing 6; its five changes are made (one story in the first
failure, fewer pictures, shorter evaluation table) and the cover now shows the claim the title names. Agent page: first
impression 7, clarity 7, trace view 7, phone 7; findings 2 to 6 are being fixed, finding 1 (which saved run comes first)
waits for the re-recording.

**Still to do on the article, after the re-recording:** retake `10-click-to-brief`, `19-failed-run` and
`new-15-conversation-turns` in a narrower window (their text is about 6 to 7 px at article width); crop
`new-10-monitor-fired`; redo the saved-run table and the "of 30" counts.

## Judge round 3 (23 December, about 18:45): use of tracing / traces explained / originality

| Judge | Fault Line | rival A | rival B | rival C |
|---|---|---|---|---|
| Sentry engineer | 8 / 7 / 8.5 | 8.5 / 9 / 7 | 9.5 / 8.5 / 8 | 7.5 / 8.5 / 9 |
| Writing | 8 / 7.5 / 8 | 8.5 / 9 / 6.5 | 9 / 8.5 / 8 | 7.5 / 9 / 9 |
| Phone visitor | 7.5 / 7 / 9 | 9 / 9 / 7 | 10 / 8 / 8 | 7 / 9 / 10 |

**Fixed and live the same evening:** commits signed by an AI tool counted as a person's (the demo's successor was one);
a struck claim featured above a brief that keeps the same claim; crowded axis and repository box at 320 px; the article
(result up front, the same claim before and after, a custom metric, broken tool calls and wasted tokens, two counts that
did not add up, a code sample that never ended its span).

**Left, needs model requests (after 09:00 on 24 Dec), in this order:**
1. Grade `feat/substance` (quotes that show more); merge if "fully shown" is not worse.
2. Measure `feat/first-week` (the brief covers the first-week files).
3. Re-record the five saved runs: the tornado run still suggests the AI account, and all five cut the second reader's
   verdicts short ("this recording's copy of the span is cut short"). Then redo the article's saved-run table, the
   tornado figures and the cover.
4. A fourth round of judges.

## Checkpoint review of the main page (23 December, evening): about 73 of 100

**Fixed and live:** import links to same-named files; contradictory numbers in the demo company; plan starting with
release notes; "after the handover" looking like nothing; stalled/slowed undefined; animation playing off screen; the
names switch changing the person; wrong "files left out"; examples hidden on phones; unknown addresses; small items.
**Left:** demo video and Lineage report (not code); a very large repository is refused only after about 26 s; the patch
notes' wording is still technical.

## Ranked

"Checked": also seen by a second judge or by the merge pass (code, saved runs, live page, no model call).
Letters are the work packages below. S, M, L: effort.

1. **[C, M] The post has no Sentry screenshot and would break if pasted.** `[SCREENSHOT n]` and `[LINK]` marks, relative
   image paths, 18 full trace IDs, more than a dozen stories. Open on one failure, tell three under "What went wrong" and
   "How I fixed it", embed cropped images, lead performance with the ten live runs, not the table it says to ignore. Checked.
2. **[A, L] The page does not explain itself or show its trace in 10 seconds.** Sentry is one link; on a phone the steps
   start 7 to 14 screens down; the replay holds the brief back (3.2 s against 1.1 s without it, layout shift 0.67 on an
   emulated Pixel 7). Short pitch, step-by-step trace view on the first screen, no replay on first load. Checked.
3. **[in progress: feat/sentry-signals] Conversation transcripts cannot be read in Sentry** (a wall of JSON, no answer).
4. **[in progress: feat/sentry-signals] Sentry only stores.** Refused claims as grouped Issues, custom metrics (1 of 552
   entries uses them), two "token" attributes dropped on arrival, a request header that can turn tracing off.
5. **[D, M] No dashboard or monitor.** One "evidence quality" dashboard (shown and partly by release, model failures by
   type, p50 and p95) and one monitor on `error.type:daily_quota` in production. Screenshot both; say if it ever fires.
6. **[A, S] The same quote is printed two or three times** (click, tornado, the download). `claim()` and `part()` skip
   `places()`. Dedupe in `check.js` too (B). Checked.
7. **[B, M; A, S now] The demo contradicts the pitch.** flask, the second chip, has 0 of 5 claims fully shown; the five
   runs 17 of 30; "fix dev" and "fix typing" serve as evidence; a bare `def` line counts as shown. Now: move flask back,
   word it "5 in part, 0 in full". Then improve quoting and re-record all five. Checked.
8. **[C and A, S] The best find is buried:** tornado's own comment "I don't really understand why" (`asyncio.py:71`),
   which the agent turned into a question. Lead the post, cover and demo with it. Never say nobody else touched it. Checked.
9. **[A, S] The refusal is off screen.** The default run says "Nothing was thrown out". Show one refused claim with the
   second reader's reason near the figures, and the reason under each "partly" (it is in the `decide` span). Checked.
10. **[in progress: feat/doubts] "Doubts they never closed"**, collected by the program.
11. **[A and B, M] A visitor's own live run has no trace to open**, only an ID. Return the spans with the result. Checked.
12. **[C, S] Cover and social card show a claim its quote does not** ("observed primarily in CI environments"). Checked.
13. **[C and A, S] Statements a judge can fault.** Checked.
    - "Spans Sentry received" are the spans sent (page, post, README).
    - "46.1 s became 9.6 s" is mostly one 30 s silent call. "$2.15" where the screenshot reads $2.17.
    - Prior work: say the first commit is 11 December and the agent starts on 23 December.
    - AI note is thin; first-person lines need the author's confirmation.
    - "A quarter of a run" is 21%. "25 to 30 of 30" are verdicts on 10 claims. "So it asks fewer times": 16 calls, then 17.
    - 3.6 Flash "never used by the agent to judge": it is a writer fallback, so it can be.
    - The wrong-line links were found by a test, not a trace. The screenshot guide calls a v38 trace the current one.
14. **[B, M] The brief ignores the riskiest files:** 21 of 30 first-week "Read" files "say nothing". Rank before the run
    and give the agent the top files. Checked.
15. **[in progress: fix/security] The security judge's findings.** Details stay out of this public file until deployed.
16. **[B, M] Weak questions and restated code** ("How does generator re-entry safety perform reliably..."). Let the second
    reader drop questions that the quoted lines answer. Checked.
17. **[A, S] Page and phone defects.** Checked.
    - The second follow-up answer lands off screen. The trace picture (1650 px) is shown 286 to 377 px wide.
    - Fast tools read "0 ms"; "at_risk:" leaks into a reason; "...and the second reader 0, which took..." reads as a bug.
    - Changing `#slug` does nothing; print keeps "replay faster"; the placeholder is cut.
    - Inputs are 15.2 px, so iOS may zoom (not tried on a device).
18. **[in progress: fix/a11y] The accessibility judge's findings.**
19. **[C, M] README has no architecture diagram**, and nothing at the top says which part is the Sentry entry. Also write
    `docs/PLAIN-EXPLAINER.md`. Checked.
20. **[A and B, S] "Only author" seems to contradict itself** (others changed 31 of the 42). Show the definition; stop the
    model writing "solely authored". Checked.
21. **[with sentry-signals, same files, S] Weak error events** (no source lines, no grouping rule, a visitor leaving counts
    as an error); the root span keeps the first model after a switch; tool definitions lack parameters. Checked in code.
22. **[B, M] Tokens and latency, measured with the evaluation:** one live run used 62,626 tokens on 44 files (one run); a
    network failure waits 1.5 s before retrying; 3.6 Flash was slow (Sentry judge, not re-checked).
23. **[eval, S] Protect the live quota:** the Sentry judge counted 13 daily-quota failures in production in 24 hours (not
    re-checked). Cap batches.

Items 3, 5, 23 and the Sentry-side part of 4 rest on the Sentry judge's reading of Sentry; the merge pass did not open it.

## Work packages (separate files, so they can run in parallel)

- **A. /agent page** (`web/agent.html`, `web/src/agent*`, `week.js`, `agent-runs/index.json`): 2, 6, 7, 8, 9, 11, 13, 17,
  20. Start after fix/a11y and feat/doubts are merged.
- **B. Agent substance** (`api/_lib/agent/`, `api/agent.js`, saved runs): 6, 7, 11, 14, 16, 20, 22. Start after
  sentry-signals, security and doubts are merged; tune on the development set only; re-record last.
- **C. Writing** (`docs/`, `README.md`, cover and `agent-og.png`): 1, 8, 12, 13, 19. Can start now.
- **D. Sentry interface** (no code): 5, and the screenshots for C. After sentry-signals is deployed.
- **E. Rest:** long cache for `/assets/*` in `vercel.json` (now `max-age=0`); `STATUS.md` still says two branches wait,
  but both are merged and the live main page links to /agent.

Keep as they are: the handover framing, both checks with visible refusals, saved runs that need no quota, the
accepted-but-never-stored story, and the one trace from click to brief.

## Still open from before

- Never tried: a real phone, Safari itself, a real screen reader.
- Not checked: Sentry's scrubbing may blank `fault_line.repo` for a repository with "auth" or "token" in its name.
- Look in Sentry for `fault_line.request.second` after some days; check re-recorded briefs for history told as risk.
- "Download the plan" saving no file was never reproduced: fix only if it is reported.
- After its freeze, one paragraph in `VALIDATION.md` linking `docs/TRUCK-FACTOR-INVESTIGATION.md`.

## Needs Joani

- Post the DEV draft in your own words; check the screenshots in Sentry.
- After both contests: `npm audit` findings in `app/`.

## Done before round 1

/agent page, saved runs, live deploy, second reader, follow-ups, spans on the page, risk ranking and first week, one trace
from click to brief, slow-tool and silent-model fixes, wait reasons as span attributes, private names out of logs.

## 24 December, night (on `cloud/polish`)

Done: `/agent` first screen redesigned, eight proven bugs fixed, explainer rewritten, article plainer.

1. Done 24 December: both measured and merged (`AGENT_LOG.md` §44). Still open: small setup scripts in the first-week
   list draw claims that cannot be quoted, and a quote that ends on an open bracket is not completed (2 of 56).
2. Done 24 December: `cloud/polish` with agent v40 deployed, after v42 failed the gate (`AGENT_LOG.md` §45).
3. [needs quota] Re-record the five saved runs, then redo the article's saved-run table, the "of 30" counts and the
   explainer's psf/requests figures.
4. [S] Retake the four narrow or uncropped article screenshots listed above.
5. [after 3 and 4] Judge round 4.
6. Done 24 December: v41 alone beats v40 on new repositories (`AGENT_LOG.md` §46). Built on `next/live`; waits for a yes.
6b. [quota, after 09:00 on 25 Dec] `next/v43`: write the rule, compare with v40 on five new repositories, record the five
   saved runs again, update the pinned page tests and the article's numbers on that branch, then ask Joani.
7. [needs quota, M] Find why v42's claims are weaker: compare the refused claims of its development runs, not the
   held-out ones.
8. [S] Record the five saved runs again with v40 on a branch, so the tornado run no longer suggests an AI as successor.
   Putting them live needs Joani's yes.
9. [S, no quota] Retake the narrow article screenshots in Sentry (`10-click-to-brief`, `19-failed-run`,
   `new-15-conversation-turns`) and crop `new-10-monitor-fired`.
10. Done: `fix/unpack-cap` has been in `main` and live since 23 December; the older note saying otherwise was stale.
11. Done 24 December, by reading the code: endpoint, tunnel and the Markdown export; no real hole found.

