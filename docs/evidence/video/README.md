# Video stills (2026-12-13)

Captured from **production 2.1.0** on our dev site, mostly in the demo company (fictional names only). Every image is cropped below the Jira top bar, so it shows no address bar, site name, account email or avatar. Window viewport: 986 × 672 px, cropped to 986 × 615.

| File | Scene |
|---|---|
| `01-not-scanned-screen.png` | "This site has not been scanned yet" with **Scan this site** and **View the demo company** |
| `02-scan-in-progress.png` | "Scanning this site…": page links 320 of 1000 · 1000 work items so far (a real scan, no names on screen) |
| `03-overview-headline-and-person-selector.png` | Demo overview: headline, map, resilience 67 with its one-line explanation, scenario presets, the person list ("hidden single points of failure") |
| `04-cascade-start-priya.png` | Priya Raman scenario at day 0: the cascade starts |
| `05-cascade-end-headline-priya.png` | Same scenario at day 36: 13 of 15 due dates missed. Headline, tiles 14 / 25 / 15, impact 18.9, 67 → 59 |
| `06-tooltip-person-node.png` | Hover tooltip on Priya Raman: role, team, "Only person on 18 open item(s)" |
| `07-handover-suggestions.png` | Heal → Suggest handovers: backups per item, 67 → 71, stalled 14 → 11, missed 15 → 12 |
| `08-capability-panel.png` | About → Capabilities on this site: core available, rovo available, teamworkGraphWrite not_enabled, mcp unknown |
| `09-agent-answer-find-fragile-spots.png` | Rovo agent answer with the SYNTHETIC/HEURISTIC notice and 67/100, Priya Raman 18.9 |
| `10-team-platform-scenario.png` | Team scenario: 26 / 27 / 26, impact 29.8, 67 → 48 (the same numbers the agent gave) |

**Not captured as a still, and why:**
- **Handover tasks created in Jira:** demo-company handovers can't be created (there are no real items), and creating them on the dev site would put tasks on real work. Use the existing labelled run on the Jira-only site instead: `../2026-12-13-link-9-handovers-created.png`.
- **Person selector with keyboard focus:** production 2.1.0 doesn't have the keyboard fix yet. Development 6.5.0 shows it: `../2026-12-13-keyboard-focus-person-row-6.5.0.png`.
- **Scan finished on "This site":** it shows real people on our dev site, so it isn't used. Note for recording: when a scan finishes while the demo company is open, the page switches itself to "This site". Switch back to the demo company before you film.
