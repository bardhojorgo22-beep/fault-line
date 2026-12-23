# Validation (measured, including the misses)

## 1. The history reader against real git

`node scan/scripts/verify-against-git.mjs <owner/repo>...` clones the repository (`--filter=blob:none --no-checkout`)
and compares every non-merge commit (changed files, author time, author address) from
`git log --no-renames --raw` with what the website's own reader extracts.

Run on 2026-12-22 (WSL, git 2.53.0, Node 24.22.3):

| Repository | Commits | Non-merge commits compared | File changes compared | Mismatches |
|---|---|---|---|---|
| expressjs/express | 6186 | 5701 | 12072 | 0 |
| pallets/flask | 5566 | 3832 | 9476 | 0 |
| vitejs/vite | 10080 | 10010 | 44618 | 0 |
| django/django | 35210 | 34619 | 156961 | 0 |
| facebook/react | 21883 | 19278 | 147579 | 0 |

The first flask run had **9 mismatching commits**: old commits store folder modes as `040000` (zero-padded), which the
reader treated as "not a folder", so `docs/` looked deleted and re-added. Fixed by reading modes the way git does
(`canonicalMode` in `scan/history.js`, with a test).

## 2. Truck factor against developer-confirmed values

Source: Table I of M. Ferreira, M. T. Valente and K. Ferreira, *A Comparison of Three Algorithms for Computing Truck
Factors*, ICPC 2017 (<https://homepages.dcc.ufmg.br/~mtov/pub/2017-icpc.pdf>). The values were given by the projects'
developers. The paper used the commits available in **August 2015** (flask, netty, chef, ipython) and **September
2016** (requests, tornado). It gives months, not days, so each repository was measured at two cutoffs
(`git rev-list -1 --before=<date>`); both gave the same number every time.

`node scan/scripts/validate-truck-factor.mjs`, run on 2026-12-22 at commit 944fbbb (the authorship rules were fixed
before this was run, and have not been changed to fit it):

| Repository | Cutoffs | Our truck factor | Developers' value | |
|---|---|---|---|---|
| pallets/flask | 2015-08-01, 2015-09-01 | 1 | 1 | match |
| netty/netty | 2015-08-01, 2015-09-01 | 2 | 2 | match |
| psf/requests | 2016-09-01, 2016-10-01 | 2 | 3 | **miss (-1)** |
| chef/chef | 2015-08-01, 2015-09-01 | 3 | 4 | **miss (-1)** |
| ipython/ipython | 2015-08-01, 2015-09-01 | 3 | 5 | **miss (-2)** |
| tornadoweb/tornado | 2016-09-01, 2016-10-01 | 1 | 1 | match |

**Rerun after a bug fix (2026-12-22).** A new test showed that one email address only merged two commits when the git
name was a single word, contrary to the rule described below, so some people were counted twice. After fixing it
(`identityKeys` in `scan/classify.js`), the same command gave the **same six truck factors at every cutoff**; only the
contributor counts fell (for example flask 309 to 299, netty 190 to 178 at 2015-09-01).

3 of 6 match exactly; every miss is on the low side. Treat our truck factor as a rough indicator that can understate
how many people a project depends on.

Differences from the paper's setup that could matter (**not tested**, so none is a confirmed cause):

- The paper removed third-party code with GitHub Linguist. We use our own path rules and also leave out test fixtures
  and changelogs.
- The paper merged authors with the same name or the same address. We merge the same address, the repository's
  `.mailmap`, and the same full name of two or more words.
- We read history with `--no-renames`: a moved file counts as created by whoever moved it.
- We measure today's default branch as it was at the cutoff.

**Looked into on 23 December, with nothing changed in the product:** neither our file filters nor the 50% rule explains
all three misses, and following moved files changes only chef (3 becomes 5, past the developers' 4). The measurements
are in [TRUCK-FACTOR-INVESTIGATION.md](TRUCK-FACTOR-INVESTIGATION.md).
