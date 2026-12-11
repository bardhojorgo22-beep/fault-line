# Fault Line: plan

Deadline: Tue Dec 22 2026, 12:00 Pacific (21:00 Tirana). Solo entry, Codegeist 2026.
Category (to revisit after the spikes): Apps for Business Teams. Bonus targets: Best Agents, Best Atlassian MCP app, Best Teamwork Graph integration.

Review gates: after spikes (stage 1), after stage 5 (mid-point check), and at feature freeze (called by Jarvis).
Branches: `main` holds the core. Stretch work goes on `stretch/healing`, which is merged only after a fresh clone, install and run passes end to end and is logged in DEVLOG.

## Stages

- [ ] 1. Setup and spikes (environment, token and login, repo, dev site, scaffold, spikes S1 to S8 in SPIKES.md)
- [ ] 2. Data model and the synthetic "Northwind" seed generator
- [ ] 3. Cascade engine, tests, explainable reason chains
- [ ] 4. Rovo agent with actions
- [ ] 5. MCP tools and Teamwork Graph read/write
  - [ ] MID-POINT CHECK: "if a judge only saw this, would it stand out?" Give an honest answer, and upgrade the plan if the answer is no.
- [ ] 6. Hero view: the org x-ray (calm dark map, fragile spots glow red)
- [ ] 7. Cascade animation (shockwave), time scrubber, click-to-explain, preset scenarios
- [ ] 8. STRETCH (branch `stretch/healing`): healing loop with human approval (handover doc in Confluence, backup suggestions, Jira tasks), before/after resilience score, Jira issue and Confluence page panels, weekly scheduled scan
- [ ] 9. Polish, clean-site install test, README and judge setup instructions
- [ ] 10. Video support and submission text (Jarvis writes them; Ultron checks that every claim is true)

## Stage 1 checklist

- [x] A. Node and Forge CLI in WSL
- [ ] B. Atlassian API token and `forge login` (done by Joani)
- [x] C. Public repo `bardhojorgo22-beep/fault-line` with MIT license
- [x] D. Dev site (Forge demo site via `forge site provision`, active until 2027-03-11)
- [ ] E. Scaffold and spikes S1 to S9 (S9 = graceful degradation when Rovo / MCP / Teamwork Graph are missing on a judge's site)
- [ ] F. Summary and review gate
