# Fault Line in plain words

Read this before you talk to a judge, then say it your own way. It describes `origin/main` at commit `3b13bb4`
(23 December 2026, agent version v40). An AI helper wrote it from the code and the documents.

## The thirty-second version

Pick a public project on GitHub and one person who might leave it. A program works out which files only that person
has really written. An AI agent reads them and writes a handover: what is at risk, what the code does, what to ask
before they go and who could take over. A program checks every piece of evidence, a second AI model checks whether
the quotes show the main claims, and what fails is thrown out. Each run is recorded in Sentry.

## The problem

A **repository** is a project's folder together with its history. The history is a list of **commits**: saved changes,
each with an author, a date and a one-line **subject**. **Git** is the tool that keeps this. GitHub is a website that
hosts it.

When a person leaves, the code stays but the reasons go with them: why that odd line is there, what broke last time.
An AI chatbot can guess at them, but you cannot easily tell when it is wrong.

## What a visitor sees

On <https://fault-line-alpha.vercel.app/agent>:

1. Three steps under the title, then five **saved runs**, recorded earlier. They cost nothing and need no sign-in. The
   page opens on one where a check threw a claim out (`psf/requests` today) and replays its trace once.
2. Beside the trace (above it on a phone), how many claims and questions passed both checks, a claim that was
   **thrown out** with what it had quoted and why that failed, and a **doubt left in the code** with the question to ask
   about it (written by plain code, with no AI).
3. The trace, **each step, as Sentry recorded it**: one row per step with its time, failures marked. A row opens to show
   what went in and came out. Under it, a screenshot of a run in Sentry itself (another run, and the page says so).
4. Lower down, the **brief** (the handover document) with quoted lines or commits linked to GitHub, files ranked by
   risk, a first-week plan, more questions you can ask the agent, and a download.
5. A live run on a public repository you type in.
6. A short account of what the traces showed and what changed.

The main page is the older part: a map of what stalls if a person leaves, a handover plan and, after a GitHub
sign-in, private repositories.

## How the history is read

The site downloads the full history of the main line: commits and folder listings, not file contents. It fetches
source files only to find **imports** (lines where one file uses another). Its history reader was compared with real
git on five large projects, with no mismatches.

It leaves out copied third-party code, build output, lock files, images, generated files, test data and changelogs.

Two commits count as the same person if the repository says so (in a file called `.mailmap`), if the email is the
same, or if a full name of two or more words is the same. Bots, merge commits and commits an AI tool signs as itself
(nobody can be asked about them) are not counted. People appear as
"Contributor 1", "Contributor 2" and so on.

### Who counts as an author

Changing a file once does not make you its author. The site uses **degree of authorship (DOA)**, a published formula
(Avelino and others, 2016):

```
DOA = 3.293 + 1.098*FA + 0.164*DL - 0.321*ln(1 + AC)
```

- FA is 1 if you created the file, else 0.
- DL is the number of your commits that changed it.
- AC is the number of everyone else's commits that changed it.
- ln is the natural logarithm, a function that grows slowly.

You are an **author** if your DOA is at least 3.293 **and** more than 75% of the highest DOA on that file.

Example. Ana created `billing.py` and has 5 commits on it. Ben has 2 and Cy has 1.

| Person | FA | DL | AC | DOA | Author? |
|---|---|---|---|---|---|
| Ana | 1 | 5 | 3 | 4.77 | yes |
| Ben | 0 | 2 | 6 | 3.00 | no, below 3.293 |
| Cy | 0 | 1 | 7 | 2.79 | no |

Ana is the **only author**. Now let Ben reach 8 commits. Ana scores 4.47 and Ben 3.98. Ben passes both tests, so the
file has two authors and no longer depends on one person.

"Only author" does **not** mean nobody else touched the file. In the click run, Contributor 1 is the only author of 42
files, but only 8 of those were never changed by anyone else.

### What "stalls" and "slows down" mean

These are the map's words for what happens to a file when you take a person away. Both come from a model, not from
watching a real team.

- **Stalled:** they are the file's only author, and nobody else still active has changed it or is an author of a file
  linked to it.
- **Slowed:** someone else could take it over with some learning, or it imports a stalled or slowed file closely
  enough for the delay to reach it.

The handover plan lists folders of source code first, then tests, tooling and docs. Among those later folders, the
ones where nothing would stall come last.

Someone is **inactive** if they made no commit in the year before the project's newest one. The **truck factor** is
how many of the biggest authors must leave before fewer than half the files have an author. Ours matched what
developers reported on 3 of 6 projects and was too low on the other 3.

## The agent and its tools

A **model** (here Google's Gemini) is the AI that reads and writes text. An **agent** is a program that lets a model
choose its next action, again and again, until the job is done. A **tool** is a function the model may ask the program
to run. One such request is a **tool call**. The model can do nothing else.

First the program itself gathers what is always needed: the files only this person authored, who else has changed
them, and their warning comments and fix commits. Then the model works in **turns**, using these tools:

| Tool | What it does |
|---|---|
| `list_sole_files` | lists more of the files only they authored |
| `outline` | shows a file's functions and warning comments |
| `read_file` | shows up to 140 numbered lines |
| `file_history` | shows a file's newest commits |
| `file_links` | shows what a file imports and what imports it |
| `who_knows` | lists everyone who changed it |
| `submit_brief` | hands in the brief |

It gets at most 8 turns and 16 tool calls. Near the limit it may only submit.

By default Gemini 3.5 Flash-Lite writes. If it cannot answer, 3.1 Flash-Lite and then 3.6 Flash take over. All are on
the **free tier**: no money, but strict limits. A **rate limit** caps requests per minute. A **quota** caps them per
day. The program waits or switches. If a request is slow, it sends it again and takes the first answer. The loop is
the project's own code, not an agent **framework** (a ready-made library for this).

## How a claim is checked

A **citation** is the evidence attached to a claim: a quoted line, a commit, or a record of who changed a file.

**Check 1 is a program, with no AI.**

- Quoted words must be in lines the agent was actually shown.
- A commit must be one the agent was shown, and quoted words must be in its subject.
- "Who changed it" alone cannot support a claim about code.
- The successor (who could take over) must be an active person, not the leaver, who worked on a cited file.
- If any citation of a claim fails, the claim is refused.

**Check 2 is a second model.** Check 1 cannot tell whether a real line proves anything: an early brief cited
`@property`, a one-word Python label, as proof of behaviour. So another model reads each claim beside its quotes and
answers **shown**, **partly** or **not shown**. "Not shown" is removed. "Partly" stays, with a note. It can only
remove.

It reads only "at risk" and "what the code does", **not** the summary, the questions or the sentence about the
successor.

Refused claims go back to the writer once, with the reason, and what already passed stays. If no second model can be
reached, claims stand on check 1 alone. If only one model is available, it reads its own work in a separate request,
and the page says so.

## What Sentry records

**Sentry** is a service that collects errors and timing data from running software. Its **Agent Tracing** shows what
an AI agent did. It is connected through Sentry's **SDK** (a code library), and each record is written by hand, with
automatic capture switched off.

A **span** is one timed step: a name, a start, a length, a parent step and some **attributes** (named facts). A
**trace** is all the spans of one request, arranged as a tree. A **token** is a small piece of text, often part of a
word; models are limited and priced by tokens. **Latency** means time taken.

```
ui.action.click                 the button press in the browser
  http.server                   the server receives the request
    fault_line.scan             reading the history
    gen_ai.invoke_agent         the agent
      gen_ai.chat               one model call: messages, tokens, time
      gen_ai.execute_tool       one tool call: input and result
      fault_line.wait           waiting for a rate limit
      gen_ai.execute_tool submit_brief
        fault_line.verify       check 1
        gen_ai.invoke_agent     the second reader
          gen_ai.decide         its verdicts
```

The newest version also sends a warning **Issue** (Sentry's grouped list of problems) for each kind of refused claim,
and **metrics** (counters) for claims, runs and quota refusals. In Sentry there is a **dashboard** (a page of charts and
tables) with nine panels, and a **monitor** (an alert) that fires when a day's free quota is used up. It first fired on
23 December, after testing had used up the writing model's requests. `docs/SENTRY-DASHBOARD.md` describes both.

### How to read one trace

Open the psf/requests saved run and read "What the agent did, step by step". A longer time means a slower step. An indented
step happened inside the one above. "error" means something failed or was refused.

1. The whole request took 21.7 seconds. The scan took 2.0, mostly downloading history. The agent took 19.4.
2. The program's own three tools took half a second.
3. A model call (4.2 s) asks to read a file. A second (4.2 s) asks again. A third (6.2 s) submits.
4. `verify citations` is marked as an error: 9 claims, 8 hold, 1 refused. Its quote, `def prepare(`, was not in the
   lines read.
5. The second reader (3.0 s) reads 5 claims: 3 shown, 2 partly.
6. The writer files a correction (1.2 s), and it passes.

It used 23,643 tokens in and 1,463 out. The time goes into model calls, not tools.

One trap: the saved runs were recorded before two fixes. In Sentry itself they show the evidence list as `[Filtered]`
(Sentry's **scrubbing** hides values that look like secrets) and no token totals on the agent span. Trace
`93d0e6108cb146febea8a05c4efc5c6f` shows the fixed list, with one entry of nine still blanked. The free plan keeps data
for 30 days, so take screenshots.

## Privacy

**Sent to Google:** the file lines the agent reads, comments, commit subjects, file names, contributor numbers and
dates. On the free tier Google may use this to improve its products, and people may review it.

**Sent to Sentry:** those messages (shortened), tool inputs and results, the repository's name, timings, token counts,
errors and refused claims.

**Not sent:** private repositories (the agent has no login, so they look "not found"), and cookies or GitHub sign-ins.
The visitor's internet address is kept only as a scrambled code in memory, to limit use. The web host keeps its own
ordinary logs.

Before anything goes out, the program removes email addresses, full names and **handles** (user names) found in the
history, and author and copyright lines. It will not read files that are lists of people. From file paths it removes
only full names and handles.

**What can still get through:**

- A **first name or surname on its own**. The page does not mention this.
- The repository's owner and name, sent as they are. The page says so. On a personal project the owner is a person.
- Very short names, names that are also common words (such as "Will"), and names that appear only inside a file.
- Every citation links to GitHub, where names are visible.

The project's test found no email, full name or handle in tool results on 8 repositories (4,067 people), nor did a
repeat on 23 December on click, flask and requests. For click and flask the unfiltered files held none either, so those
two prove little.

## Limits and what was not tested

- Check 1 proves the evidence is real and was read. It does not prove the claim.
- Check 2 is a model judging a model. I found no record of a person grading its verdicts.
- It makes mistakes in the first demo. In the click run, "format_eta calculates and formats remaining time" is marked
  fully shown, but its only quote is the first line of the function. The second reader's own rules say that is not
  enough.
- In the flask run, 0 of 5 claims are fully shown, and subjects such as "fix dev" serve as evidence.
- On 14 public projects, 3 runs each (version 39), the grader found claims fully shown 83 of 141 times (59%) on the
  projects used for tuning and 61 of 96 (64%) on the ones held back. So about four in ten are not fully shown.
- In the fastify run, two of the three "risks" only restate old commit subjects, and are marked fully shown.
- Some questions are weak, and the same quote can be printed two or three times.
- The documents show no newcomer trying a brief or the first-week plan on real work.
- Only commits count. Review, design talk and pair work are invisible. A moved file looks new. A squash merge (many
  commits folded into one) credits one person. Some imports are missed.
- A live scan refuses a history over 60 MB, more than about 300,000 files and folders, or one that would unpack to more than 600 MB, and gives up after 52
  seconds. Beyond 6,000 files, the least active are left out.
- Live agent runs can fail when the free quota is spent. They are closed in the EU, EEA, UK and Switzerland. Each
  visitor gets 4 an hour and 10 a day, with 60 a day in all, one at a time.
- The map allows 60 scans an hour per visitor. All these counters live in one server copy's memory, so they slow abuse
  but do not stop it.
- A file can try to give the model orders (**prompt injection**). In a test, 0 of 6 runs obeyed: one model (not the
  usual writer), one wording.
- The version-by-version table has one run per project. Much of its movement is noise.
- The evaluation's grader is the same model and prompt as the agent's own second reader, so it is not independent.
- Not tried: a real phone, Safari itself, a real screen reader.

## Where each part lives

| Part | File |
|---|---|
| Downloading git data | `scan/gitclient.js`, `scan/pack.js` |
| Replaying history; who is who | `scan/history.js`, `scan/identity.js` |
| Authorship and truck factor | `scan/doa.js` |
| Risk ranking; first week | `scan/holdings.js`, `web/src/week.js` |
| Doubts | `scan/doubts.js` |
| Agent loop and tools | `run.js`, `evidence.js` in `api/_lib/agent/` |
| Check 1; check 2 | `check.js`, `support.js` in `api/_lib/agent/` |
| Removing names | `api/_lib/agent/scrub.js` |
| Sentry setup; Issues and metrics | `sentry.js`, `signals.js` in `api/_lib/agent/` |
| Server entries and use limits | `api/agent.js`, `api/_lib/agent/guard.js`, `api/scan.js` |
| Browser span and its relay | `web/src/trace.js`, `api/tunnel.js` |
| Agent page | `web/agent.html`, `web/src/agent.js`, `web/src/agent-view.js` |

The site runs on Vercel and is **serverless**: code starts when a request arrives and is frozen after answering. So it
must send its Sentry data before it closes the answer.

## Questions a judge may ask

**1. Why not just ask a chatbot?** You can, but then you take its word. Here code counts who wrote what, a program
verifies the evidence under each claim, and each step is recorded. We have not tested the two side by side.

**2. How do you know the checker is right?** Check 1 is ordinary code with tests. A separate script sharing no code
with it found 95 of 95 file quotes of the saved runs on GitHub on 23 December. Check 2 is a model and can be wrong, as
the `format_eta` case shows. Reading the same claim again, it changes its verdict about one time in four.

**3. What did Sentry show you that you would have missed?** It answered "OK" to every click span and stored none, and
it had blanked the list of evidence: two faults in the setup. About the agent, traces showed it reading only the tops
of files, and in one failed run waiting 30 seconds twice for a silent model. (Open those traces yourself before saying
"I saw".)

**4. What existed before the challenge?** The challenge opened on 9 December. This repository's first commit is 11
December: the Jira app, built for Atlassian's Codegeist contest. The website and its history reader start on 22
December. The agent and all Sentry tracing start on 23 December. The agent reuses the history reader.

**5. Did you use AI to build it?** Yes. Claude Code (an AI coding tool) wrote most of the code, and Claude helped plan
and review. The contest allows this. Then say what you yourself decided, tried and checked.

**6. Is the authorship measure fair to people?** Only as a rough signal about files, never about a person's worth. It
misses review and design work, and it favours whoever created or moved a file. Do not use it to rate anyone.

**7. What makes it an agent and not a script?** The model chooses what to open, claim and submit. The program fixes
the opening steps, limits and checks.

**8. What does a run cost, and how long does it take?** Nothing is billed. Sentry estimated about 1.3 US cents at
list price for one brief with a follow-up. The saved runs took about 14 to 41 seconds of agent time, plus the scan.

**9. What happens when a model fails?** The program waits, tries again or switches model. In ten live runs on ten
other projects, all finished, although 14 of 57 writing requests failed.

**10. Did your changes make it better?** Some did. After half-quoted comments were completed, "fully shown" verdicts
on the same 10 claims, judged three times each, rose from 25 to 30 of 30. Token and time totals vary too much to claim
a trend. The 14-project evaluation is a starting point to compare later versions with, not a proof of improvement.

**11. Why number people if the links show names?** So that the tool is not a ranking of named people, and to keep full
names and emails away from Google and Sentry. The links let you verify.

**12. Can a hostile repository trick it?** It can try. The agent's tools only read that repository, the model is never
given a secret, and its words are shown as plain text. There are also ceilings on what a crafted repository can cost
to read. Our prompt injection test was small.

**13. Is the brief actually useful?** We do not know yet. The checks measure whether evidence is real, not whether a
newcomer learns something.

**14. Why does the agent not read private code?** To keep private code away from a free model and from Sentry. The
map does read it, after sign-in, without the model.

**15. What would you improve next?** Have a person grade claims, get better quotes, and run the evaluation again on a
newer version. Say only the ones you mean.

## Check these again after the next merges

- A newer version than 39 has not been through the evaluation (`eval/` holds the harness and the raw runs).
- New saved runs: every number from them, including `format_eta`.
- Open the dashboard, the monitor's Issue and one conversation in Sentry yourself before saying you saw them.
- Whether single names are now removed, and the numbers in `docs/DEV-POST.md`.
- No live agent run was made and no tests were run for this document.
