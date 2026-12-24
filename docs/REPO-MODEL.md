# How the website models a repository

Everything here is a **heuristic**. It turns commit history into an estimate of who knows what; it is not a measurement
of knowledge, and it says nothing about anyone's worth.

## 1. What is read

- The **full history** of the default branch over git's own HTTP protocol (`scan/gitclient.js`): commits and folder
  listings, no file contents (`filter blob:none`). Never a shallow clone. Public repositories need no token; a private one is read with the signed-in visitor's own.
- To find imports only: source files at the newest commit, at most 2,500 files, about 8 MB, within a 35-second budget.
  If that runs out, the scan finishes with the imports it has.
- `.mailmap`, `package.json` and `go.mod` files.

## 2. Which files count (`scan/classify.js`)

Left out: vendored and build folders (under `bin/`, everything but source files in a known language), lockfiles, binaries, minified and generated files (by name, or because the file
says so in its first lines), recorded test data (`fixtures`, `testdata`, snapshots), changelogs, and any path that
contains an email address. At most 6,000 files are kept (the most active ones).

## 3. Who is who (`scan/identity.js`)

Two commits are by the same person if the repository's `.mailmap` says so, or they share an email address (GitHub
no-reply addresses count as the account), or the same full name of two or more words. Bots are not people. Merge
commits are not counted. Addresses are used in memory for this step only: no result, log or file contains one.

## 4. Who holds a file (`scan/doa.js`)

Degree of authorship, after Avelino, Passos, Hora and Valente:

```
DOA = 3.293 + 1.098*FA + 0.164*DL - 0.321*ln(1 + AC)
      FA = 1 if the person created the file, else 0
      DL = the person's changes to it          AC = everyone else's changes to it
```

A person is an **author** of a file when `DOA >= 3.293` and `DOA > 0.75 x` the file's highest DOA. A file is "held by
one person" when it has exactly one author.

**Truck factor:** remove the person who authors the most files, again and again, until fewer than half of the files have
an author. The number removed is the truck factor. See [VALIDATION.md](VALIDATION.md): it matches developer-reported
values on 3 of 6 repositories and is too low on the other 3.

**Inactive** is a separate flag, not part of DOA: no commit in the 365 days before the repository's newest commit.
An inactive person is never offered as a backup or successor.

## 5. Playing a departure (the same engine as the Jira app, `app/src/engine`)

| Repository | Engine |
|---|---|
| a file | a work item |
| author of the file | `assignee` edge, weighted by DOA |
| changed it, but is not an author | `touched` edge: can back it up, never counts as holding it |
| files that keep changing in the same commits | `relates` edge |
| file A imports file B | `depends_on` edge |
| activity (`3 x changes in the last year + all changes`), code above tests, config and docs | priority |

- A file whose only author leaves **stalls** if nobody active has changed it or anything linked to it; with a backup it
  is **slowed** while they ramp up.
- A file that imports a stalled file is slowed (6 days, 2 fewer at each further step), not stopped: the code is still
  there, it just has nobody who knows it (`REPO_CONFIG` in `scan/repograph.js`).
- A file with no author (knowledge is spread) is shared among those who changed it, so no single person holds it.
- The scan result lists every non-author who is still active, plus three who have left, and counts the rest
  (`files[i].u`). Until 23 December it listed only the three with the highest DOA, often people long gone, so files
  that others were still changing were shown as stalled.
- There are no due dates, so nothing is ever "late". The formulas are in [ENGINE.md](ENGINE.md#engine-model).

## The year-by-year view (`scan/timeline.js`)

For each year, the commits made by the end of it are replayed with the same authorship rules, counting the files that
existed on the main line then. The last year equals today's numbers (checked on flask, requests, express, django).
Earlier years use today's identity merging, ignore rules and generated-file list, so they are what today's rules say
about that history, not what anyone measured at the time.

## 6. The handover plan (`scan/handover.js`)

Folders come in four tiers, by the best file one person holds alone in them: source code, then tests, then tooling and
settings (dot folders, script folders, top-level tool folders, `*.config.*`, migrations), then docs, examples, playgrounds,
demos and benchmarks. Tiers go by path, so they are a heuristic. Source code folders come first; after them, folders
where something would stall without the person come before folders where nothing would, each lot in tier order. Within a
tier: most files stalling, then slowing down, then activity. The website lists at most 60 folders.
The "first 3 folders" sentence is what the engine gives when only those three are handed over. For each folder:

- **Flagged person and why:** how many files only they author, how many they created, their share of counted changes,
  and whether they are inactive.
- **Successor:** active people only, scored `3 x their changes to those files + 2 x other files they author in the folder
  + files they author that are linked by imports or co-changes`. If nobody scores, the plan says so.
  If the top person made at most two changes to those files and authors nothing else in the folder, the plan calls
  them the closest active person, not a successor, says they barely know the files, and the checklist and the
  "after the handover" map give the files to a new owner.
- **Write down first:** the three files most imported, then most recently changed.
- The "after the handover" map assumes every listed file gets a second author: the successor, or a new owner where
  nobody is ready. It brings stalled files to zero by construction when every folder is included; the more useful number is
  what the first three folders alone achieve.

## 7. What it cannot see

Code review, pairing, design discussion, reading, or anything outside the default branch's history. History is read
without rename detection, so a moved file looks new and belongs to whoever moved it. A squash-merge credits one person.
Imports are found by reading `import`-like statements (JavaScript/TypeScript, Python, Go, Rust, Java/Kotlin, C/C++,
Ruby), not by compiling, so some links are missed.

## 8. Limits of the live scan

History download up to 60 MB, unpacking to at most 600 MB and 1 million objects, none over 16 MB; at most 3 million
file changes and 2 million pairs of files over the whole history; 52 seconds in total; two scans at a time per server
instance. A repository past one of these is told it is too large. Measured on the hosted site
on 2026-12-22: express 1.9 s, vite 6.0 s, react 17.6 s, django 24.8 s (django also reaches the 6,000-file and import
limits).
