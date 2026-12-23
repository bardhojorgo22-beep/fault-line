# Backlog, ranked by what helps win

Sentry challenge (due 28 December 08:59 Tirana) and Checkpoint x Lineage (27 December 13:00). Code freeze 26 December 20:00.

**Only if Joani reports that "Download the plan" saves no file** (frozen until the video; a fix for something broken is
allowed): the main page's `download()` in `web/src/main.js` clicks a link that is not in the page and frees it after 1 s.
The agent page's version adds the link to the page and waits 10 s; make them the same. First check Chrome's own settings
and downloads list: the content and filename were right on the live site, and no cause has been reproduced.

## After the free quota resets (09:00 Tirana, 23 December)

In order, from the repository root, after `set -a; . ~/.config/fault-line/agent.env; set +a`:

- `NO_GRADE=1 node scripts/agent-testset.mjs` (the current version on the fixed set; add its row to AGENT_LOG.md).
- `node scripts/agent-save-run.mjs <owner/name>`, one at a time: pallets/click, pallets/flask, psf/requests,
  tornadoweb/tornado, fastify/fastify. A failed run keeps the old file. Check each new one has both follow-ups and no raw
  error text, and read the brief.
- `node scripts/agent-verify-saved.mjs`, then `node scripts/agent-grade.mjs <version>-saved web/public/agent-runs/...`.
- `node scripts/agent-trace-figure.mjs pallets-click figure.svg`, screenshot it to docs/evidence/trace-anatomy.png and
  web/public/; update the trace IDs under "After" in docs/SENTRY-SCREENSHOTS.md and the counts in the post.
- One live run from the browser on the deployed site, then look for "tunnel: forwarded trace" in the Vercel logs.

1. Re-record flask, requests, tornado and fastify with the main model; read every brief. Then regenerate
   docs/evidence/trace-anatomy.png from the new click run and copy it to web/public/ (the agent page shows it).
2. Run the fixed test set on the current version and grade the briefs with the outside grader; add to AGENT_LOG.md and
   the DEV draft.

## From reviewing the live site as a judge (23 December, 05:00)

3. Some "at risk" claims describe history rather than risk ("Colorama is no longer used"). The instruction is now in
   the prompt; check it in the re-recorded briefs and with the outside grader (items 1 and 2).
4. Done: a tiny repository took 46 s and 8 model calls; now 9.6 s and 4 (AGENT_LOG 25).
5. Claims about code often cite only a `def` line, which the second reader rightly marks "partly".
6. The click saved run still shows the provider's raw quota message: fixed by re-recording.
7. Done: an SSH address (`git@github.com:owner/repo.git`) is now accepted.
8. Done in this review: thrown-out reasons written for the agent; "1 files"; no link preview; no cover for the post.

## Second judge's pass (05:20)

- Done: the first screen did not say it is traced with Sentry, or why people are numbers.
- Done: on a phone the steps came after a very long brief, with no way down.
- Done: the download changed backticks in quotes; a very large repository did not say it was partly analysed; span rows
  hid the claim counts until opened.
- Suggest to Joani: set the repository's "Website" field on GitHub to the /agent page (an account setting, not mine).
- Not worth it: keeping scans in memory for follow-ups (the history objects are large, the gain a few seconds).

## Third pass (05:30 to 05:47)

- Done: outline found almost nothing in Java, C# and C; tools run on 12 repositories with no crash (AGENT_LOG 26).
- Done: two raw error codes in the steps; an unchecked sentence under "Who should take over"; a file downloaded whole
  before its size was refused; run buttons that did nothing during a run; progress a screen reader could miss.
- Done: the page claimed name removal without saying what it can miss. Now it says, and it is measured.
- Checked, nothing to fix: text contrast (214 elements), console errors, attribute names against Sentry's current docs.
- Idea, not taken: let the second reader rewrite a "partly" claim down to what its quotes show. It would raise the
  share shown, but nothing would check the rewrite.

## Fourth pass (06:00 to 06:20)

- Done: README run command crashed on a fresh clone; citation links split inside a line number; the second reader did
  not fall back to another model; a silent model was asked twice; a slow run looked hung (seconds shown now).
- Done: DEV draft given its required opening line, a trace ID per finding, a drawn trace, and cut to about 1,750 words.

- Done: tests run on GitHub on every push; the scan shows its phases in the trace; the two counts on the page say what
  they count; the README's two links sit on their own lines.
- Checked, nothing to fix: the main page's video elements, recorded follow-ups, a 390 px screen, what an EU visitor sees.

- Done: looked into the low truck factor (docs/TRUCK-FACTOR-INVESTIGATION.md). After "video done", add one paragraph to
  VALIDATION.md linking it (VALIDATION.md is frozen until then).

## Fifth pass, as a judge (06:50)

- Done: the page claimed a second model for claims the writer had read itself (AGENT_LOG 31).
- The agent's unchecked summary called someone "the most frequent successor" before anyone is chosen: v35 tells the
  writer to say nothing there about who takes over. Check it in the re-recorded briefs.
- "What is at risk" can open with history ("Colorama is no longer used"): see item 3.
- The saved click run shows the provider's raw quota message in its steps: goes with the re-record.
- Not worth it: completing quotes of bare `def` lines (1 of 12 doubted claims in the saved runs quotes one).
- Not worth it: the replay of a saved run takes at most 2.2 s before the brief shows.

- Ready, unmerged: branch `fix/private-name-in-logs` (public scans send the name in the body; 92 tests; tried locally
  with Map it). Merge and deploy after "video done", then re-check Map it on the live site. The same branch keeps keyboard focus on the
  chosen person and fixes "1 files slow down" (93 tests), shortens the input's placeholder and keeps folder names whole on
  a phone.

## Sixth pass, as a judge (07:00 to 07:35)

- Done: Firefox checked at both widths; counted lines above each run's spans; a brief prints as a document; the page's
  list of lessons now has the two the post had and it lacked (the trace itself was wrong; the page overstated its check).
- Done on the branch, for after the video: keyboard focus on the person row, "1 files", placeholder, folder names.
- At 320 px the live main page is 2 px wider than the screen (the plan's owner column). The branch fixes it (checked
  locally at 07:44). `/agent` and the demo fit. The branch has this morning's `main` merged in (as of 07:50) and passes 97 tests.
- Idea for Joani: a "this claim is wrong" button sending Sentry user feedback tied to the trace. Not built: it lets any
  visitor write into the Sentry project.

## After the reviews (09:30)

14. Ready, after the video: the main page is 2 px wider than a 320 px screen. The cause is the plan's "needs an
    owner" labels (not the company chips); fixed on `fix/private-name-in-logs`.
15. Ready, after the video: Markdown escaping in the plan download, and a link to /agent from the main page, on
    `fix/main-page-after-video` (merges cleanly with the branch above). Check the header at 320 px after merging.
16. Done (v39): a slow writing model is asked again after 12 s.
17. The second request fired once in ten runs (the second reader). After some days of runs, look in Sentry for spans
    with `fault_line.request.second`.
18. A network failure comes back in 0.0 s (probably a connection the server had closed) and then waits 1.5 s before
    trying again; it could try again at once.

## Next

9. Link to /agent from the main page: only after the Checkpoint video is recorded.
11. Keyboard and screen reader pass with a real screen reader (only the markup has been checked).

## Needs Joani

- Optional, after both contests: `npm audit --omit=dev` in `app/` reports 12 findings (3 moderate, 9 high) in packages
  the Jira app pulls in indirectly. They date from before this week and the Jira app is not being redeployed now. The
  website and its API report none.

12. Confirm traces, Conversations and dashboards in Sentry's interface and take the screenshots.
13. Age rule (18+), then post the DEV draft in your own words.

## Done

/agent page, saved runs, live deploy, stress tests, second reader, "what the traces showed", follow-up questions, spans
on the page, completed quotes (measured), span waterfall, slow tool fixed, crash found by fuzzing fixed, one trace per request.

## From the judge's-eye review on 23 December, 10:20 (open)

19. Safari and a real phone are untested, on the main page and on /agent.
20. The DEV post is about 2,500 words: cut it when rewriting it in Joani's own words.
21. `fault_line.wait` spans carry the cause only in their name. As an attribute, Sentry could chart waiting by cause.
22. The before/after table has one run of the set per version: too few to call any difference. Run the set again on
    another day.
23. After merging the held branches: check the header with the new link at 320 and 390 px, and every element of the
    video script.
24. Not checked: Sentry's scrubbing may also blank `fault_line.repo` or a conversation title for a repository whose name
    contains 'auth' or 'token' (authlib, for one). Say so if seen; do not reword names to get past it.

