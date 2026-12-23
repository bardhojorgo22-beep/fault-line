# Why is the truck factor too low on three projects? (measured 23 December)

[VALIDATION.md](VALIDATION.md) records that our truck factor matches the developers' value on flask, netty and tornado
and is too low on requests (2, not 3), chef (3, not 4) and ipython (3, not 5). This is what was tried to explain it.
**Nothing in the product was changed**, and none of these variants reproduces all the developers' values.

```
node scan/scripts/investigate-truck-factor.mjs
```

Each column changes one thing and keeps the rest. Same commits as VALIDATION.md (the later cutoff).

| Project | Developers | Product | Without the generated-file filter | Without vendored files | Code and tests only | Moved files followed |
|---|---|---|---|---|---|---|
| flask `808bf6d` | 1 | 1 | 1 | 1 (none found) | **2** | 1 |
| netty `141d4d0` | 2 | 2 | 2 | 2 (none found) | 2 | 2 |
| tornado `c0f99ba` | 1 | 1 | 1 | 1 (none found) | 1 | 1 |
| requests `7322a09` | 3 | 2 | 2 | **1** (71 files removed) | 2 | 2 |
| chef `5d4d979` | 4 | 3 | 3 | 3 (none found) | 3 | **5** |
| ipython `3ac9be5` | 5 | 3 | 3 | 3 (none found) | 3 | 3 |

"Moved files followed" treats a file that reappears with identical contents under a new path, in the same commit, as
the same file. It is stricter than git's own rename detection, which also accepts edited files.

## What it shows

- **Our file filters are not the cause.** Switching the generated-file filter off changes nothing. Removing vendored
  files only affects requests, and moves it further away. Keeping only code and tests would turn flask into a miss.
- **Moved files matter for chef, and only for chef:** 3 becomes 5, past the developers' 4.
- **The 50% rule cannot be adjusted to fit.** The truck factor is the number of people removed before fewer than half
  of the files have an author. Share of files that still have one, after removing the biggest authors one by one:

  | Project | 0 | 1 | 2 | 3 | 4 | 5 | 6 | A cut-off that would give the developers' value |
  |---|---|---|---|---|---|---|---|---|
  | flask | 100 | 33.2 | 12.2 | 8.7 | 7.1 | 6.1 | 5.1 | above 33.2% |
  | netty | 100 | 53.9 | 31.4 | 28.1 | 24.9 | 22.5 | 20.3 | above 31.4%, at most 53.9% |
  | tornado | 100 | 15.4 | 3.8 | 0.7 | 0.3 | 0 | | above 15.4% |
  | requests | 100 | 55.1 | 23.9 | 18.8 | 13.8 | 10.1 | 7.2 | above 18.8%, at most 23.9% |
  | chef | 100 | 70.5 | 58.6 | 47.5 | 38.8 | 33.3 | 28.4 | above 38.8%, at most 47.5% |
  | ipython | 100 | 81.3 | 59.2 | 41.8 | 24.3 | 15.6 | 11.8 | above 15.6%, at most 24.3% |

  netty needs a cut-off above 31.4% and requests one of at most 23.9%, so no single number gets all six right.
- **chef is a near miss** (47.5% of files still have an author after three people, against a 50% line). **requests and
  ipython are not:** after two and four removals they are at 23.9% and 24.3%.

## Not tested

- The paper's own third-party filter (GitHub Linguist) and its alias merging.
- git's similarity-based rename detection.
- Whether the developers were counting knowledge that commits do not record, such as review or design. That cannot be
  tested from git history.
