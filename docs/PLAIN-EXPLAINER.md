# Fault Line in plain words

Read this before you talk to a judge, then say it your own way. It takes about 15 minutes. An AI helper wrote it from
the code, the saved runs and the project notes, on 24 December 2026, and brought up to date on 26 December.

## 1. What it does

When a developer leaves a project, the code stays. The reasons behind it often leave with them.

Fault Line takes a public project on GitHub and one person who works on it. A normal program looks at the project's
history and works out which files count that person as their only author. Then an AI agent reads those files and writes
a **handover** (also called the **brief**): what could break, what the code does, what to ask before the person goes,
and who could take over.

The AI is not simply believed. Every claim must quote a line of code or a saved change. A program checks that the
quote is real. A second AI model checks that the quote shows the claim. What fails is thrown out. Each live run is
recorded in Sentry, a service that keeps a timed record of what software did.

## 2. One real run, step by step

This is the saved run for `tornadoweb/tornado`, a Python library that runs websites. It is the one that opens on
<https://fault-line-alpha.vercel.app/agent>. People are numbered, never named. The data is in
`web/public/agent-runs/tornadoweb-tornado.json`.

**The question: what is lost if Contributor 1 leaves?**

1. **The program reads the history** (2.7 seconds, no AI). It looks at 323 files. Contributor 1 counts as the only author of 279.
2. **The program finds the first question itself, without AI.** It looks for **doubts**: comments and commit messages that
   admit something is unsure, worked around or unfinished. It found 118. The page opens with this one: "I don't really understand
   why."
3. **The program collects what every run needs.** The list of those files, up to four people who could take over, comments that explain
   or warn (14) and commits that fixed something (8). 14 and 8 are the most it collects.
4. **The agent looks around.** The model asks for the history of `tornado/log.py`, lines 60 to 139 of it, and who else has changed
   it. Each such request is a **tool call**.
5. **The agent hands in a brief** with 5 items. **Check 1, a program:** 4 pass. 1 fails, the successor: it named
   Contributor 15, but none of the files it cited shows that person's work.
6. **One more try.** The agent reads more of the file and files 5 items. The successor fails check 1 again.
7. **Check 2, a second model,** reads the claims about the code beside their quotes. One is refused: "Hard-coded ANSI color codes are
   assumed when curses is not present, such as with colorama on Windows." The quoted line sets a colour and says nothing
   about when.

**The result:** 3 risks, 2 claims about what the code does and 1 question. 7 of 9 points held, 2 were thrown out. Contributor 15 is still
named as successor, but by the program, from its own count: they have changed 15 of the 279 files. The agent took 9.0
seconds. It used 33,662 **tokens** (small pieces of text) in and 1,426 out.

What the verdicts mean:

- **Shown** (here): "Color detection uses very broad exception handling to fall back to non-colored logs rather than breaking at
  startup." The quote, line 72: `# Very broad exception handling because it's always better to fall back to non-colored
  logs than to break at startup.` The comment says it.
- **Partly** (in the `psf/requests` run): "Type definitions and type guards … are defined in the _types module." The quote shows one
  such function, `has_read`, not all of them.

## 3. How each part works

### Reading the history (the scan)

A **repository** is a project's folder plus its history. The history is a list of **commits**: saved changes, each
with an author, a date and a one-line message called the **subject**. **Git** is the tool that keeps it. GitHub is a
website that hosts it.

The server downloads the full history of the main branch: commits and folder listings, not file contents. It fetches
source files separately, to find **imports** (lines where one file uses another). Its history reader was compared with
real git on five large projects, with no differences (22 December).

It leaves out copied third-party code, build output, lock files, images, generated files, test data and release notes.
It does not count bots, merge commits, or commits that certain AI coding tools sign with their own address.

Two commits are by the same person if the project's `.mailmap` file says so, if the email is the same, or if the full
name (two or more words) is the same.

### Who counts as an author

Changing a file once does not make you its author. Fault Line uses **degree of authorship (DOA)**, a formula from a
research paper (Avelino and others, 2016):

```
DOA = 3.293 + 1.098*FA + 0.164*DL - 0.321*ln(1 + AC)
```

- FA is 1 if you created the file, else 0.
- DL is how many of your commits changed it.
- AC is how many of other people's commits changed it.
- ln is a logarithm, a function that grows slowly.

You are an **author** if your score is at least 3.293 and more than 75% of the highest score on that file.

Example. Ana created `billing.py` and has 5 commits on it. Ben has 2 and Cy has 1. Ana scores 4.77, Ben 3.00 and Cy
2.79. Only Ana is an author. If Ben reaches 8 commits, Ana scores 4.47 and Ben 3.98, and both are authors.

This is a **heuristic**: a useful rule of thumb. "Only author" does not mean nobody else touched the file. In the
tornado example, 15 other people have changed the file with "I don't really understand why".

Two related words. A person is **inactive** if they made no commit in the year before the project's newest one. The
**truck factor** is how many of the biggest authors must leave before fewer than half the files have an author.

### The website

- **The main page** (<https://fault-line-alpha.vercel.app>) is a map. Paste a repository, pick a person and see which
  files **stall** and which **slow down**. Stalled: they are the only author, and nobody else active has changed it or
  is an author of a file linked to it. Slowed: someone could take it over with some learning, or it imports a stalled
  or slowed file closely enough for the delay to reach it. This is a model, not a forecast. The page also makes a
  handover plan, and can scan private repositories after you sign in with GitHub. It uses no AI.
- **The agent page** (`/agent`) is the Sentry entry. It says what it is in one sentence, shows a real comment and the question to ask,
  and opens on a **saved run**: a real run recorded earlier, free to view, with no sign-in. Below are the note itself with each
  quote linked to GitHub, what was thrown out and why, and every step as Sentry recorded it. It ranks the riskiest files, suggests a
  first week, has two fixed follow-up questions and offers a download. You can also run it live on a public repository.

The site runs on Vercel. It is **serverless**: code starts when a request arrives and is frozen after it answers. So
the data for Sentry must be sent before the answer is closed.

### The agent

A **model** is the AI that reads and writes text. Here it is Google's Gemini, on the free tier. An **agent** is a
program that lets a model choose its next action, again and again, until the job is done. A **tool** is a function the
model may ask the program to run.

The program first runs three tools itself. Then the model works in **turns**, with these tools:

| Tool | What it does |
|---|---|
| `list_sole_files` | lists more of the files only this person authored |
| `outline` | shows a file's functions and warning comments |
| `read_file` | shows up to 140 numbered lines |
| `file_history` | shows a file's newest commits |
| `file_links` | shows what a file imports and what imports it |
| `who_knows` | lists everyone who changed a file |
| `submit_brief` | hands in the brief |

It gets at most 8 turns and 16 tool calls. Near the limit it may only hand in.

Gemini 3.5 Flash-Lite writes. If it cannot answer, 3.1 Flash-Lite and then 3.6 Flash take over. The free tier limits
requests per minute (a **rate limit**) and per day (a **quota**), so the program waits or switches. If a model is slow,
the same request is sent again and the first answer wins. The loop is the project's own code, not a ready-made agent
library.

### The two checks

A **citation** is the evidence under a claim: a quoted line, a commit, or a record of who changed a file.

**Check 1 is a program.**

- A quoted line must be in lines the agent was shown.
- A commit must be one it was shown, and quoted words must be in its subject.
- "Who changed this file" cannot support a claim about code.
- The successor must be active, not the person leaving, and must have worked on a cited file.
- If one citation of a claim fails, the whole claim is refused.

**Check 2 is a second model.** A quote can be real and still show nothing. An early brief used the single line
`@property` (a Python label) as proof of how a size limit works. So a second model reads each claim beside its quotes
and answers **shown**, **partly** or **not shown**. "Not shown" is removed. "Partly" stays, with a note. This reader can
only remove. It does not read the summary, the questions or the sentence about the successor.

Refused claims go back to the writer once, with the reason. What passed is kept. If only one model is available, it
reads its own claims in a separate request, and the page says so. If no model can do the second reading, claims stand on
check 1 alone.

### What Sentry records

**Sentry** collects errors and timing data from running software. Its **Agent Tracing** shows what an AI agent did.
Here each record is written by hand, and automatic capture is off.

A **span** is one timed step: a name, a start, a length, a parent step and some **attributes** (named facts). A
**trace** is all the spans of one request, as a tree.

```
ui.action.click            the button press in the browser
  http.server              the server gets the request
    fault_line.scan        reading the history
    gen_ai.invoke_agent    the agent
      gen_ai.chat          one model call: messages, tokens, time
      gen_ai.execute_tool  one tool call: input and result
      fault_line.wait      waiting for a limit
      gen_ai.execute_tool  submit_brief
        fault_line.verify      check 1
        gen_ai.invoke_agent    the second reader
          gen_ai.decide        its verdicts
```

A brief and its follow-up share a **conversation ID**. Each agent version is a Sentry **release**, so versions can be
compared. Since version 40, refused claims are also counted in a **metric** (a counter) and raise warning **Issues**
(Sentry's grouped list of problems). There is a **dashboard** (a page of charts) with nine panels, and a **monitor** (an
alert) for a used-up daily quota. It first fired on 23 December, after testing.

Four things the traces showed (details in `AGENT_LOG.md`; open a trace yourself before you say "I saw"):

- Sentry answered "OK" for the browser's span and stored none. The site's relay had dropped part of the message.
- A silent model was asked twice, for 30 seconds each time, and the run failed.
- One tool fetched files one after another and took about a quarter of a run.
- The page said a second model had checked claims that the writer had checked itself.

### Privacy

- **Goes to Google:** the lines the agent reads, comments, commit subjects, file paths, contributor numbers and dates.
  On the free tier Google may use this to improve its products.
- **Goes to Sentry:** those messages (shortened), tool inputs and results, the repository's name, timings, token counts,
  errors and refused claims.
- **Does not go:** private repositories, cookies and GitHub sign-ins. The agent has no login, so a private repository
  is "not found"; this keeps private code away from a free model and from Sentry. A visitor's internet address is kept
  only as a scrambled code in memory, to limit use.

Before sending, the program removes email addresses, the names and **handles** (user names) found in the history, and
author and copyright lines. It will not read files that are lists of people.

**What can still get through:** a first name or surname on its own; a very short name; a name that is also a normal
word, such as "Will"; a name that appears only inside a file; and the repository's owner and name (on a personal project
the owner is a person). The links to GitHub show names too.

A test ran the agent's tools on 8 repositories (4,067 contributors). No email address, history name or handle got
through in what the tools returned.

## 4. Words

| Word | Meaning |
|---|---|
| repository | a project's folder and its history |
| commit | one saved change, with author, date and message |
| model | the AI that reads and writes text |
| agent | a program where a model chooses the next step |
| tool call | the model asking the program to run a function |
| turn | one round: the model answers, the program runs what it asked for |
| token | a small piece of text; models are limited and priced by tokens |
| span | one timed step in a record |
| trace | all the spans of one request, as a tree |
| attribute | a named fact on a span |
| latency | how long something takes |
| conversation ID | a label that ties related traces together |
| rate limit, quota | the most requests allowed per minute, per day |
| heuristic | a rule of thumb; useful, not proven |
| prompt injection | text in a file that tries to give the model orders |

## 5. What is weak or unproven

Say these yourself before a judge finds them.

- **The checks are limited.** Check 1 proves a quote exists, not that the claim is true. Check 2 is a model judging a
  model, and no person has graded its verdicts.
- **Weak claims get through.** On requests, "The models module defines the core data structures and primary objects" is marked
  shown, on the file's own description. It is true and helps nobody much.
- **The saved runs are five runs.** 23 of their 26 judged claims are marked fully shown. Over 15 other repositories it was 62 of
  87, which is the fairer number.
- **One saved follow-up answer is empty.** On click, the first follow-up kept 0 of 7 claims: the model put its evidence in a field with
  the wrong name, and the check did not read it. The trace names the field. The fix is written but not live.
- **Questions are not judged.** In an earlier tornado run the model asked one the wrong way round.
- **The evaluation is narrow.** Version 39 ran on 14 public repositories, 3 runs each. Claims fully shown: 83 of 141
  (59%) on the ones used for tuning, 61 of 96 (64%) on the ones held back. The grader is a copy of the second reader, so
  it is not independent. The live agent is version 44, which ran once on each of 15 other repositories: 140 of 154
  claims passed, against 136 of 151 for version 40. That is about the same.
- **Before-and-after numbers are mostly one run per repository.** They show a direction, not a rate.
- **Usefulness is untested.** The notes record no newcomer trying a brief on real work.
- **Only commits count.** Reviews, talks and pair work are invisible. A moved file looks new. A squash merge (many
  commits folded into one) credits one person. Some imports are missed.
- **The truck factor** matched developers' published answers on 3 of 6 projects and was too low on the other 3.
- **Live runs are limited.** They need free quota. They are closed in the EU, EEA, UK and Switzerland. A visitor gets
  4 an hour and 10 a day, there are 60 a day in all, and one runs at a time. These counters sit in one server copy's
  memory, so they slow abuse and do not stop it. Very large repositories are refused.
- **The attack test was small.** 0 of 6 runs obeyed orders planted in a file: one model, one wording.
- **Not tried:** a real phone, Safari itself, a real screen reader.

## 6. Questions a judge may ask

The challenge scores three things: meaningful use of Sentry Agent Tracing, how clearly the traces are explained, and
originality.

**Why not just ask a chatbot?** Then you take its word. Here code counts who wrote what, a program checks the quote
under each claim, and each step is recorded. We have not compared the two side by side.

**What makes it an agent and not a script?** The model chooses what to open and what to claim. The program fixes the
first steps, the limits and the checks.

**What did Sentry show that you would have missed?** A browser span that was accepted and never stored. And a failed
run in which a silent model had been asked twice.

**How did tracing change the agent?** Traces showed a silent model being asked twice, so now the agent moves to another
one. One showed correct quotes filed under the wrong type, so they are now checked as quotes. One led to reading tiny
repositories up front: 8 answered model calls became 4.

**Did your changes make it better?** Some did, on small samples. With the second reader, an outside model found 9 of 14
claims fully shown, against 6 of 17 before. The price was fewer claims and more tokens.

**Is a model judging a model not circular?** Partly. It can remove weak claims, but cannot prove one true. Reading the
same claim again, it changes its verdict about one time in four.

**How do you know the quotes are real?** A separate script that shares no code with the check looked them up on GitHub
on 26 December. In the five saved runs, 54 of 54 file quotes were at the stated line and 6 of 6 commit messages
matched.

**What does it cost and how long does it take?** Nothing is billed. Sentry's estimate at list prices is a cent or two
per conversation. The saved runs took about 6 to 16 seconds of agent time, plus the scan.

**What happens when a model fails?** It waits, tries again or switches. In ten live runs all finished, although 14 of
57 requests to the writing model failed.

**Is "only author" fair to people?** It is a rough signal about files, never about a person's worth. It misses review
work, and favours whoever created or moved a file.

**Why number people if the links show names?** So the tool is not a ranking of named people, and so full names stay
away from Google and Sentry.

**Can a hostile repository trick it?** It can try. The tools only read that repository, the model is given no secret,
and its words are shown as plain text. Our test was small.

**Is the brief useful?** We do not know yet. The checks measure whether evidence is real, not whether a newcomer learns
something.

**What existed before the challenge?** The challenge opened on 9 December. The repository's first commit is 11
December: a Jira app. The website came on 22 December. The agent and its Sentry tracing were started on 23 December,
and they use the website's scanner.

**Did you use AI to build it?** Yes, Claude Code wrote most of it. Then say what you yourself decided, tried and
checked.

**Did your later changes make it better?** In one way clearly, at a price. Version 41 quotes more of the code under a
claim: on saved claims graded again, an average of 53 of 67 were fully shown, against 38 before. Version 42 also gives
the agent the files the plan says to read first: against version 41, on four repositories with two runs each, it cited 39
of 48 of them instead of 16. The share of claims fully shown fell from 86% to 80%. It is a small sample with nothing
held back.

**Did you ever hold a version back?** Yes. On five repositories that neither was tuned on, version 42 passed a smaller share of claims
than version 40 (56 of 61 against 54 of 55), and it was slower (30 s against 18 s). It never went live.

**And version 44, is it better?** Not at writing: about the same (140 of 154 against 136 of 151). It failed on the first five
repositories, so ten more were run, with all 15 counted. It went live because the check no longer loses or refuses good claims when a
filing is odd, and because the page is clearer.

**What was the best thing tracing found?** That half of the refusals were our own check's fault. In one run the agent filed 11
items, the check saw 4, and no error was raised. On the same 94 filings, refusals fell from 82 to 42.

**What would you do next?** Have a person grade claims, and find out why covering more
files made the claims weaker. Say only the ones you mean.

## Where the code is

| Part | Files |
|---|---|
| Downloading and replaying history | `scan/gitclient.js`, `scan/pack.js`, `scan/history.js` |
| Who is who; authorship | `scan/identity.js`, `scan/doa.js` |
| Risk ranking, first week, doubts | `scan/holdings.js`, `web/src/week.js`, `scan/doubts.js` |
| Agent loop and tools | `api/_lib/agent/run.js`, `evidence.js` |
| Check 1 and check 2 | `api/_lib/agent/check.js`, `support.js` |
| Removing names | `api/_lib/agent/scrub.js` |
| Sentry | `api/_lib/agent/sentry.js`, `signals.js`, `web/src/trace.js`, `api/tunnel.js` |
| Server entry and limits | `api/agent.js`, `api/_lib/agent/guard.js` |
| Agent page | `web/agent.html`, `web/src/agent*.js` |

## Check these again when things change

- Saved runs recorded again: every number in sections 2 and 5.
- A newer agent version put on the live site: the live version number in section 5.
- A new design of `/agent`: "The website" in section 3.
- Before you say you saw them, open the dashboard, the monitor's Issue and one conversation in Sentry.
