# Patch notes: Fault Line, "Unfinished Business" week (21-27 December 2026)

Starting point: `50f221a` (13 December). Fault Line was a Jira app: to use it you needed an Atlassian site and had to
install it. Now it is also a website: <https://fault-line-alpha.vercel.app>.

## Added

**Use it on any public GitHub repository**
- Paste `owner/repository` and it reads the whole commit history. Public repositories need no account and no token.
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
- Works on a phone.

**Privacy**
- Contributors are numbered, not named. On a live scan you can switch names on. Email addresses are never stored or shown.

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

## Known limits
- An estimate from commits: it cannot see reviews, pairing or conversations, and a moved file looks new.
- The truck factor matched developer-reported values on 3 of 6 repositories and was too low on the other 3
  ([docs/VALIDATION.md](docs/VALIDATION.md)).
- Very large histories (over 60 MB to download) are refused.
