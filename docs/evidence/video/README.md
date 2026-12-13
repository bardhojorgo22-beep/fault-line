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

Added 2026-12-13 ~02:50, **production 2.2.0**, our dev site's labelled demo project HWDS (synthetic items, fictional people). Cropped to the dialog only, because the map behind it is in "This site" mode and shows real account names:

| File | Scene |
|---|---|
| `11-handover-tasks-confirm.png` | "Create 6 handover task(s)?": what gets created, where, labelled `fault-line-healing`, nobody assigned or notified |
| `12-handover-tasks-created.png` | "Created 6 of 6." HWDS-457 … HWDS-462, each linked to its item |
| `13-handover-tasks-removed.png` | About → Handover tasks → Remove: "Deleted 6; kept 0 …; still to do 0" |

The tasks were removed right after; none are left.

**Not captured as a still, and why:**
- **A handover task opened in Jira's issue view:** Jira showed an onboarding survey ("What kind of work do you do?") instead, and I didn't answer it for the account. The REST read-back is in DEVLOG.
- **Person selector with keyboard focus:** taken on development 6.5.0, not re-shot on production: `../2026-12-13-keyboard-focus-person-row-6.5.0.png`. The fix is in production since 2.2.0.
- **Scan finished on "This site":** it shows real people on our dev site, so it isn't used. Since 2.2.0 a scan that finishes while the demo company is open no longer switches the page to "This site".
