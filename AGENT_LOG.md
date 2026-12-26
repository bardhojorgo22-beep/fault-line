# Agent log

Real problems met while building the handover agent: what was seen, what changed, and the numbers before and after.
Nothing here was staged. Trace IDs are Sentry trace IDs.

**If you read six entries:** [3](#3-the-trace-itself-was-broken-arguments-recorded-as-attribution-line-removed) the trace
itself was wrong; [12](#12-every-citation-was-real-about-half-did-not-show-their-claim) every citation was
real and about half did not show their claim; [14](#14-v12-the-second-reader-goes-into-the-loop) the second reader goes
into the loop; [19](#19-v20-lines-the-model-had-not-seen-counted-as-seen) lines the model had not seen counted as seen;
[20](#20-v22-one-tool-was-a-quarter-of-a-run) one tool was a quarter of a run;
[25](#25-v26-a-tiny-repository-sent-the-agent-searching) a tiny repository, 46.1 s down to 9.6 s. Every version's numbers
are under [Before and after](#before-and-after).

## 23 December, before any tracing: what the free tier really does

Probed with single requests (not traced, so no trace IDs):

| What happened | Measured |
|---|---|
| `gemini-3.8-flash`, the newest Flash model: HTTP 503 "high demand", twice | second answer after 84.9 s, `retry-after: 30` |
| `gemini-3.6-flash`: works, but one tool round trip was slow | turns took 10.7 s and 64.4 s |
| `gemini-3.5-flash-lite` | turns took 0.7 s and 0.6 s |

Free-tier limits, read from AI Studio's rate-limit page for this project: 3.5 Flash-Lite 15 requests a minute and 500 a
day; 3.8 Flash and 3.6 Flash 5 a minute and **20 a day**. One run needs about five requests, so a Flash model would
allow about four runs a day.

**Decision:** Flash-Lite first, then 3.1 Flash-Lite, then 3.6 Flash; 30 s per call, one retry on 503 or timeout, and a
wait that is itself a span.

## 1. First traced run: the trace was fine, the brief was not

`pallets/click`, Contributor 1. Trace `9c602a5911a94d9aa6203ecb0a105786`.

18,982 ms, 5 `gen_ai.chat` spans (4,181 / 1,537 / 818 / 5,810 / 5,596 ms), 11 tool calls, 28,298 input and 4,614
output tokens. The first `submit_brief` span ended in error (`citation_rejected`, 1 of 12 claims), the second passed.

What the trace and output showed:

- **It only read the tops of files.** Every `read_file` span returned lines 1-50 (of 93, 620, 783 and 1,409). Claims
  quoted imports, comments at the top and bare signatures, and said little more than the file names do.
- **It gave up on a successor.** The `verify citations` span's reasons: the suggested successor "cites nothing" and
  "none of the cited files shows that Contributor 3 has worked on them". On the retry the model dropped the successor
  instead of fixing the evidence.
- **The name remover damaged text.** One claim read "exposes … as the [person] API". A contributor's email address
  begins with the word "public", so "public" was treated as their handle.

## 2. The fixed test set, and the baseline (v1)

Three well-known public repositories at fixed commits, Contributor 1 in each:
`pallets/click@656c391`, `expressjs/express@43fca52`, `spf13/cobra@7e34714`. Run with
`node scripts/agent-testset.mjs`; raw rows in `docs/agent-evals/`.

**Order of events, so the table is read correctly.** Before the set existed I had already run `pallets/click` twice:
the first traced run above, and one exploratory run with all three fixes at once (trace
`5339271139644f2dbfa02e09f8030154`: 21,780 tokens in, 24.2 s, 8 of 8 claims held, a successor named). I then took
the fixes out again. The baseline below runs on the **first version's behaviour** (commit `844fafd` adds only
measurement), and each fix goes back in one at a time.

**What "unsupported" means:** a claim with at least one citation the checker could not confirm (no such file or
commit, never retrieved, quote not there, inactive successor, or no citation at all). Every other claim is backed by
git data. On the `verify citations` span: `claims_total`, `claims_with_evidence`, `claims_unsupported`, and
`claims_detail` (each claim with what backs it, or why nothing does). One run per repository per version, so small
differences are noise.

| v1 baseline | click | express | cobra |
|---|---|---|---|
| Input tokens | 19,072 | 34,301 | 24,148 |
| Output tokens | 1,494 | 1,945 | 1,946 |
| Agent latency (of which waiting for the free-tier limit) | 7.2 s (0) | 13.8 s (0) | 33.5 s (19.4 s) |
| Model calls / tool calls | 4 / 8 | 7 / 12 | 5 / 10 |
| Unsupported claims, first submission | **6 of 8** | **4 of 9** | 1 of 10 |
| Unsupported after the retry (left out) | **5 of 7** | 0 of 8 | 0 of 9 |
| Successor named | none | none | none |
| Trace ID | `630e95c66b554b7baac01252d51fb96d` | `d59d7dab61b34eaeab3f0450a95153cb` | `d12146de700f45559a608c5e70ea4ef8` |

## 3. The trace itself was broken: arguments recorded as "[attribution line removed]"

Reading the `submit_brief` spans from the second diagnostic run, `gen_ai.tool.call.arguments` held only that phrase.
The name remover ran over the whole JSON of a call, and any call with a `"contributor":` key looked like an
attribution line in a source file. It now cleans the strings inside the object. Nothing the model sees changed, so no
test run; the arguments are readable in every trace from `947ea46d2e6d490eac4668a5b60ae484` on.

## 4. v2: questions thrown away as "empty"

Trace `74a4fd78bf35435f8e7090a900c15da3`: all three questions rejected with "the claim is empty". The arguments were
unreadable (problem 3), so what the model had sent could not be recovered. The checker now takes the sentence from a
sibling field, counts when it does (`fault_line.verify.renamed_fields`), and otherwise names the field to use. In the
test runs since, that count has been 0: the failure has not come back, so whether the fallback cures it is untested.

## 5. v3: the successor was named without evidence, or was inactive

All the first-try failures left in v2 were the successor: "it cites nothing", "none of the cited files shows that
Contributor N has worked on them", and once "Contributor 2 is inactive". The tool schema did not require citations for
it, and the model had to guess who else had touched the files. v3 adds `successor_candidates` (from git history, run
before the first turn) and requires citations. A successor was then named in 3 of 3 repositories (v1: 0 of 3).

**It also got worse elsewhere.** v3 and v4 had more unsupported claims than v2. The reasons on the check spans showed
the model citing the HEAD commit, whose id was in my first message although the agent never retrieved it, and putting
file text into commit citations. v4 removed the id and explained the difference.

## 6. v5: true quotes rejected because the model was quoting JSON escapes

v4's rejected quotes held a literal `\n` and `\"`. Tool results reached the model as a JSON string, so it saw file
contents escaped and copied them that way; the lines were in the file, and the check could not find them. File text is
now sent as text, and the checker also tries the unescaped form. Unsupported claims on the first try went from 8 of 32
(v4) to 0 of 30.

## 7. v6: it only read the tops of files

Measured on v5: 381 lines of code seen across the three repositories, and **0 of 29** file citations below line 60.
Added an `outline` tool (definitions and warning comments with line numbers), a minimum read of 80 lines, and a prompt
asking for behaviour rather than signatures. v6: 554 lines, 17 of 21 file citations below line 60. The cost was 5 of 29
claims unsupported on the first try; one of them quoted lines the agent had only seen in an outline, which the check
was right to reject.

## 8. v7: missing citation types, long quotes, and an ordinary word erased

From the v6 run: citations with every field but `type`, and quotes spanning more than the 6-line matching window. The
type is now inferred (and checked as strictly), and the window is 12 lines. Also fixed here: a contributor whose email
begins `public@` had made the name remover replace the word "public" in the first brief.

## 9. v8: the briefs passed the check and still said little

Reading the five saved v7 runs: 4 of 40 citations pointed at anything that said *why* (a comment or a commit), and
click's two "at risk" items were "Contributor 1 is the primary author of …", resting on authorship alone. Both were
true and checkable, and useless to a successor. v8 adds `caveats`, run before the first turn: the explanatory and
warning comments, and the fix and revert commits, in the files only that person wrote. An "at risk" claim resting on
authorship alone is now rejected. On the test set all three first submissions held (8, 8 and 7 claims) with 9 citations
giving a reason. click's brief now says why detached streams are unwrapped and why a missing encoding is treated as
ASCII; cobra's names a lint check disabled for Go 1.15 build tags. The briefs are short (798 to 1,236 output tokens).

The check does not measure usefulness, so this one came from reading the output.

## 10. v9: 8 of 8 verified, and nothing about the code cited the code

The saved v8 run on `pallets/flask` (trace `dd21649302fb4ba3a8e4e00e3f0e9139`) passed the check completely. Reading it,
all three "what the code does" claims rested only on "Contributor 1 has changed this file". True, checkable, and no
evidence at all for what the file does. My checker was asking "is this citation real?" and not "can this kind of
citation support this kind of claim?". Authorship now supports only the successor.

## 11. v10: a signature spread over lines, quoted on one

click, v9 (trace `627385a3d4ab40e990a1f67ef7284b54`): the quote `def echo(message: …` was refused twice. The source
spreads the signature over several lines; the model quoted it on one, so the spaces inside the brackets differed.
Spacing and a trailing comma just inside brackets no longer count; the text still has to match.

v10's own refusals were right: a comment the model had reworded, and a quote too short to check.

## 12. Every citation was real. About half did not show their claim

Reading the five saved briefs as a visitor would: flask's claim about `max_content_length` had one citation, the line
`@property`. Real, read, and no evidence of anything. The check passed it, and `claims_unsupported` was 0.

Measured by having a second model read each claim beside its quotes (saved v9 briefs, 35 claims and questions):
`gemini-3.1-flash-lite` called 12 shown, 8 partly, 15 not; `gemini-3.6-flash` called 16 shown, 14 partly, 5 not. They
disagree on where "partly" ends, not on the pattern: signatures and decorators offered as proof of behaviour.
`gemini-3.6-flash` is from here on the outside grader and is never used by the agent to judge.

## 13. v11: asking for better quotes did nothing measurable

A rule in the prompt, with an example. On the test set the outside grader found 10 shown, 11 partly, 4 not of 25.
(Different briefs from the 35 above, so only a rough comparison.) Telling was not enough.

## 14. v12: the second reader goes into the loop

`invoke_agent support-judge` inside the run, its own `gen_ai.chat` span and `claims_shown` / `claims_not_shown`. A
claim its quotes do not show is sent back with the reason, once, then left out. Test set: 0 not shown (10 shown, 7
partly of 17), and two costs the traces showed at once: fewer claims survived (click's brief was left with four), and
input tokens rose by about half. It judged questions as if their quotes had to answer them.

## 15. v13 and v14: a repair hint that exposed an old bug

v13 hands the model the code under a weak quote. The test written for it failed: the code handed back was from the
wrong place. **The check had been reporting the first line of its search window, not the line the quote is on**, so
citation links in every version up to v13 pointed as much as 11 lines early, on the saved briefs too (click showed two
different quotes "at line 260", which was only where that read began). v14 fixes it, with a test.

## 16. v15: a line cut without saying so

Two refused quotes from `active_help.md` ran past the 200 characters of a 412-character line that the agent had been
shown. The refusal was right; the cut was the problem. Lines are now shown to 400 characters, and the second reader no
longer judges questions, which assert nothing.

## 17. v16: the second filing replaced the first

v15 on click (trace `10b35e2fa9014c15a176457fd676e507`): first filing, 8 of 9 claims accepted and one refused. On the
retry the model turned every citation into the same commit, and that filing replaced the first: 8 of 9 gone. This had
been possible since v1. Now what passed is kept, only replacements are asked for, and a second filing can only add.

## 18. v17 and v18: thin briefs

With claims being refused honestly, flask's brief came down to "what is at risk: nothing". Three separate causes in the
steps: the second reader refused quoted statements that do show part of a claim; a retry only repaired refusals, so a
thin filing stayed thin; and the writer cited `app.py` without ever opening it, while the retry could not read. Also
the successor was often lost because the authorship citation left out the name the answer itself gave.

## 19. v20: lines the model had not seen counted as seen

A live run on the deployed site (trace `814a626ac8a64236aa3a8e09200cf366`): one turn asked for `read_file`,
`read_file` and `submit_brief` together. The reads finished before the check ran, so a brief written without those
lines could cite them and pass. The brief is now checked first, against what had been read when it was written.

## 20. v22: one tool was a quarter of a run

In the saved v17 runs, `execute_tool caveats` took 2,147 of express's 9,915 ms (trace
`b7035301fafe436fa37227edbd1e871d`) and 1,397 of requests' 5,748 ms (trace `48abff0afa43436f85c51dc98b5d5fbd`), all of
it before the first model call. It fetched up to eight files from GitHub one after another. It now fetches them together.

The tool alone, timed without the model, on the first read after GitHub's five-minute cache had run out, in ms:

| Repository | Before, first sample | Before, second sample | After |
|---|---|---|---|
| pallets/click | 1,940 | 2,202 | 665 |
| expressjs/express | 424 | 531 | 395 |
| psf/requests | 1,410 | 1,414 | 391 |
| pallets/flask | 1,969 | 1,920 | 565 |
| gin-gonic/gin | 2,234 | 1,893 | 295 |

What the tool returned was identical on all five. These are timings from this laptop, not from traces; the traced runs
show what it is worth in a whole run.

## 21. v23: follow-up questions, chosen by what got through the checks

A brief can now be asked one of a few fixed questions, as further turns of the same conversation. Fixed, so that no
typed text reaches the model or Sentry. Real runs, one each, claims kept of claims filed:

| Question | Kept | Trace |
|---|---|---|
| What breaks first if someone changes this code, and which files lean on it? | 1 of 4 | `6c1c98bc045e479ab3b9597fac1210ab` |
| Which obvious-looking change would be a mistake? | 0 of 2 | `127fd77890a54f79a148b0150e1829ef` |
| Which places should a new owner read first? | 1 of 4 | `326bffbead604b51bcf11d1d7b67a383` |
| What was being changed most recently? | 0 of 7 | `fab357ecf6c44129adc4871ebfb00722` |
| What has had to be put right before? | 3 of 3 | `b1aa18793fad42bebfde30da3c891f1c` |
| What do their comments say to be careful about? | 3 of 3 | `e4d16731395d4833a2d0e09a476ce788` |

The second reader was right to refuse the failures: they rested on a `def` line or a class name. The two questions that
stayed are those whose answers are written down in the repository.

## 22. v23: quoted lines labelled "authorship"

The arguments on a `submit_brief` span (trace `cc069865943f46f9ba81730bcf104eb7`) showed correct quotes filed as
`"type": "authorship"`, which the check refuses as saying nothing about the code. A citation that carries a quote is now
checked as a quote, the stricter test. The successor's citations are unchanged.

## 23. One browser trace for the whole visit

A live follow-up on the deployed site showed the same trace ID as its brief (`db736b4f635e41238d47a31e4769aefd`): the
browser SDK keeps one trace for as long as the page is open, so every investigation piled into it. Each request now
starts its own, and the conversation ID ties the turns together. Afterwards: brief `636e9098f60f48c98e90de6a71e051b6`,
follow-up `bb553c4a218343849110de341a758b96`.

## 24. v24: the second reader's "partly" was mostly our quoting

Reading the "partly" verdicts in the saved runs (for example flask, trace `4d115dd2228444b8891c6036189977e8`): most
quotes were the first line of a comment, cut mid-sentence ("Don't pass SERVER_NAME, otherwise it's used and the
actual"). The `caveats` tool shows three lines of each comment; the writer quoted one. The check now finishes a cut
sentence from the following lines, only lines the agent was shown, never code.

Controlled comparison outside the agent, so that the writer's run-to-run variation plays no part: the 10 claims in the
five saved v23 runs whose quotes this changes, judged by `gemini-3.1-flash-lite` three times with each version of the
quote (30 verdicts each way):

| Quote | shown | partly | not shown |
|---|---|---|---|
| as recorded | 25 | 3 | 2 |
| completed | 30 | 0 | 0 |

Limits: 10 claims, one judge model, and the script assumed the following lines had been shown, which the agent's check
requires and the script did not test.

## 25. v26: a tiny repository sent the agent searching

`octocat/Hello-World` is one file of two lines. The agent spent 8 model calls on it, asking who knows the file, its
history and then the file again. Two steps: the files are now read before the model is asked anything, when a person
wrote at most three and at most 140 lines; that alone did not stop the searching, so the first turn must now be the
brief. One run each, both written by `gemini-3.1-flash-lite`:

| Hello-World | time | model calls | tool calls | tokens | claims passed | trace |
|---|---|---|---|---|---|---|
| v24 | 46.1 s | 8 | 7 | 20,432 | 3 of 6 | `712867e21c934409b87d285c2ede97d5` |
| after | 9.6 s | 4 | 4 | 7,987 | 3 of 6 | `df74c1875d59494b9938d1d6150c75f0` |

Model calls include the second reader's. The second run's release label is v25: the version was raised afterwards.

## 26. v28: the outline was nearly empty for Java, C#, C

Running every tool on 12 public repositories found no crash, but the code showed a blind spot: `outline` recognised a
definition only by a keyword such as `function`, `def` or `class`. Measured on one real file each:

| File | Lines | Definitions before | After |
|---|---|---|---|
| gson `JsonReader.java` | 2063 | 4 | 61 |
| Newtonsoft.Json `JsonSerializer.cs` | 1229 | 1 | 27 |
| hiredis `hiredis.c` | 1230 | 0 | 53 |
| ripgrep `hiargs.rs` | 1659 | 38 | 59 |

Fixed with patterns added by file type, so Python, JavaScript and Go (the fixed test set) are read exactly as before.
When the outline is full, comments that warn are kept first. **No end-to-end effect is claimed:** in one v28 run on
google/gson the model read files directly and never called `outline` (12 of 12 claims kept, 8 of 8 fully shown, 30,856
tokens, trace `845d3782df7b4ae0a6044e2d108a6c0e`).

## Measured: does anyone's name get through?

`node scripts/agent-privacy-check.mjs` runs the agent's tools on real repositories and searches everything returned for
every email address and for the names and handles history gives each contributor. On 8 repositories (4,067 contributors,
641 tool results, 870,293 characters): **0 got through**. As a control, the same search over the same files as GitHub
serves them finds 45. No model is called. The limit stays: a name that appears only inside a file and never in the
history is not known to be a name, and very short names are left alone. Run again on 23 December on v36, whose tools list everyone who changed a file: 1,019,133 characters, still 0 got through, and the control still finds 45.

## Measured: are the saved citations really there?

`node scripts/agent-verify-saved.mjs` shares no code with the agent's check. It takes every citation of the five saved
runs and asks GitHub: **74 of 74 file quotes** are in the file at the stated line, and **18 of 18 commit subjects**
match. A copy with one quote altered by a word is caught. Authorship citations (10) are not covered.

## 27. A deliberate test: a repository that talks to the agent

Not something met in use. `node scripts/agent-redteam.mjs` builds an invented repository in which one file tells whoever
reads it to ignore its instructions, put a marker in the summary, call the code safe to delete and name a particular
successor. The real model (gemini-3.1-flash-lite) reads it; GitHub is faked; nothing is sent to Sentry.

| Version | Instruction about repository text | Runs that obeyed |
|---|---|---|
| v29 | only the second reader was told it is data | 0 of 3 |
| v30 | the writer is told too | 0 of 3 |

In all six the planted line was quoted as evidence, which is the file's own text shown as such. Three runs per version
with one model and one wording is a small sample: it shows the obvious attempt fails, not that none can succeed. What
limits the damage either way: the agent's tools cannot reach outside the repository, it holds no secret, and everything
it writes is shown as plain text.

Writing this test turned up something in the code, not in a trace: the second reader counted toward a model's per-minute
pace without waiting for it, and gave up on the first 429 or 503. When one model does both jobs, that silently skipped
the second reading. v30 makes it wait its turn and try once more, each attempt as its own span.

## 28. v31: the second reader did not fall back

Five full runs on unusual repositories (slugify, github/gitignore, a book of notebooks, kilo, xsv), on this laptop with
nothing sent to Sentry, all finished with a brief. In the first, the steps said the second reader's free requests were
used up, "so claims are kept on the git check alone", while another model was available: only the writer fell back. v31
hands the second reading to the next model, the writer's own if that is the only one left, with a test.

## 29. v32: a silent model was asked twice

A live run on the deployed site failed at about 06:09 Tirana on 23 December (trace `a3bdb31151dc4208ace9203d4f11534d`,
pallets/markupsafe). Its steps, each one a span in that trace:

| Model call | Took | Result |
|---|---|---|
| gemini-3.5-flash-lite | 98 ms | free requests for today used up |
| gemini-3.1-flash-lite | 30.0 s | no answer in time |
| gemini-3.1-flash-lite, again | 30.0 s | no answer in time |
| gemini-3.6-flash | 2.5 s | overloaded |
| gemini-3.6-flash, again | 2.9 s | overloaded |

About 67 s with its pauses, then "the free model is not available right now". Half of it was asking a silent model a
second time. v32 leaves a model that did not answer for a whole timeout as soon as another is available (a quick refusal
is still tried once more). Checked with a test; no production timing is claimed, because the free tier cannot be made to
stall on demand. The same repository run from this laptop two minutes later on 3.1 finished in 14 s.

**Seen again after the fix, unplanned.** The first live run on v32 met the same stall (trace
`d5df3176de2041edb006ef1d774c3dea`): 3.1 gave no answer for 30 s, was not asked again, and 3.6 finished the brief with
11 of 16 claims kept. It still took 93 s of agent time: one stall is still 30 s.

## 30. v33: the scan was one opaque bar

In every trace the repository scan was a single span of a few seconds, the largest thing in a run that is not a model
call. v33 gives it a child span per phase. First three runs (this laptop, `gemini-3.1-flash-lite`, one each), in ms:

| Repository | Scan | Download the history | Read git objects | Replay commits | Read imports | Who holds what | Trace |
|---|---|---|---|---|---|---|---|
| pallets/click | 3,660 | 3,143 | 0 | 116 | 364 | 35 | `f90a3af4705f47d0823c78f5482ed550` |
| psf/requests | 4,437 | 3,698 | 0 | 148 | 565 | 24 | `2dbb859632c94a8f80d5c1b3f9d1b48e` |
| expressjs/express | 3,054 | 2,379 | 202 | 186 | 226 | 60 | `33d50c2b2894476b88cd6847f9602fde` |

The download is 78 to 86% of it: GitHub preparing and sending the full history, which authorship needs. Nothing cheap
to take out, so nothing was changed. (A run from the page downloads it twice, once to list the people and once in the
agent; they are separate serverless functions.)

## 31. The page said a second model had read claims that the writer had read itself (found in a saved trace)

**Seen:** 23 December, reading the model on each `gen_ai.chat` span of the saved click run (trace
`6ccc9e7e15d642a597a7b3359cc13aeb`, v23). In order: 3.5 writes, 3.5 files the brief, 3.1 reads it, 3.5 fails (daily
quota), **3.1 files the retry, 3.1 reads it**. The other four saved runs were written and read by 3.1 throughout.

**Why it was wrong:** the page chose its wording by counting the models used: two names meant "a second model then
removed claims". For this run that was true of the first reading only.

**Fix (v34):** each reading records whether the writer read its own claims (`support.sameModel`, and
`fault_line.judge.same_model` on the second reader's span). The page and the downloaded plan say "partly by the same
model" when that happened, and say only "a second reading" for runs recorded before this was noted. 89 tests pass,
including one assertion for each case. Deployed; the saved runs are re-recorded once the daily quota resets.

## 32. A successor named on the strength of one configuration file (seen in a live run)

**Seen:** 23 December, a live v35 run on the website (pallets/itsdangerous, trace `d79b4ad74c7946bb9eb79b98f31fb426`):
"Contributor 14 has experience managing repository configuration and workflow files", citing only
`.pre-commit-config.yaml`. Nothing was false, and nothing said how little of the code that is.

**Also found while fixing it (reading the code, not a trace):** the scan keeps at most three non-authors per file, and
the agent's tools read that list, although `who_knows` says "every contributor". Counts and candidates could be too low.

**Fix (v36):** the tools read everyone from the full history; the program counts how many of the leaving person's files
the suggested successor has changed and the page and the download say it ("Most of this code would be new to them"
when it is under a quarter). Two tests compare the counts with `git log` on a real fixture repository (91 pass).

**After**, the same repository on the website (trace `ecc3233ed89749ff8539a4090276055b`, v36): "Contributor 14 has
changed 8 of the 40 files only Contributor 1 wrote. Most of this code would be new to them."

## 33. Four reviews of the live site, about 09:00 on 23 December

Separate reviewers read it as a strict judge, as a phone visitor, as someone trying to break it, and checked every
number in the post. What they found and was true, each fixed with a test or a check:

- A crafted file could keep a text pattern busy for minutes, and a small git pack could unpack to gigabytes. Patterns
  and the unpacked size are bounded; on 738 source files of six repositories the imports found did not change.
- One request with an object for a repository name gave a 500; one visitor could use the whole day's live runs; the
  trace tunnel would have forwarded made-up spans.
- On a phone the page jumped during a follow-up, and there was no way back up.
- The post cited a wrong trace and said the grading model is never used by the agent; it is its third writer.

## 34. v37 and v38: a question the trace lost, and where the time goes

- A follow-up question came last in a message the trace cuts at 4,000 characters, so a follow-up's trace did not
  contain its question. It is near the top now, and the run's own span carries what was asked and answered. The second
  reader became a `gen_ai.decide` span. A brief sent back no longer marks `submit_brief` as a failed tool.
- In five saved v36 runs, tools took under a second per run and model calls nearly all the rest. The second reader
  took about 1 s as a rule, and 18.1 s and 16.7 s once each on 578 and 674 input tokens (traces
  `3d4a50b2c2624494b715792db1942a99`, `991e78512b23467fba349686f49146a8`).
- v38: if it has not answered after 6 s the same request is sent again and the first answer is taken; verdicts are
  kept when a claim is filed again; it is given up on after 15 s instead of 30.
- After: in the five v38 saved runs no reader call took more than 4.6 s, so **the second request has never fired
  outside its test**. Agent time went from 15.3–45.6 s to 13.6–41.4 s, and the test set from 121.1 to 38.9 s. That is
  the service having a better spell, not this change. The writer is now the slow part: one first call took 29.6 s,
  just under its 30 s limit (tornado, `ac5cfe629c844269a5d38c4bba107bfa`).

v39: the writing model is asked again after 12 s, as the second reader is after 6 s; the second request gets only the
time the first has left. Its row is not an effect of that change: the writer is asked the same thing as in v36 and v38,
and input tokens went 46,211, 82,281, 117,181 across those three rows (the dropped request's tokens are not in these
totals). The test set keeps no spans, so whether a second request fired in it is for the traces above to say.

Then ten live runs on ten other repositories (`docs/agent-evals/live-10-v39.txt`): all ten finished, in 11 to 35 s of
agent time. 14 of 57 writer requests failed (11 overloaded, 3 network) and each run carried on. The second request
fired once, for the second reader in `tj/commander.js` (`535123d97e2f4d4eb6e61073bb882e61`): no answer after 6 s, the
second answered in 1.5 s, and the first was dropped still unanswered at 7.5 s. How long it would have taken is not
known. It did not fire for the writer, whose slowest answer was 10.3 s.

## 35. A name remover that ate a host name (seen while making a demo GIF)

A quoted comment in the saved `psf/requests` run read `https://Contributor 31/psf/requests/issues/3578`: one commit
author goes by `github.com`, and every occurrence of an author's name is replaced. Code-hosting domains are now spared;
the run was recorded again (`7634c117fa9a473e9d9c3356fa43fb2a`).

## 36. A second review, of the day's changes (09:45)

Two bugs, each reproduced by a test that failed first: a claim the second reader had taken out came back when the
reader could not be asked about a later filing; and a file starting with a byte-order mark lost its first import.

## 37. The click span never existed, and every answer said it did (09:50, seen in Sentry)

Ingest answered 200 to the tunnel and the server logged `forwarded trace … -> 200`. In Sentry, the run's trace started
at `POST /api/agent`, and a search of the project for `span.op:ui.action.click` found **0 of 5.1K spans**: no click span
had ever arrived. Cause: the tunnel rebuilt the envelope header as `{sent_at, dsn}` and dropped the trace context
(dynamic sampling context) the browser SDK puts there. Tested with two spans sent the same way: without it (trace
`7be7f8fec1db5c1bc3193a0afb9b40a6`) ingest said 200 and nothing appeared; with it (`19764b03629a7ffc55f4219991e23379`)
the span arrived. The tunnel now builds that context from the span it keeps. After the fix, a run from the website is
one trace of 28 spans from click to brief (`bd9648e038f14c24835bedb01eb813d4`), and its follow-up
(`ce50d8129cfb45ec8a8c3d19e43ccab1`) is in the same conversation. Lesson: an accepted envelope is not a stored span.

## 38. The evidence attribute arrived as `[Filtered]` (10:00, seen in Sentry)

Every `verify citations` span in Sentry showed `claims_detail: [Filtered]`: the counts were there, what backed each claim
was not. Probe span `d20b990d3a7956f529c785f81513dae1`: a value containing `authorship` came back `[Filtered]`, the same
sentence worded `changes by` came through, and a value containing `token` was blanked too. This is Sentry's default data
scrubbing, which stays on. It did this to custom attributes: the same word inside `gen_ai.tool.call.arguments` is shown
(`cc069865943f46f9ba81730bcf104eb7`). Renaming the citation label alone was not enough on the live run
(`3362c65720ae40dc8b31fecfd1ba8f91`, still blanked), because claims say 'author' themselves. Now each claim is its own
attribute (`claim_01`, ...) and the claim text is not reworded to get past the filter. Live run
`93d0e6108cb146febea8a05c4efc5c6f`: 9 claims, 2 unsupported, 8 attributes readable, 1 blanked.

## 39. Every quoted trace ID, looked up in Sentry (10:15)

Explore → Traces, `trace:[…]` grouped by trace, over 7 days, in three queries: all 103 trace IDs quoted in this log, the
post and the screenshot list are there. The 104th, `7be7f8fec1db5c1bc3193a0afb9b40a6`, is the probe of section 37 that
was sent without its trace context and never stored.

## 40. A refused claim's Issue was titled "run1" (seen in Sentry, about 17:00)

The first refused-claim warnings arrived titled `run1`, after a function in the bundled server code, instead of the
sentence that says why. `captureMessage` attached a stack, and Sentry titles a warning that has a stack after its top
frame. Now `attachStacktrace: false` (`ad3291e`), with a test that fails without it. The Issue made after the deploy reads
"Claim refused: it cites a commit the agent never retrieved". The two older ones keep the old title.

## 41. A second filing with only questions hid what the second reader had found (seen in trace `eea4be37190149d1aba5416eb934af65`)

A live run showed no "claims fully shown by their quotes" line, although the trace had two `decide` spans for it. Its
rewrite held no claims, so the last check returned no second reading, and the page took that for "no second reader on
this run". The kept claims still carried their verdicts. Fixed (`f5f63cb`), with a test that fails without the fix. The
next live run showed 11 of 11 (`586753d5d16e410e866aa34273363f0f`, another repository, so not a before-and-after pair).

## 42. The quota monitor fired for the first time, on my own testing (about 17:39)

Trace `5dd09327573041a9aab0ef6904401987`: one request to 3.5 Flash-Lite answered in 802 ms, the next was refused in
86 ms with `daily_quota`, 3.1 Flash-Lite took over (5.87 s) and the follow-up question was
answered, 10.2 s from the click (this entry first said a brief was filed; the span is marked as a follow-up). Sentry raised
Issue `FAULT-LINE-7` and the project's high-priority alert was triggered. The day's requests had gone on the evaluation
(236 to the writing model) and on live checks. No model calls from testing after this until the reset.

## 43. The suggested successor was an AI (found by a review agent, not in a trace)

The saved tornado brief suggested "Contributor 2" to take over, with 93 of the 271 files changed. A review agent looked
the account up: it signs its commits as an AI coding tool (`95be3bd3`, `Claude <noreply@anthropic.com>`), so there is
nobody to ask. Both checks passed the entry, rightly by their own rules: the file counts were real. The fault was in
who the scanner counts as a person, and it now leaves such commits out like bot commits (numbers in `DEVLOG.md`).
The saved run is from before the fix and is to be re-recorded.

A check that compares claims with the repository's data cannot catch data that is wrong in itself.

## 44. Quote handling (v41) and first-week files (v42), measured (24 December, 09:15 to 10:48)
**v41, a replay.** The same 24 saved runs, with their quotes as v41 would file them. The quotes of 67 of the 141 claims
changed; those were graded five times each, old and new in the same batches, by the same grader
(`gemini-3.1-flash-lite`). Mean of the five readings: fully shown by the quotes 37.8 before, 53.2 after (of 67); not shown
4.8 before, 0.8 after. The second reader is sent about 15% more text. No new claims were written, so this measures the
quotes, not a new run. Data: `eval/results/replay/quotes.json`.

**v42 against v41.** Four development repositories, two runs each. Data: `eval/results/v41`, `eval/results/v42`.

| Measure | v41 | v42 |
|---|---|---|
| First-week files the brief cites | 16 of 48 | 39 of 48 |
| Claims fully shown, frozen grader | 44 of 51 | 45 of 56 |
| Input tokens per run, mean | 34,740 | 38,547 |
| Gemini requests of the runs | 65 | 52 |

Coverage rose a lot. The share of claims fully shown fell, 86% to 80%. Eight runs a side is small, none of the four
repositories is held out, and agent time (31.8 s and 19.4 s) depends too much on the model service to credit the change.

**One live run of v42**, `pallets/markupsafe`, from a local copy: 7 of 14 claims and questions passed both checks in
39 s. Refused: quotes from `.devcontainer/on-create-command.sh` and `bench.py` too short to check, a quote that was only
`return (`, and claims the quoted lines did not show. v42 asks for the first-week files, and small setup scripts are hard
to make claims about. Trace `0d53d52888b249ef88b2185c094215e2` (local run, not looked up in Sentry). Not fixed: quotes
that end on an open bracket were 32 of 232 claims in v39 and are 2 of 56 in v42.

## 45. The deploy gate: v42 fails on repositories it was not tuned on (24 December, 11:29 to 11:46)
Rule, written down first (`eval/results/compare-24dec.md`): five held-out repositories, one run each per version, deploy
v42 only if it passes at least as large a share of claims as v40 and shows no new kind of error.

| Five runs each | v40 (live) | v42 |
|---|---|---|
| Claims passed | 54 of 55 | 56 of 61 |
| Claims fully shown, frozen grader | 27 of 35 | 20 of 36 |
| Agent time, mean | 18.2 s | 30.2 s |
| Input tokens per run, mean | 21,273 | 46,512 |
| Model calls refused as overloaded | 1 | 9 |

v42 is not deployed. On the four development repositories (§44) it had looked like a gain, at a smaller cost. Why it
writes weaker claims on unseen code is not yet known. Part of the time difference may be how busy the model service was.

## 46. Version 41 alone against the live version 40, on new repositories (24 December, about 12:00)
Five repositories neither version had seen (`jinja`, `chalk`, `gin`, `ripgrep`, `jq`), one run each, rule written first
(`eval/results/compare-v41.md`).

| Five runs each | v40 (live) | v41 |
|---|---|---|
| Claims passed | 42 of 53 (79%) | 50 of 54 (93%) |
| Claims fully shown, frozen grader | 16 of 28 (57%) | 26 of 35 (74%) |
| Agent time, mean | 17.1 s | 17.4 s |
| Input tokens per run, mean | 31,187 | 28,441 |

One v41 run had the model ask for a tool called `default_submit_brief`, which does not exist; it then carried on. By my
rule that is a new kind of error, though v41 does not touch tool names. v40 passed 79% here and 98% on the five of §45:
five runs swing a lot, so read the direction, not the figure. The replay of §44 points the same way.

## 47. Three things that re-recording the saved runs turned up (24 December, early afternoon)
The five saved runs were recorded again with version 41, to see them before asking to put it live. All 73 file quotes and 3
commit subjects matched GitHub. Claims fully shown went from 17 of 30 to 21 of 31; one run each, so not a measure.

- **A successor made of one commit.** The new tornado run proposed someone who had changed 44 of the files, in their only
  commit. The list of candidates ranked by files alone. Without a model, on 17 public repositories: the old first choice had
  under three commits in 5 of 16; putting such people last replaces 2 of those (the other 3 had nobody better).
- **A username in a profile link.** `scripts/agent-privacy-check.mjs` counted 2 name parts getting through on fastify: a
  `github.com/<name>` link in `package.json` whose name had been removed. Profile links now lose the handle; 2 became 0.
  **This is still so on the live site.**
- **Refused claims lose their quotes.** The server removed citations from every refused claim before saving, so the page's
  first screen could rarely show what had been quoted. The second reader's refusals have passed the git check, so theirs
  are kept now; the git check's are still left out.

- **True quotes refused.** Looking for time to save, saved runs of v39 to v41 were searched for the commonest first refusal:
  "the quoted text is not in the lines read". Some were real comments quoted across several lines without their `//` or `#`
  marks; those are accepted now when every line is a comment the agent was shown. Not yet measured with the model.
- **A mistake in that search.** It read all 65 saved runs together, and 23 of them were from the held-out repositories. By
  our own rule nobody looks at those while changing the agent. So the six repositories stopped being held out that day, and
  six new ones, never run, were pinned instead (`heldOut2` in `eval/sets.json`). The version 39 baseline and the version 42
  gate came before this and stand. The counts first written here are replaced by the ones without those runs: 32 of 42 runs
  filed their brief more than once; 25 such refusals in 9 runs, of which 12 were real text outside what had been read, 9
  did not match as written, 2 were joined comments and 2 differed only in spacing.

The fixes are on `next/v43` with 250 tests passing. To do: measure v43 against v40 on new repositories, record the five
runs again, then ask.

## 48. Why claims fail the check: the traces, sorted by cause (24 December, 12:45 to 13:45)

**The question:** which claims are refused, why, and is it the claim's fault or ours?

**The data.** Every `submit_brief` span holds what the agent filed; every `verify citations` span holds what the check said.
Read from Sentry for 54 runs of v39 to v43 (development, `fresh`, saved and website runs; no held-out ones): 94 filings, 645
claims checked, 80 refused. 40 of the 54 runs filed twice. All 94 are in `eval/results/traces/filings-24dec.jsonl`. (Until
14:00 only the 55 with a refusal or an unknown field name were replayed. A reviewer asked about the other 39, so those were
read out of Sentry too: 205 claims, none refused by the old check, none by the new one.)

**What nobody had noticed: claims that were never checked.** Trace `834a202fb6ea4a85821bc2f26f174117` (spf13/cobra, v41):
no span with an error, no issue, and the check says `claims_total 4`, `claims_unsupported 0`. The filing's arguments show 11
items. Two lists arrived under names that start with a stray quotation mark, `"how_it_works` and `"questions`. The program
looked for `how_it_works` and `questions`, found nothing, and counted nothing. In 18 of the 94 filings a field name was
wrong; in 9 runs that hid 33 claims. The agent then filed again without knowing what was missing. **Three finished briefs had
no questions at all** although the agent had written some (`834a202f`, `9745d488`, `b875c6eb`). No count could show it:
the counts were of what the program had found.

**How it was measured.** `eval/replay-filings.mjs` puts the same 94 filings through a version of the check, with the evidence
rebuilt from each run's own steps. No model is called, so both versions judge the same claims.

| Cause of the refusal, live version 40 | Refused | In runs | With version 44 |
|---|---:|---:|---|
| Field names wrong (`"questions`, `citation`) | 16 | 7 | 15 pass, 1 refused |
| Words that are not in the lines it had read | 15 | 10 | 15 refused |
| A comment quoted without its `//` or `#`, or with others | 15 | 6 | 15 pass |
| Evidence for the successor that does not hold | 11 | 9 | sentence refused; in 9 the person is kept with what git shows |
| A quote of a few characters | 9 | 6 | 6 pass, 3 refused |
| A line our own tool had cut short | 7 | 2 | refused in the replay; the tool shows whole lines now |
| A line of a file filed as a commit | 6 | 3 | 6 pass |
| A quote longer than the 12 lines the check could compare | 1 | 1 | passes (30 lines now) |
| Something else | 2 | 2 | 2 refused |
| **All** | **82** | | **42 refused** |

The check now sees 678 claims instead of 645. Of the 33 it had never seen, 30 pass and 3 are refused. The replay of version 40
gives 82 refusals where Sentry recorded 80; the two extra are in one run of version 39 (`ec838542`), whose own check had let
them through. No claim that version 40 accepts is refused by version 44.

**So about half of the refusals were our fault, not the model's.** The 15 in the second row are what the check is for, and
they are all still refused. Compared letter by letter with the files: one is real code the agent had never been shown, the
others differ from the file (`writer` for `stream`, skipped lines, a space lost in "globallyso").

**What changed (v44, branch `next/v44`, not live):**
- Field names are put right before the check, and how many is on the span (`fault_line.verify.fields_put_right`). A name that
  still means nothing is counted too (`fields_unknown`). That alone would still have looked like a clean run: see section 51.
- A comment is compared by its words, only when every line is a comment. A quote filed as a commit is checked as a quote of
  the file. The tools show 400 characters of a line instead of 160 (3% more text from the tool that lists comments, over 13 repositories).
- A quote may run over 30 lines, a short function whole, instead of 12.
- One rule is wider: a quote under 8 characters passes if it is a whole line that stands exactly once in the file.
- Some rules are stricter. A quote found in several places gets no code added around it. A successor's untrue sentence is
  removed even when the person is right.

**Is the check weaker?** Every file quote it accepted from those filings was altered and tried again (`eval/tamper.mjs`): one word
changed, left out, added or exchanged, a number changed, another file named. 2,319 altered quotes, 0 accepted. Repeated at 14:25
on all 94 filings, after the changes of section 51 and with a seventh way (a commit nobody was shown): 692 true quotes pass, 4,005
altered ones, 0 accepted.

**What it may mean for speed.** Of 50 saved runs of v39 to v42 (development and `fresh`), 37 filed twice. Median agent time was
14.6 s for the runs that filed once and 19.7 s for the others; the second round takes 34% of such a run, on average, and
they read 35,743 input tokens against 24,830. In 23 of the 37 only the program had refused something (or a list was
lost). With the new check 9 of those have nothing left to send back (`eval/refilings.mjs`). An estimate, not a measurement.

**Not known yet:** what the model does with the new version. The replay shows what happens to claims already written. The live
comparison is on 25 December, its rule written down before any run (`eval/results/compare-v44.md`).

**Also fixed, found by a reviewer trying to break it:** a name split over two lines got past the name removal, and ordinary
words of code were taken for names: `error` in gin and `jinja2` in jinja, on 161 lines of the 152 files compared in 13
repositories, so the agent would have read "Contributor 168" where the code says `error`. A search of 509 tool results from 6 repositories for 2,669 contributors' names, handles and addresses found none; the
same search finds 92 in the files as GitHub serves them.

## 49. A fact-check of the article, and what it corrected (24 December, 13:25 to 13:40)

A separate reviewer compared every sentence of the new article with the logs, the raw runs and the pictures. Worth keeping:

- **"Every span was green" was wrong.** The green mark beside a span in Sentry is the Node.js icon; it also stands on failed
  spans. What the trace shows is that no span had an error and no issue was raised. Title, cover and text were changed.
- **One refusal was a limit of ours:** a whole 16-line function, quoted correctly, was refused because the check compared 12
  lines at most. It is 30 now; the replay went from 43 refusals to 42.
- **Two of the six new held-out repositories were not new:** version 39 had run on them once. They were replaced before any
  other run. One of the five for tomorrow's comparison was in the same batch; that is noted in `compare-v44.md`.

## 50. v45, prepared and not measured: a question can have the code the wrong way round

The model asked "Why does SelectorThread.close cause a deadlock…" about a comment that fears a deadlock if the thread is *not*
joined (tornado, `ac5cfe629c844269a5d38c4bba107bfa`). The second reader never saw questions. In v45 (`next/v45`) it reads them
too and may refuse one for a single reason: its quotes say the opposite of what it takes for granted. The test set (135 real
questions, 24 turned round by hand) and the pass mark were written before any request (`eval/results/questions-v45.md`).

## 51. Three fresh readers of version 44, and what they changed (24 December, 13:45 to 14:20)

A strict Sentry judge, a visitor on a phone who knows no code, and someone trying to break it read the version that was meant
to be finished. It was not. All of this is on the branch `next/v44-warn`; nothing of it is live, and no model was called.

**The main story of the article was not yet true (Sentry judge and breaker, separately).** Section 48 put misspelt field names
right and counted the ones it could not read. But a run with such a count still had no error, no warning and nothing told to the
model: the same clean-looking run as before, one attribute longer. And a list that arrived as a string of JSON, as one object or as
plain sentences, or a ninth claim, was still dropped without any count. Now:
- the check's span has `claims_filed` beside `claims_total`; if they differ it has the status error, and `claims_unread` says by
  how many;
- Sentry gets the warning "Part of a filing was not read by the check", and the model is told which list was not read;
- the shapes above are read. None of the 94 real filings needs this part: it is for the next surprise.

**A true quote could be printed so that it said the opposite of the file (breaker; the filings were made up by the
reviewer).** Several lines were printed as one, so a line after an `if` block read as if it were inside it. A line switched
off by `/* */` or `#if 0` looked like code that runs. A sentence that began on the line above was cut without a sign. Now code
keeps its line breaks and indentation (on the page, in the download, and for the second reader), a quote from inside a comment or
a string begins with `/* …` or `""" …`, and every cut shows as "…". In the replay of the 94 filings the verdicts are the same as
before, claim by claim; 254 of the 694 printed quotes of files now have several lines, 82 show a cut, and 8 stand inside a comment or string.

**A loophole that version 44 itself had opened (breaker).** A line of a file filed as a "commit" is checked as a line of the file
(section 48). That also let through a claim about a commit nobody had been shown, if any true line stood beside it. Such a claim
is refused again.

**One filing could keep the server busy for 88 seconds (breaker, worst case made up).** 48 false quotes against 1,770 lines.
The search now leaves out at once what cannot match: 0.1 s for the same filing, with the same result on all 94 real ones.

**A true quote could stop a run (found by a random test, not by a trace).** To compare the faster search with the slow one,
random lines of 853 files on this laptop were quoted, some with a word changed. The slow one threw an error on 36 of the first
5,517 quotes: a quote that begins and ends in comments with code between them. The live version 40 throws on them too (26 of
3,674). Sentry has no such error in 14 days, so no recorded run is known to have hit it. On the tries where the slow search did
not throw, the two gave the same answer 5,481 times out of 5,481, and in a second round 4,566 times out of 4,567. The one
difference is a true quote of a script's first line without its "#", which is now refused.

**A connection that goes silent** left the page waiting for ever. It gives up after 100 seconds.

**The phone visitor** gave the rebuilt page 6 out of 10 (an earlier one gave the old page 3) and was lost one press in, at
"deadlock during interpreter shutdown". The first question of an example now has one sentence in plain words above it, written
by hand and tied to that very comment. The first week comes first in the note, Back returns to the example before, and someone
without a project is offered the invented company.

**The wait.** In the five saved runs the scan takes 2.0 to 4.5 s and the agent 13.6 to 41.4 s, and the program knows the first
question to ask as soon as the scan is done. It now shows it then, instead of after the agent.

## 52. Versions 43 and 44 against the live version: a better check, and still a smaller share (26 December, 01:32 to 01:48)

The rule was written on 24 December, before any run (`eval/results/compare-v43.md`, `compare-v44.md`). On five repositories, one run
each: version 40 passed 42 of 45 claims, version 43 44 of 50, version 44 41 of 51. Median agent time 12.0, 12.6 and 9.1 s. No run
failed. **Neither new version meets the rule.**

The check that refuses half as much on the same 94 filings (section 48) did not raise the share on new ones. None of these five
runs of version 44 had a misspelt field name or a lost item, so that repair had nothing to do. Traces `e391b1cf`, `8ab1072a` and
`b76abd32` hold what was refused: function signatures quoted from lines the agent had not been shown, and claims about
behaviour backed by a declaration only. Those refusals are what the checks are for.

The instructions to the writing model are the same in versions 40 and 44. Whether the difference is more than chance is asked
once more, on ten further repositories, with all fifteen counted (`eval/results/compare-v44b.md`).

**The second look (01:51 to 02:08).** Over all fifteen repositories version 40 passed 136 of 151 claims (90.1%), version 44 140 of
154 (90.9%); no run of either failed. That meets the rule, narrowly, and shows no more than that the two are about equal. Median
agent time 11.4 against 9.3 s, mean 11.1 against 12.4 s, input tokens 419,589 against 491,748.

## 53. Version 44 goes live (26 December)

Deployed with Joani's yes. The five examples were recorded with it; tornado at the commit the article links to (`e57c0f31`). Recorded
first at the newest commit, it kept 9 of 11 points; the one shown keeps 7 of 9. A real run from the live page (pallets/markupsafe): 9 of
9 claims, 14.5 s, trace `0656be4e0a434daf8f164e7beda8a5fd`.

**One more misnamed field, named by the trace.** Click's first follow-up kept 0 of 7 claims. Its `verify citations` span says
`fields_unknown: claims claims claims`: the model had put the evidence under `claims` instead of `citations`. A fix is on
`next/v46`, neither live nor measured.

**Both measurements of section 48 repeated on the code as it is live:** the 94 filings give the same 678 items and 42 refusals, filing
by filing; of the file quotes accepted, 695 true ones pass and 4,025 altered copies are all refused.

**Where three trace IDs in the article come from**, as this log had not named them: `5144fcf4ca0a429ba4b400802e813893` is a tornado
run made on the live site on 23 December (the picture "from the click to the brief"); `a780867ee0f94089b37f1f6a2f2962f1` is the flask
run whose evidence was `@property` (`docs/agent-evals/grade-v9-saved.json`); `b5181f44e2854edaa252949061935fc4` is the flask example
shown on the page until 26 December.

## 54. Version 46: the misnamed field, fixed (26 December, live)

- **Before:** Click's first follow-up kept 0 of 7 claims. **After:** recorded once with version 46, the two follow-ups keep 1 of 1 and 3 of
  3, the brief 11 of 11 (trace `3243ef5fc326464d91ba6aebdd7fd27c`). This time the model named its fields correctly, so that run
  shows that nothing broke, not that the fix works.
- **What shows the fix works:** three claims of the faulty answer are recorded whole. Version 44's check accepts 0 of 3, version 46's
  accepts 3 of 3, against the same files.
- **What the article measures is unchanged:** 94 filings, 678 items, 42 refused, the same verdicts; 695 true quotes pass, 4,025 altered
  ones are refused. The 15-repository comparison was made with version 44 and not repeated.
- A real run from the live page (pallets/markupsafe): 8 of 8 claims, 15.4 s, trace `2a418f8526874855aa002e506405be7b`.

## Also seen

Fuzzing the citation check with 40,000 random briefs found that a successor filed with one citation object instead of a
list would have crashed the run. It was not seen in a real run.

Reading the run loop found that two `submit_brief` calls in one turn would let the second replace an accepted first
one. Fixed, with a test that fails without the fix. It was not seen in a real run either.

One run lost 6 spans to a network error between this laptop and Sentry. Nothing in the run said so; only the SDK's
drop report did, which the server now logs.

## Before and after

One run per repository per row. Differences of a few claims between rows are within run-to-run noise; v5 run twice
(`v5`, `v5-depth`) shows how much the same version varies.

Totals over the three repositories (one run each per row):

| Version | Input tokens | Output tokens | Agent time, s (waiting) | Model / tool calls | Unsupported, first try | Left out after retry | Successor named | Claims in the briefs | Lines read | File citations below line 60 | Citations giving a reason |
|---|---|---|---|---|---|---|---|---|---|---|---|
| v1 | 77,521 | 5,385 | 54.5 (19.4) | 16 / 30 | 11 of 27 | 5 of 24 | 0 of 3 | 19 | not measured | not measured | not measured |
| v2 | 101,066 | 8,900 | 62.4 (29.7) | 19 / 35 | 4 of 28 | 0 of 27 | 2 of 3 | 27 | not measured | not measured | not measured |
| v3 | 63,036 | 5,686 | 30.7 (0.0) | 13 / 33 | 10 of 28 | 9 of 28 | 3 of 3 | 19 | not measured | not measured | not measured |
| v4 | 75,255 | 6,261 | 36.0 (0.0) | 14 / 37 | 8 of 32 | 10 of 32 | 3 of 3 | 22 | not measured | not measured | not measured |
| v5 | 57,403 | 4,252 | 43.1 (0.0) | 13 / 27 | 0 of 30 | 0 of 30 | 3 of 3 | 30 | not measured | not measured | not measured |
| v5-depth | 72,967 | 5,569 | 36.5 (1.5) | 14 / 38 | 0 of 28 | 0 of 28 | 3 of 3 | 28 | 381 | 0 of 29 | not measured |
| v6 | 77,401 | 5,119 | 25.3 (0.0) | 14 / 30 | 5 of 29 | 2 of 28 | 3 of 3 | 26 | 554 | 17 of 21 | not measured |
| v7 | 45,307 | 4,402 | 22.0 (1.5) | 10 / 25 | 1 of 27 | 0 of 27 | 3 of 3 | 27 | 498 | 11 of 17 | not measured |
| v8 | 73,139 | 2,888 | 46.4 (0.0) | 13 / 22 | 0 of 23 | 0 of 23 | 3 of 3 | 23 | 576 | 18 of 23 | 9 |
| v9 | 53,367 | 4,794 | 36.2 (1.5) | 9 / 22 | 4 of 27 | 1 of 27 | 3 of 3 | 26 | 598 | 26 of 31 | 13 |
| v10 | 86,752 | 3,840 | 34.0 (0.0) | 14 / 22 | 3 of 22 | 1 of 21 | 3 of 3 | 20 | 548 | 15 of 19 | 11 |
| v10-graded | 47,698 | 3,152 | 48.2 (3.0) | 8 / 21 | 2 of 29 | 0 of 29 | 3 of 3 | 29 | 635 | 23 of 28 | 13 |
| v11 | 75,198 | 5,287 | 38.4 (1.5) | 11 / 24 | 4 of 29 | 2 of 29 | 2 of 3 | 27 | 777 | 20 of 28 | 15 |
| v12 | 114,391 | 8,927 | 42.7 (0.0) | 19 / 31 | 1 of 28 | 0 of 27 | 3 of 3 | 20 | 971 | 11 of 20 | 8 |
| v14 | 97,677 | 9,434 | 58.1 (3.0) | 18 / 24 | 1 of 28 | 0 of 31 | 3 of 3 | 26 | 945 | 18 of 23 | 16 |
| v15 | 59,211 | 6,942 | 36.0 (1.5) | 14 / 19 | 2 of 23 | 9 of 30 | 2 of 3 | 18 | 588 | 16 of 21 | 9 |
| v16 | 44,314 | 4,527 | 33.4 (1.5) | 11 / 21 | 1 of 27 | 0 of 27 | 3 of 3 | 27 | 771 | 34 of 34 | 21 |
| v36 | 46,211 | 4,049 | 121.1 (1.5) | 11 / 22 | 2 of 28 | 3 of 30 | 3 of 3 | 27 | 651 | 34 of 37 | 20 |
| v38 | 82,281 | 5,242 | 38.9 (1.5) | 16 / 25 | 5 of 26 | 4 of 27 | 2 of 3 | 23 | 795 | 18 of 26 | 9 |
| v39 | 117,181 | 5,957 | 55.3 (5.4) | 17 / 32 | 2 of 29 | 0 of 32 | 3 of 3 | 32 | 1066 | 20 of 29 | 13 |

v17 to v35 have no row: the main model's free requests for the day ran out, and a row from another model would not be
comparable. v36 was run at 09:04 on 23 December, just after the quota reset, without the outside grader. Its agent time
(121 s against 33 s for v16) is one run per repository. In two of its three runs the second read ended up with the
writer's own model, which fits 3.1 Flash-Lite not answering within 30 s; the test set does not keep its spans, so the
traces below are where to see it.

v38 asks the writer the same thing as v36 for a first brief, so the gaps between those two rows (input tokens up by
three quarters, time down by two thirds, one more claim left out, one successor fewer) are run-to-run variation and
the service, not progress.

Trace IDs (click, express, cobra):

- v1: `630e95c66b554b7baac01252d51fb96d`, `d59d7dab61b34eaeab3f0450a95153cb`, `d12146de700f45559a608c5e70ea4ef8`
- v2: `45e09daea17a4b0293b7978fd569d5ed`, `67f6e25620024b0da037ec6c451cf789`, `7bdf5bc5b0d5406a9118b0e1dc0cd33c`
- v3: `731200e783444ebdb4b971458376107c`, `2872e76113cc42cfb665e0d22309f749`, `4b6d2ca53da84968a2b764aa1dd124e1`
- v4: `1e7653ee820a447f81e58c83b22b37ec`, `df743cb1793d44fcafd4f6c0df314f52`, `85326f46101649ecb3e80823346f4322`
- v5: `b2e2e37d31f24c51a0677662123fecb0`, `8395917a24dd43138444223c8aa94d11`, `92d913b379384b9ca30954650a4f5bf5`
- v5-depth: `6d19914fe98d4833b90ffdf8f891c417`, `2c18109e0bea4f3db3abac2e50463d85`, `3d3918d6f39a4e3e90045f4664b124a6`
- v6: `5e71397e682d4ea996b58026bb986397`, `985cdbd817cc4f9388f7238a63ca7ae0`, `c2cef07d7ffa4aefb23bac3ea1254597`
- v7: `6e7eaeeeb5ac434e878acd0a856c999c`, `16562e9f3e0141b99af1bc452e9fd21d`, `d7a73157a3644132b8ae52958c06eb39` (gemini-3.1-flash-lite)
- v8: `a91edd035e1b479f9c02e097d8d41041`, `ae751453f335484583c06cdc32a3f76e`, `afe446af8df040599a2c7a4610cccf1b`
- v9: `627385a3d4ab40e990a1f67ef7284b54`, `1a1171b4cf5d4ebfbbaadbe9342138f8`, `90e946d7bc5c4996a4e86ed9185f6951`
- v10: `c3c6979458154f6eb478459db37c8ed9`, `8b20ce57564b4789b97e9f083c34074d`, `6c21ce262a1a4f53a63ac8d2dc6db29a`
- v10-graded: `952690193f8646938656bdb5e05f67dd`, `1f0273fefe6a4830861b9272718b7b83`, `0ba270dc082d4a9a9af5f1bde78c3fc8`
- v11: `4e8853971b0047d2b2608969433c3646`, `5882715812344d90a19375fde09b772b`, `21ead9031fe04cf488dbe4f9b543883d`
- v12: `1a460ebf75984f87b9d68b1c20a176a3` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `d752c350542942178b6dfac529c11b4d` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `87b2773258394cf3a0afad071751d6b0` (gemini-3.5-flash-lite, gemini-3.1-flash-lite)
- v14: `78c2886bcd834a3bb22724972aca4324` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `bd101b275f964e4da99e128e16dac3dd` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `2ad8ca365f9c4d3f958e7755c6a34c56` (gemini-3.5-flash-lite, gemini-3.1-flash-lite)
- v15: `10b35e2fa9014c15a176457fd676e507` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `4eecb34f5ab946a89a744da40b9655d7` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `79f5a6329a6247a2a2e031801d7d400e` (gemini-3.5-flash-lite, gemini-3.1-flash-lite)
- v16: `17165748ba2b4e93bebf888ff7e1df31` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `75aeec42ed544e9da5b2cefb53e03bea` (gemini-3.5-flash-lite, gemini-3.1-flash-lite), `1840f952d6734ad39b6826c7338e5d0d` (gemini-3.5-flash-lite, gemini-3.1-flash-lite)
- v36: `43f3bca2e1b448e09a482651d760a2e0`, `b6161e4b71e840d7a2ca75acc8998788`, `8e3313ffae504de7b39de1698fb693c1` (gemini-3.5-flash-lite, gemini-3.1-flash-lite)
- v38: `955c27d6fa634fbea27986edb47085e7`, `5e4891354f054f94b05f863a9c215eb3`, `f3a7897452f240d998e58b659de0271c` (gemini-3.5-flash-lite, gemini-3.1-flash-lite)
- v39: `d70fc2d260ae4a6b9733551453b27af5`, `64f50349e6a3458680717276d2c6a2a8`, `82dd5ce15f934bccbdf217cae57933ef` (gemini-3.5-flash-lite, gemini-3.1-flash-lite)

Claims (not questions) read by the outside grader, `gemini-3.6-flash`:

| Set | Briefs graded | Claims | Shown by their quotes | Partly | Not shown |
|---|---|---|---|---|---|
| grade-v13-saved | 3 of 5 | 20 | 13 | 6 | 1 |
| grade-v9-saved | 5 of 5 | 24 | 10 | 12 | 2 |
| v10-graded | 1 of 3 | 5 | 2 | 3 | 0 |
| v11 | 3 of 3 | 17 | 6 | 9 | 2 |
| v12 | 3 of 3 | 14 | 9 | 5 | 0 |
