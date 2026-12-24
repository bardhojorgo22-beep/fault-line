# Patch notes: Fault Line, "Unfinished Business" week (21-27 December 2026)

Starting point: `50f221a` (13 December). Fault Line was a Jira app: to use it you needed an Atlassian site and had to
install it. Now it is also a website: <https://fault-line-alpha.vercel.app>.

**In short:** paste a GitHub repository, see which files only one person has really written, watch what stalls when they
leave, and download a plan for handing it over.

![Before the week: the Jira app, which had to be installed. After, on 23 December: the website mapping pallets/flask, today and without one contributor](docs/evidence/before-after.jpg)

## Added

**Use it on any public GitHub repository**
- Paste `owner/repository`, a GitHub link or an SSH remote and it reads the whole commit history. Public repositories need no account and no token.
- Who has really written each file (degree of authorship, after Avelino et al.), and the truck factor.
- Import links between files (JavaScript/TypeScript, Python, Go, Rust, Java/Kotlin, C/C++, Ruby).

**Private repositories** (sign-in, the repository list and a private scan were used on the live site on 23 December)
- Sign in with GitHub, choose which repositories the app may read (read-only), pick one and scan it.
- Its history and source code are read into the server's memory for the scan and not stored.

**See what a departure does**
- Two maps of the files side by side: today, and without one person.
- The failure travels along import links. Point at a slowed file to see the path back to the stalled one.
- "How it got this way": truck factor and the share of one-author files at the end of each year.
- Every person's scenario has its own link.

**Do something about it**
- A handover plan per folder: who is flagged and why, a suggested successor where someone is close enough, the
  files to write down first and a checklist. Downloadable.
- What the first three folders alone would achieve, and the map again "after the handover".

**Try it without anything**
- Five saved examples (flask, requests, tornado, express, click): licences checked, no names, no code stored.
- The Tarnwick Labs demo company from the Jira app, now running in the browser.
- Laid out for phones (checked at 390 px width).

**Privacy**
- Contributors are numbered, not named. On a live scan you can switch names on. Email addresses are never stored or shown.

**A handover agent** (<https://fault-line-alpha.vercel.app/agent>, from 23 December)
- Pick a public repository and a contributor. An agent (Google Gemini, free tier) reads what only they wrote and drafts
  the handover: what is at risk, what the code does, what to ask before they go and who could take over.
- Every claim cites a file or a commit. A program checks each citation against the repository, then a second model
  checks that the quote shows the claim. What fails goes back once, then is left out and listed.
- Its steps show as it works; two follow-up questions; five saved runs that need no quota.
- Traced with Sentry Agent Tracing: every model call, tool call, wait and check. A saved run shows the spans Sentry
  received.
- Public repositories only. Names and email addresses are removed before anything reaches the model or Sentry (a name
  that appears only inside a file can slip through).
- Limits against abuse, and no live runs in the EU, UK or Switzerland (Google's terms for the free tier).

**Also**
- The tests run on GitHub on every push.
- Above each saved or live run's spans, a few counted lines: writing time, what each check rejected, failed calls and
  waits.
- A brief prints as a document: the brief alone, without the site around it.

## Changed
- The handover plan lists source code first, then tests, tooling and docs; outside source code, folders where nothing
  would stall come last. "Do the first 3 folders" now names them and says what happens to both stalled and slowed files,
  and the plan says how many of the stalled files are source code. Before, the plan for django opened with its release
  notes and the plan for vite with playground apps.
- "After the handover" now has its own headline: what would still stall or slow, and what it costs (how many files a
  second person has to learn). The last tile follows it, and handed-over files are green on the map.
- A line under the headline says what "stalled" and "slowed" mean for a repository.
- The site links to these notes, and the map names many more of its files.
- The engine can name its link types in explanations, can treat "depends on a stalled item" as a delay instead of a
  stop, and can use "has worked on this" to suggest backups. The Jira app uses none of these and behaves as before
  (its 121 tests pass).
- The agent page explains itself on the first screen (24 December): three steps under the title; it opens on a saved
  run where a check threw a claim out, shown beside the trace with what it had quoted; that run's steps fit a
  1280x800 window, with a colour key and a chevron on each row; the trace plays once on arrival, step by step; and three
  real Sentry screenshots show what the drawing is a drawing of.

## Fixed (bugs found in this week's new code while testing it)
- Source files under a `bin/` folder were skipped, which hid real code such as Rust's `src/bin/`. They now count;
  other files there are still left out.
- The site's security policy blocked one font subset (monospace Cyrillic), because the build had inlined it.
- One person using one email address under two names was counted as two people.
- A git name that is itself an email address could have been shown when names were switched on.
- A commit dated 1970 made a project's history start on "null".
- Old repositories with zero-padded folder modes were read as if folders had been deleted and re-added.
- People who had not committed for over a year were suggested as successors.
- The handover plan named people who had barely touched the files as "suggested successor". It now calls them the
  closest active person and says so.
- A signed-out visit to a private repository's link left its name in the server's request logs.
- Choosing a person with the keyboard threw focus back to the top of the page.
- Commits that an AI coding tool signs as itself counted as a person's. In tornado that account was one of the
  contributors, and the saved agent run suggested it as successor. Such commits are now treated like bot commits
  (tornado: 348 files became 323; the other four examples are unchanged).
- Imports could be linked to the wrong file of the same name: flask's page said a one-line test stub was imported by 43 files, and tornado's `import asyncio` went to its own `asyncio.py`. Python imports now resolve as Python would, and Ruby's `net/http` likewise; the examples were rebuilt (flask 210 links to 191, tornado 552 to 506, click 165 to 160).
- Files were shown as stalled although other active people had changed them: the scan passed on only three of the
  people who had changed a file without being its author, often ones long gone. Now everyone still active counts. On
  the saved examples: express 72 stalled became 56, tornado 259 became 211, flask 113 became 108. Suggested
  successors, shares of changes and resilience scores moved with it.
- The checklist gave the work and a code-owner line to the person its own card called barely knowing the files.
- The downloaded plan now opens with what is at stake, the commit and the folders to start with.
- The page now says when files changed only by bots or AI tools are not shown, and when a very large repository's
  imports were read only in part.
- Import links in the other languages, checked on real repositories. In cli/cli a CodeQL test stub declaring the project's own Go module took its imports (454 of 656 Go links wrong); Kotlin's `kotlin.jvm.JvmName` went to a `jvm.kt` (27 links in square/okio); JavaScript imports written inside strings counted (29 in vuejs/core). All three are fixed. Also fixed: `require('../../')` never reached a project's root `index.js` (the saved express example goes from 58 links to 154), and in a large monorepo the workspace packages past the first 80 were not linked (TanStack/query: 2,716 links to 4,337).
- "1 files slow down".
- On a phone, the input's placeholder was cut off and folder names in the handover plan broke in two. The placeholder
  was still cut off at 320 px; there it is now shorter.
- On phones (390 and 320 px) most example buttons and the demo company were off the screen, in a row with no scrollbar.
- At 1280×720 the second map played its departure with only about a third of it on screen. It now waits for most of it.
- Switching names on for a live scan jumped back to the person the page opens on, while the address still named the
  chosen one.
- The demo company's map legend counted pages together with work items, so it read "stalled 20" under "14 work items
  stall".
- "Files left out" counted generated files twice and called images and lock files something else. On a repository too
  large to read whole (django: 849 files over the limit) the page now says the counts are about the files it read.
- "Someone else" listed every other contributor (545 on flask); now only those who hold a file alone.
- Small ones: "1 of 1 files"; a checklist line starting with a small letter; a truck factor axis reading 0, 2, 3; a "not
  hit" key in one colour although unhit files keep three; "Could not map a/undefined" for a half-written address; "Try
  again" after a repository was refused as too large.
- A source file named `history`, `news`, `changes` or `changelog` (`history.js`, `news.py`) was left out as if it were
  release notes. Programs by those names now count. The five saved examples have no such file.
- "Made N% of the counted changes in this folder", on a handover card and in the downloaded plan, left out the
  person's changes to files they are not an author of. On the saved examples 58 of 271 shares were too low (one read
  15% and is 50%). For someone who has left it now says "at least" where the scan cannot know.
- With names switched on, a contributor's git name went into the downloaded handover plan's headings as Markdown, so
  a name could become a link or an image there. The headings now escape it, as the checklist already did.
- One commit dated in the future (a broken clock) counted as the newest day: everybody else then looked inactive,
  nothing looked changed in the last year, and the year-by-year charts ran to that date. Such dates are now ignored
  there, as dates before 1980 already were.
- The agent's check refused a commit citation whose subject holds a quotation mark (`Revert "…"`) when the model
  copied it with JSON's escapes. File quotes already allowed for that; commit subjects now do too.
- The check could accept a suggested successor on the strength of a seventh citation, which it never checks or shows.
- A live scan on the main page that was cut off midway showed the browser's own error ("Unterminated string in
  JSON…", "network error") instead of a sentence.
- Agent requests that asked no model (an answer already saved, a contributor who is not in the repository) still
  used up the day's 60 live runs, which all visitors share.

In the agent, found by testing it and reading its traces ([AGENT_LOG.md](AGENT_LOG.md)):
- A claim could pass with a real quote that showed nothing; the second reader was added for this.
- Citation links pointed up to 11 lines early.
- A second attempt could replace claims that had already passed, and lines not yet read could be cited.
- Tool arguments were blanked in the traces by the name remover.
- The second reader did not fall back to another model, and a model that stalled was asked twice.
- The README's command for running the site crashed on a fresh clone.
- The page could say a second model had read claims that the writer had read itself.
- A successor could be named on the strength of one file; the page now counts how much of the code they have changed.
- The agent saw at most three of a file's non-authors, so counts could be too low.
- The endpoint that forwards the page's trace span filtered attribute names but not their values, so a forged request
  could have put stray text into Sentry. Found by reading the code.

## Known limits
- An estimate from commits: it cannot see reviews, pairing or conversations, and a moved file looks new.
- The truck factor matched developer-reported values on 3 of 6 repositories and was too low on the other 3
  ([docs/VALIDATION.md](docs/VALIDATION.md)).
- Very large histories (over 60 MB to download) are refused.
- The agent's second reader is a model and can be wrong. Live runs depend on a free quota, which runs out.
- Checked in Chrome and Firefox. The main page was also checked in WebKit (the build Playwright ships, which is not
  Safari). Not tried in Safari itself or on a real iPhone.
