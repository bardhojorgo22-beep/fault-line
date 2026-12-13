# Video stills (2026-12-13)

Captured from **production 2.1.0** on our dev site, mostly in the demo company (fictional names only). Every image is cropped below the Jira top bar, so it shows no address bar, site name, account email or avatar. Window viewport: 986 × 672 px, cropped to 986 × 615.

| File | Scene |
|---|---|
| `01-not-scanned-screen.png` | "This site has not been scanned yet" with **Scan this site** and **View the demo company** |
| `02-scan-in-progress.png` | "Scanning this site…": page links 320 of 1000 · 1000 work items so far (a real scan, no names on screen) |
| `04-cascade-start-priya.png` | Priya Raman scenario at day 0: the cascade starts |
| `06-tooltip-person-node.png` | Hover tooltip on Priya Raman: role, team, "Only person on 18 open item(s)" |
| `07-handover-suggestions.png` | Heal → Suggest handovers: backups per item, 67 → 71, stalled 14 → 11, missed 15 → 12 |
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

## Re-captured 2026-12-13 ~04:10 on **production 2.3.0** (the Briefing release)

Our dev site, demo company, Jira sidebar open (app 1216 px wide). Cropped below the Jira top bar and to the app only (no sidebar, address bar, site name, email or avatar): 1216 × 679 px.

| File | Scene | Changed |
|---|---|---|
| `03-briefing-demo-1216px.png` | The Briefing: story, why line with "?", "Who your team can least afford to lose" (Priya Raman 39 … Team Platform (whole team) 53), map underneath, resilience 67 in the side panel | **Replaces** `03-overview-headline-and-person-selector.png` (deleted: that person list no longer exists) |
| `03b-briefing-row-selected-priya.png` | The Priya Raman row highlighted under the pointer, before it is pressed | **New** |
| `05-cascade-end-headline-priya.png` | After pressing the row: Priya scenario at day 56, 15 of 15 due dates missed, 14 stalled. Headline, tiles 14 / 25 / 15, impact 18.9, 67 → 59 | **Replaced** (the old one was day 36 on 2.1.0) |
| `08-capability-panel.png` | About → Capabilities on this site: core available, rovo available, **teamworkGraphWrite available**, mcp unknown | **Replaced** (it said not_enabled before the production connector was connected) |
| `09-agent-answer-find-fragile-spots.png` | Rovo agent next to the page: the same story sentence word for word, "(Ranked by work items affected)", rows with work items affected and no impact score | **Replaced** |
| `14-briefing-why-popover.png` | The "?" detail open after keyboard focus ("It reads assignees, reporters and commenters …"). Taken on **development 6.15.0**, the same code as production 2.3.0 | **New** |

Still valid from 2.1.0 (these screens did not change in 2.3.0): `01`, `02`, `04`, `06`, `07`, `10`; `11`–`13` from 2.2.0.
