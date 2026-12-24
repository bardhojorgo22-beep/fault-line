# Checkpoint: Unfinished Business submission (draft)

Deadline: **Sunday 27 December, 13:00 Tirana** (19:00 ICT). Submit early; it can be edited until then.

| Field | Value |
|---|---|
| Try it | <https://fault-line-alpha.vercel.app> |
| Repository | <https://github.com/bardhojorgo22-beep/fault-line> |
| Starting-point commit | [`50f221a`](https://github.com/bardhojorgo22-beep/fault-line/commit/50f221a3ab12aa51e93504d2c01d726338ef976c) (13 December) |
| Patch notes | [PATCHNOTES.md](../PATCHNOTES.md) |
| Demo video | *to record (shot list below)* |
| Lineage report | *run the command under "Lineage report" below and paste the link* |

## Description (paste and edit)

**What breaks if one person leaves?**

Before this week Fault Line was a Jira app you had to install. Now it is a website. Paste any public GitHub repository
and it reads the whole commit history, shows which files only one person has really written, plays that person's
departure across the real files and their imports, and drafts a folder-by-folder handover plan. No account for public repositories.

**Where it stood at kickoff**

At the starting-point commit [`50f221a`](https://github.com/bardhojorgo22-beep/fault-line/commit/50f221a3ab12aa51e93504d2c01d726338ef976c) Fault Line was a Jira app. To use it you needed an Atlassian site and had to
install it, and it worked only on that site's Jira (and optionally Confluence) data or on the built-in demo company.
There was no website and nothing that read git. The cascade engine, the demo company and playing a departure already
existed; the website runs that engine.

**New this week**
- Live scans of public repositories, five saved examples, and the original demo company, all in the browser
- Private repositories too: sign in with GitHub and choose which ones it may read; nothing is stored
- A map before and after a departure, with the failure travelling along import links
- A handover plan you can download: who is flagged and why, what to write down first, and a successor where someone is close enough
- Truck factor and one-author share year by year
- A handover agent at [/agent](https://fault-line-alpha.vercel.app/agent): it reads what only one person wrote and drafts
  a brief in which every claim cites a file or commit, checked by a program and then by a second model, and traced with
  Sentry. Alongside it: the files ranked by risk, a first week for whoever takes over, and the doubts the person left in
  comments and commit messages
- Laid out for phones (checked down to 320 px width)

**How it was checked** The history reader matched real `git log` with 0 mismatches on five repositories (up to 35,210
commits). The truck factor matches developer-reported values on 3 of 6 repositories and is too low on the other 3.
A separate script found every file quote in the agent's saved runs in the file on GitHub. An earlier version of the agent
ran on 14 public repositories, three times each: 59% of claims (64% on repositories never used for tuning) were shown in
full by their quotes, as judged by a model. A later change was measured against the live version and not shipped, because
it passed fewer claims. Details: docs/VALIDATION.md, eval/ and AGENT_LOG.md §45.

**What it cannot see** It is an estimate from commits: no reviews, pairing or conversations. A moved file looks new.

**Next steps**
- Follow renamed and moved files, so a move no longer makes a file look new
- Explain why the truck factor comes out too low on three of the six checked projects. Four differences from the paper's
  setup are tested in [docs/TRUCK-FACTOR-INVESTIGATION.md](TRUCK-FACTOR-INVESTIGATION.md); none explains it
- Count pull-request reviews as a second sign of who knows a file
- Check keyboard and screen-reader use, and Safari (Firefox was checked on 23 December at desktop and phone width)

Built with AI coding tools (Claude Code for most code, Claude for planning and review); Joani directed, tested and
checked against real git history.

Authorship model: Avelino, Passos, Hora and Valente. Fonts: Bricolage Grotesque, Public
Sans, JetBrains Mono (SIL Open Font License).

## Video shot list (about two minutes)

Never show a private repository. Keep the names switch off. Don't say "first" or "only one of its kind".

| Time | On screen | Say |
|---|---|---|
| 0:00 | The headline | "What breaks if one person leaves your project?" |
| 0:06 | The site with flask; let the failure play | "This is Flask. Black files stall, red ones slow down." |
| 0:20 | Point at `app.py` in the right-hand map | "This one slows because it imports a file that stalled." |
| 0:30 | `docs/evidence/before-after.jpg` | "Before this week, this was a Jira app you had to install." |
| 0:42 | Paste `expressjs/express`, press Map it | "Paste a public repository. This scan is live." |
| 0:55 | The story sentence | "The only author of 79 of these 193 files stopped committing in 2014." |
| 1:05 | Handover plan, open a folder, download | "What to write down first, and who is closest to taking over. Often nobody is, and it says so." |
| 1:25 | "After the handover" switch | "The same departure, once the plan is done." |
| 1:35 | `/agent`, the saved run: point at a claim, its quote and a refused one | "An agent drafts the handover. Every claim quotes the code, is checked twice, and what fails is left out." |
| 1:45 | "How it got this way" (skip if over two minutes) | "And how concentrated it has been, year by year." |
| 1:52 | A phone, then the demo company | "Works on a phone, and with no GitHub at all." |
| 2:00 | docs/VALIDATION.md table | "It is a heuristic. On six projects it matched three and was low on three." |

## Lineage report

The organisers' window, in WSL, in the project folder. The variable in front points at the Claude Code sessions, which
are stored on the Windows side; without it none are found.

```bash
CLAUDE_CONFIG_DIR=/mnt/c/Users/HP/.claude npx --yes uselineage --since 2026-12-21T19:00+07:00 --until 2026-12-27T19:00+07:00
```

Run it after the last change, first with `--dry-run` added. Upload only after reading <https://uselineage.dev/terms>
and <https://uselineage.dev/privacy>.

## Before submitting

- [ ] Video recorded and link added
- [ ] Lineage command above run and report link added
- [ ] Starting-point commit link entered: [`50f221a`](https://github.com/bardhojorgo22-beep/fault-line/commit/50f221a3ab12aa51e93504d2c01d726338ef976c)
- [ ] Open the live site once in a private window and on a phone
- [ ] Rules check: entrants are 13 to 18 with a parent or guardian's permission
