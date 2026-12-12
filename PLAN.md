# Fault Line: plan

Deadline: Tue Dec 22 2026, 12:00 Pacific (21:00 Tirana). Solo entry, Codegeist 2026.
Category: **Apps for Software Teams** (decided by Jarvis 2026-12-12; was Apps for Business Teams). Bonus targets: Best Agents, Best Atlassian MCP app, Best Teamwork Graph integration.
Demo company: **Tarnwick Labs** (decided 2026-12-12; `ORG_NAME` in app/src/engine/org.js; was Halden Works, and before that Northwind, which older entries below still mention).
**Code freeze: Mon Dec 21 2026, evening (Tirana).** After that: only README, video and submission text.

Review gates: after spikes (stage 1), after stage 5 (mid-point check), and at feature freeze (called by Jarvis).
Branches: `main` holds the core. Stretch work goes on `stretch/healing`, which is merged only after a fresh clone, install and run passes end to end and is logged in DEVLOG.

## Stages

- [x] 1. Setup and spikes (review gate passed 2026-12-11; S3 OAuth and S9 no-Rovo test still open) (environment, token and login, repo, dev site, scaffold, spikes S1 to S8 in SPIKES.md)
- [x] 2. Data model and the synthetic "Northwind" seed generator (done 2026-12-11; app/src/engine)
- [x] 3. Cascade engine, tests, explainable reason chains (done 2026-12-11; test and CLI output in DEVLOG)
- [x] 4. Rovo agent with actions (done 2026-12-12: five actions, tested in Rovo Chat and via MCP)
- [x] 5. MCP tools and Teamwork Graph read/write (2026-12-12: MCP, graph write and team read DONE; MID-POINT CHECK given, see DEVLOG)
  - [ ] MID-POINT CHECK: "if a judge only saw this, would it stand out?" Give an honest answer, and upgrade the plan if the answer is no.
- [x] 6. Hero view: the org x-ray (calm dark map, fragile spots glow red)
- [x] 7. Cascade animation (shockwave), time scrubber, click-to-explain, preset scenarios
- [~] 8. STRETCH (branch `stretch/healing`; 2026-12-12: backup suggestions, before/after score and approved Jira handover tasks DONE; Confluence handover doc, panels and weekly scan NOT done): healing loop with human approval (handover doc in Confluence, backup suggestions, Jira tasks), before/after resilience score, Jira issue and Confluence page panels, weekly scheduled scan
- [ ] 9. Polish, clean-site install test, README and judge setup instructions
  - [x] APPROVED and DONE 2026-12-12: the demo-data picker defaults to "Choose a project…"; Continue stays disabled until a project is picked; it lists only projects the user can create work items in (all pages, plus a CREATE_ISSUES check at start); a confirmation step shows the project key, name and counts; the dialog uses the org stored with the job.
  - [x] DONE 2026-12-12 (diagnostics for the leftover-scan investigation): scan provenance (`startedVia`, resume times, `scan:history`) and a visible "resumed" notice.
- [ ] 10. Video support and submission text (Jarvis writes them; Ultron checks that every claim is true)

## Stage 1 checklist

- [x] A. Node and Forge CLI in WSL
- [ ] B. Atlassian API token and `forge login` (done by Joani)
- [x] C. Public repo `bardhojorgo22-beep/fault-line` with MIT license
- [x] D. Dev site (Forge demo site via `forge site provision`, active until 2027-03-11)
- [x] E. Scaffold and spikes S1 to S9: scaffold done, deployed and installed; S1, S5, S6 (local), S7, S8 PASS; S2, S3, S4, S9 partly open (need sign-in, admin toggles, OAuth)
- [x] F. Summary and review gate (accepted by Jarvis)

## Permission model (2026-12-12, Jarvis step 1): done
- Answers are filtered to the caller's browse lists (Jira, read at scan time) plus a live per-caller page check (Confluence). With no caller identity, there is no site data.
- Findings: USER principals = the intersection of the browse lists of every item mentioned.
- PROPOSAL (scope change, NOT deployed): add `read:content.permission:confluence` so pages can be checked for any user (needed for page-based findings and for proving page filtering with two users). Without it, pages are checked only for the person asking, and pages never appear in published findings. Jarvis decides.

## BLOCKED ON JOANI (do these first when back)

1. ~~**MCP OAuth consent (finishes S3).**~~ DONE by Joani 2026-12-12; S3 PASS. In a Claude Code session in `C:\Users\HP`:
   - type `/mcp`, choose **fault-line**, then **Authenticate**.
   - A browser tab opens on Atlassian's consent screen. Pick the demo site, review the scopes and the tool "Simulate outage", then click **Accept/Allow**.
   - Back in Claude Code, `/mcp` should show fault-line as connected. Then tell Ultron, who will call the tool and log the result.
   - Note: the admin toggle is already done ("Expose tools to MCP-compatible apps: Enabled").
2. Nothing else is blocked right now. The browser was already signed in to the demo site, so the in-Jira probes and the connector setup are done.

## Plan changes from the spikes (APPROVED 2026-12-11)

1. **Backbone = Jira and Confluence REST + KVS.** Every person-work relationship we need is readable through GA REST (S5). The Teamwork Graph is a bonus layer: read-only as the user (no `asApp`), Preview, and writes limited to predefined object types (S4).
2. **Teamwork Graph write plan:** publish findings as predefined **Document** objects associated with the Jira work items they cover (documented shape). Custom "backup for" relationship types are unproven; test them, and if they are rejected keep "backup for" in our store and say so honestly.
3. **One action set, three surfaces:** `simulate_outage`, `who_can_cover` and `explain` are `action` modules shared by the Rovo agent *and* `rovo:mcp`, with `app.rovo` metadata included.
4. **No Forge LLM API:** it has no free allowance. Natural language comes from Rovo, billed to the customer org.
5. **Storage = KVS + custom entities**; long scans run as async event chains (900 s each).
6. **Full-page view = `jira:globalPage` with `layout: blank`** (GA), not the Preview `global:fullPage`.
7. **Synthetic Northwind is mandatory** (judges' sites may be nearly empty, and apps can't create people). The demo site's real seeded data (25 projects, 75 people) lets us also prove "live" mode.
8. **Capability panel** (S9): Rovo, MCP, Teamwork Graph and connector each shown as Available / Not enabled / Unknown. The core never depends on them.
9. **Scope hygiene:** granular Confluence scopes (v2 rejects classic ones at runtime), bounded JQL, and scopes frozen before the judges' link (scope changes force a major-version upgrade).
10. **Remove the spike web trigger** before the judges' build (it blocks Runs on Atlassian eligibility).
