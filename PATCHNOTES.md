# Patch notes: Fault Line, "Unfinished Business" week (21-27 December 2026)

Starting point: `50f221a` (13 December). Fault Line was a Jira app: to use it you needed an Atlassian site and had to
install it. Now it is also a website: <https://fault-line-alpha.vercel.app>.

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
- The engine can name its link types in explanations, can treat "depends on a stalled item" as a delay instead of a
  stop, and can use "has worked on this" to suggest backups. The Jira app uses none of these and behaves as before
  (its 121 tests pass).

## Fixed (bugs found in this week's new code while testing it)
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
- "1 files slow down".
- On a phone, the input's placeholder was cut off and folder names in the handover plan broke in two.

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
- Checked in Chrome and Firefox; not in Safari.
