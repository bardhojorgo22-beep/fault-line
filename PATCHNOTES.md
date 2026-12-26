# Patch notes: Fault Line, "Unfinished Business" week (21-27 December 2026)

**Before this week** (commit `50f221a`, 13 December), Fault Line was a Jira app: you needed an Atlassian site and had to
install it. **Now it is also a website:** <https://fault-line-alpha.vercel.app>

## The short version
- **Paste any public GitHub repository** and see which files only one person has really written.
- **Watch what happens when that person leaves:** which files stall, which slow down, and why.
- **Download a handover plan:** what to write down first, and who could take over.
- **Ask the handover agent** ([/agent](https://fault-line-alpha.vercel.app/agent)) for a brief in which every claim cites a
  file or a commit, and is checked.
- **No account needed** for public repositories. Private ones work too, if you sign in with GitHub.

![Before the week: the Jira app, which had to be installed. After, on 23 December: the website mapping pallets/flask, today and without one contributor](docs/evidence/before-after.jpg)

## Added

**The website**
- Paste `owner/repository`, a GitHub link or an SSH remote. It reads the whole commit history.
- Two maps side by side: the files today, and without one person. Point at a slowed file to see the path back to the
  stalled one.
- "How it got this way": how concentrated the project was at the end of each year.
- A handover plan per folder: who is flagged and why, a successor where someone is close enough, the files to write down
  first and a checklist. Then the map again, "after the handover".
- Every person's scenario has its own link.
- Five saved examples (flask, requests, tornado, express, click) and the Tarnwick Labs demo company, which need no
  GitHub at all.
- **Private repositories:** sign in with GitHub and choose which ones the app may read (read-only). Code is read into the
  server's memory for the scan and not stored. Used on the live site on 23 December.
- Who has really written a file is worked out with degree of authorship (Avelino et al.), with import links followed in
  JavaScript/TypeScript, Python, Go, Rust, Java/Kotlin, C/C++ and Ruby.

**The handover agent** (from 23 December, Google Gemini free tier, public repositories only)
- Pick a repository and a contributor. It reads what only they wrote and drafts: what is at risk, what the code does,
  what to ask before they go, and who could take over.
- A program checks every citation against the repository. A second model then checks that the quote shows the claim.
  What fails goes back once, then is left out and listed.
- Alongside the brief: their sole files ranked by risk, a first week for whoever takes over, and the doubts they left in
  comments and commit messages ("I don't really understand why").
- Download the brief, ask two follow-up questions, or open one of five saved runs that need no quota.
- Watch each step as it happens. Every model call, tool call, wait and check is traced with Sentry Agent Tracing, with a
  dashboard and an alert for a used-up daily quota.
- Names and email addresses are removed before anything reaches the model or Sentry. A name that appears only inside a
  file can slip through.
- Limits against abuse, and no live runs in the EU, UK or Switzerland (Google's terms for the free tier).

**Behind it**
- Tests run on GitHub on every push.
- The agent is measured, not only tried: an earlier version ran on 14 public repositories, three times each, and 59% of
  claims (64% on repositories never used for tuning) were shown in full by their quotes, as judged by a model. Raw runs
  are in [`eval/`](eval/).

## Changed
- The agent page explains itself on the first screen: three steps, then a saved run with the check's refusals beside the
  trace, and three real Sentry screenshots.
- The handover plan puts source code first, then tests, tooling and docs. Before, django's plan opened with its release
  notes.
- "After the handover" has its own headline: what would still stall, and what it costs.
- "Stalled" and "slowed" are explained under the headline.
- The Jira app behaves as before; its 121 tests pass.

- **The agent page was rebuilt for someone who has never seen code:** what it is, what to press and why it matters, with a plain
  sentence over the first question. On a phone it is about 7 screens long instead of 15.
- The first question to ask appears as soon as the repository is read, before the agent has finished.
- The handover plan on the main page links to the agent.

## Fixed
Found by testing this week's new code.
- **About half of the claims our check refused were fine.** The Sentry traces showed misspelt field names and comments quoted
  without their marks. On the same 94 saved filings, refusals went from 82 to 42, and 33 items that had been lost without a word
  are now checked. 4,025 quotes altered on purpose: all refused.
- **A follow-up answer could lose all its claims** when the model filed its evidence under another name. The trace named the field.
- **A true quote could crash a run,** if it began and ended in comments with code between them.
- **Names in Chinese, Japanese, Korean and Thai, and usernames in profile links, were not removed** before text went to the
  model and Sentry.
- **Files showed as stalled although other active people had worked on them.** On the saved examples, express went from
  72 stalled files to 56, tornado from 259 to 211, flask from 113 to 108.
- **Imports could point at the wrong file with the same name.** flask's page said a one-line test stub was imported by 43
  files.
- **Commits signed by an AI coding tool counted as a person's,** and the agent suggested one as successor.
- **"Made N% of the changes in this folder" was too low** for 58 of 271 figures on the saved examples.
- **A signed-out visit to a private repository's link left its name in the server logs.**
- **The handover plan suggested people who were long gone,** or had barely touched the files.
- **On phones, most example buttons were off the screen.**
- **In the agent:** a claim could pass with a real quote that showed nothing (the second reader was added for this);
  citation links pointed up to 11 lines early; a second attempt could replace claims that had already passed.

<details>
<summary>Smaller and more technical fixes</summary>

- Source files under `bin/` (such as Rust's `src/bin/`) were skipped, as were files named `history.js` or `news.py`.
- One email address under two names counted as two people; a git name that is an email address could have been shown.
- A commit dated 1970 made a history start on "null"; one dated in the future made everyone else look inactive.
- Folders in very old repositories could read as deleted and added again.
- Imports: a test stub took the links of a whole Go module (cli/cli, 454 of 656), Kotlin names went to a wrong file
  (square/okio), imports inside JavaScript strings counted (vuejs/core), `require('../../')` never reached the root file
  (express: 58 links to 154), and large monorepos were only partly linked (TanStack/query: 2,716 to 4,337).
- The page now says when files changed only by bots or AI tools are hidden, when imports were read only in part, and
  counts left-out files correctly.
- Choosing a person with the keyboard threw focus to the top; switching names on jumped back to another person.
- With names switched on, a git name could become a link or image in the downloaded plan.
- A live scan cut off midway showed the browser's own error instead of a sentence.
- Small wording and layout errors: "1 files slow down", a clipped placeholder, the second map playing off screen, the
  demo company's legend counting pages as work items, a key in one colour.
- The security policy blocked one font subset the build had inlined.
- Agent: tool arguments were blanked in traces by the name remover; a stalled model was asked twice; the page could say a
  second model had read claims the writer read itself; the tool showing who changed a file listed only three; a successor
  could rest on one file, or on a citation that was never checked; a commit subject with a quotation mark was refused;
  requests that asked no model used up the day's live runs.
- Agent: quotes keep their line breaks and show where they were cut; a line inside a comment is marked as one; a page whose
  connection goes silent gives up instead of waiting for ever; one-commit contributors no longer come first to take over.
- The endpoint forwarding the page's trace span filtered attribute names but not their values.
- The README's command for running the site crashed on a fresh clone.

</details>

## Tried and not shipped
- A change that made the agent cover more of the files was compared with the live version on five repositories neither
  had seen. It passed fewer claims (92% against 98%) and was slower, so it was not deployed. Five runs each is a small
  sample ([AGENT_LOG.md](AGENT_LOG.md) §45).

## Known limits
- An estimate from commits: it cannot see reviews, pairing or conversations, and a moved file looks new.
- The truck factor matched developer-reported values on 3 of 6 repositories and was too low on the other 3
  ([docs/VALIDATION.md](docs/VALIDATION.md)).
- Very large histories (over 60 MB to download) are refused.
- The agent's second reader is a model and can be wrong. Live runs depend on a free quota, which runs out.
- Checked in Chromium, Firefox and WebKit (Playwright's build, which is not Safari). Not tried in Safari itself or on a
  real iPhone.
