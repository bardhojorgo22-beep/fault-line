# Patch notes: Fault Line, "Unfinished Business" week (21-27 December 2026)

Starting point: `50f221a` (2026-12-13). Fault Line was a Jira-only Atlassian Forge app.

## Added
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
- The engine can name edge types in its explanations and can treat "depends on a stalled item" as a delay instead of a
  stop. Both are off for Jira, which behaves as before.

## Fixed
- One person using one email address under two names was counted as two people.
- A git name that is itself an email address could have been shown when names were switched on.
- Old repositories with zero-padded folder modes were read as if folders had been deleted and re-added.
