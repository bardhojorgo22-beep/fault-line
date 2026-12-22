# Patch notes: Fault Line, "Unfinished Business" week (21-27 December 2026)

Starting point: `50f221a` (2026-12-13). Fault Line was a Jira-only Atlassian Forge app.

## Added
- **A public website**, <https://fault-line-alpha.vercel.app>: no Atlassian account needed.
  - Two maps of the files side by side: today, and without one person, with the failure playing tile by tile.
  - Live scans of public GitHub repositories with progress, or five saved examples (flask, requests, tornado, express,
    click; licences checked, no names, no code stored).
  - The Tarnwick Labs demo company from the Jira app, running entirely in the browser.
  - Names are off by default; on a live scan you can switch them on.
  - Works on a phone.
  - The failure travels visibly along import links; point at a slowed file to see the path back to the stalled one.
  - Every person's scenario has its own link to share.
  - "How it got this way": truck factor and the share of one-author files at the end of each year.
- A scanner for public GitHub repositories (`scan/`): reads the full history over the git protocol (commits and folder
  listings, plus source files to find imports). No GitHub token, no git binary.
- Degree-of-authorship ownership (Avelino et al.) and truck factor, with hand-worked tests.
- Import links between files (JavaScript/TypeScript, Python, Go, Rust, Java/Kotlin, C/C++, Ruby), so a failure can
  spread along real dependencies.
- A handover plan per risky folder: who is flagged and why, a suggested successor, files to write down first, and a
  checklist.
- Checks against real git and against developer-confirmed truck factors (`docs/VALIDATION.md`, misses included).
- An optional engine edge for "has worked on this but doesn't hold it", used only for backup suggestions.

## Changed
- "After the handover" shows the departure again once every file in the plan has a second person, and says what the
  first three folders alone would achieve.
- The engine can name edge types in its explanations and can treat "depends on a stalled item" as a delay instead of a
  stop. Both are off for Jira, which behaves as before.

## Fixed
- A commit dated 1970 made requests show its history as starting on "null".
- One person using one email address under two names was counted as two people.
- A git name that is itself an email address could have been shown when names were switched on.
- Old repositories with zero-padded folder modes were read as if folders had been deleted and re-added.
