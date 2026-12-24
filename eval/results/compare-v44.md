# Version 44 (`next/v44`) against the live version 40

Written before any run of version 44, 24 December at 13:18 Tirana. It does not change the rule for version 43 in
`compare-v43.md`, which stays as committed.

- **Repositories**: the same five as for version 43 (set `fresh2`), one run each, made on the same day after the runs of
  versions 40 and 43. Nobody has looked at them while changing version 44. Same harness, contributor and frozen grader.
- **Rule:** version 44 is worth proposing if it passes at least as large a share of claims as version 40 and shows no new kind
  of error. A failed run counts as an error. No run is repeated.
- **One thing that makes it harder for version 44:** it reads claims that version 40 loses without counting them (a list
  filed as `"how_it_works` with a stray mark, `AGENT_LOG.md` §48), so claims that would have vanished can now be refused. The
  number of such claims in version 40's and 43's filings is read from their traces and reported beside the shares.
- **Also reported:** share fully shown, how many runs filed a second time, agent time, input tokens.
- Putting it on the live site needs Joani's yes.
