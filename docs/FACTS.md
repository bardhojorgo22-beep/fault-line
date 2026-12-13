# Fault Line: verified facts for the Devpost text

Each line was checked in the repo, DEVLOG or on the live build. The evidence is next to it. **UNVERIFIED** means it was not checked; don't use it as a fact.
Last checked: 2026-12-13, `main` after the keyboard fix (development 6.5.0). Production runs **2.1.0** (tag `v1.0.1`, `36324bc`); 2.1.0 doesn't include the keyboard fix.

## Product facts

| Fact | Evidence |
|---|---|
| **12 scopes, exactly:** `storage:app`, `read:jira-work`, `read:jira-user`, `write:jira-work`, `read:page:confluence`, `read:space:confluence`, `read:comment:confluence`, `read:confluence-user`, `write:page:confluence`, `write:object:jira`, `read:object:jira`, `delete:object:jira` | `app/manifest.yml` (permissions); DEVLOG 2026-12-13, production 2.1.0 fresh-clone check |
| No outside network access: the manifest lists no external hosts, and the backend calls only Atlassian product APIs through `@forge/api` | `app/manifest.yml`; DEVLOG 2026-12-13, production 2.1.0 check |
| Install needs a **site admin**. No org admin is needed. Confluence is optional (`compatibility: confluence required: false`) | DEVLOG 2026-12-13, install-link test on a Jira-only site; evidence `2026-12-13-link-1-*.png`, `2026-12-13-link-retest-2.1.0-installation-successful.png` |
| `forge eligibility`: production 2.1.0 is "eligible for the Runs on Atlassian program". **No Runs on Atlassian claim until Jarvis confirms.** | DEVLOG 2026-12-13, production 2.1.0 |
| **Tests:** 69 pass, 0 fail. Command: `cd app && npm test` (`node --test` over `src/engine/test` and `src/test`) | Run 2026-12-13 on branch `fix/a11y-keyboard` before merge: `ℹ tests 69 ℹ pass 69 ℹ fail 0` (DEVLOG). Production 2.1.0 was built with 65 |
| **Scan cap: 1000 work items** (`SCAN_CAP = 1000`, the most recently updated first). Confluence: the 100 most recently modified pages (one request with `limit=100`) | `app/src/engine/scanprogress.js`, `app/src/scanstep.js` |
| Progress line: "Scanning (phase): N of M … work items so far". When the site has more than the cap, it adds "capped at the 1000 most recently updated of about M" | `scanProgressText` in `scanprogress.js`; evidence `2026-12-12-scan-progress-in-frame.png` |
| **Largest real scan:** 1000 of about 48,388 work items, 100 pages, 48 people, 1734 edges, 144.9 s | DEVLOG `scanMeta: ms 144855, workItems 1000 of about 48388` |
| **5 Rovo actions:** find-fragile-spots, simulate-outage, explain-impact, who-can-cover (read-only), publish-findings (a write; `actionVerb: CREATE`, so Rovo asks before it runs) | `app/manifest.yml` |
| Live in Rovo chat (development 6.2.0, demo dataset): find-fragile-spots and simulate-outage. Their numbers matched the page exactly (67/100, Priya Raman 18.9, 14 stalled / 25 delayed; Team Platform 26/27/26, 67 → 48) | DEVLOG 2026-12-12 21:24; `2026-12-12-rovo-6.2-*.png`, `2026-12-12-page-6.2-team-platform-matches-agent.png` |
| Live over MCP (development): all five ran. explain-impact and who-can-cover OK. publish-findings on demo gives the designed refusal. publish-findings on site data: "Published 25 finding(s)", 0 rejected (development 6.3.0) | DEVLOG "S3 PASS" and 2026-12-12, publish-findings recheck on 6.3.0 |
| Agent on **production** 2.1.0 (our dev site, Rovo on, demo dataset, 2026-12-13): all 5 actions ran from Rovo chat. find-fragile-spots: 67/100, Priya Raman 18.9, 14 stalled / 25 delayed / 15 at risk / 6 orphaned. simulate-outage (Team Platform): 26 / 27 / 26, 12 orphaned, 67 → 48. explain-impact (PAY-11): stalled from day 0, due 2026-12-24, criticality 7. who-can-cover (PLAT-1): nobody nearby. publish-findings: Rovo asked "Please review" first, then gave the designed refusal for demo data, so nothing was written. **The numbers match the production page** (Priya preset 14/25/15, 18.9, 67 → 59; Team Platform preset 26/27/26, 12 orphaned, 29.8, 67 → 48). The developer console's production invocation metrics for that site list all five action modules | DEVLOG 2026-12-13 item 3; `2026-12-13-prod-2.1.0-rovo-*-demo.png`, `2026-12-13-prod-2.1.0-invocations-by-module-dev-site.png`, `video/10-team-platform-scenario.png` |
| One wording slip by the agent (the model, not our numbers): for PAY-11 it said "a 10-day slip". The action returned "misses its due date 2026-12-24 (day 10)", which means the date falls on day 10 of the horizon | DEVLOG 2026-12-13 item 3 |
| publish-findings writing to the Teamwork Graph on **production** | **UNVERIFIED**: the production connector isn't connected on any site. It was proven on development 6.3.0 (25 published) |
| **Teamwork Graph, today:** publish only. A `graph:connector` writes findings as `atlassian:document` objects linked to the affected Jira work items (`write/read/delete:object:jira`). The app reads **nothing** from the Teamwork Graph; its read scopes were removed so site admins can install it | `app/manifest.yml`; `app/src/graphwrite.js`; DEVLOG 2026-12-12, scope bisect. RULES-NOTES rates this bonus as weak |
| **Judge steps:** `docs/RELEASE.md` part C has **15** steps. Steps 1–7 and 9–11 passed through the real install link; 8 passed in the CLI pre-check of the same build; 12–14 were not run on that site (Rovo off, MCP needs an admin toggle, no second user) | `docs/RELEASE.md` part C; DEVLOG 2026-12-12 and 2026-12-13 |

## What is stored (Forge storage, per site)

| Stored | Evidence |
|---|---|
| The saved scan (gzip-compressed, chunked): work items, people with **account IDs and display names**, pages, links. Kept until the next scan | `app/src/service.js` (`putChunked`), `app/src/scanstep.js`; PRIVACY.md |
| `snapshot:info`, a small summary read first on every load | `scanstep.js` |
| Scan job and history: the last 10 scans, with who started each (account ID) and every resume | `scanstep.js` (`HISTORY`) |
| Demo-data job, plus a log of the handover tasks the app created (last 500), so it removes exactly those | `demoseed.js`, `healing.js` |
| Settings (default dataset), connector connection id, and the last action or MCP call (its name, the time and the names of its input fields, not their values) | `service.js`, `index.js` |

## Storage reads (measured)

| Number | Evidence |
|---|---|
| Forge allowance: 0.1 GB of KVS reads a month. Used Dec 1–12: **0.0594 GB** (59%), before the read cut | Developer console, read 2026-12-12; DEVLOG |
| After the read cut, test harness (1000 work items): one full scan reads 94,396 bytes (was 4,486,439); one cold "This site" load reads 70,245 bytes (was 876,872); a warm load reads 192 bytes | `app/src/test/kvsreads.test.js`; DEVLOG 2026-12-12 21:15 |
| Real compression on our second site: 14,043 chars stored against 89,090 as plain JSON (6.3×), 170 work items | `forge logs`; DEVLOG 2026-12-12 21:15 |
| About 0.6 MB per judge session: an **estimate**, not measured (cold loads only) | DEVLOG 2026-12-12 21:15 |
| Dec 1–13 (console read 2026-12-13 ~02:30 local, "may be up to 1 hour delayed"): KVS reads **0.0619 GB** of 0.1 GB, writes 0.0188 GB, functions 671.7 GB-s of 200,000, charges $0, forecast $0. So +0.0025 GB (about 2.5 MB) of reads since Dec 12, from our own testing. The 1000-item production scan at ~02:25 may not be counted yet | Developer console → Usage and charges; DEVLOG 2026-12-13 item 3 |

## Design and accessibility audit (Duet's pack claims), 2026-12-13

Checked in the code (`app/static/app/src/style.css`, `index.html`, `main.js`) and on the live page (development 6.5.0, demo company).

| Claim | Verdict | What is true |
|---|---|---|
| Design tokens | **PARTLY TRUE** | 12 colour tokens (CSS custom properties in `:root`), used 53 times. But 34 lines still carry hard-coded hex colours (panel and button shades, pill colours, canvas colours in `main.js`). There are no spacing or type tokens. Say "a small colour-token palette", not "a design-token system" |
| Light/dark mode | **FALSE** | Dark theme only. There is no `prefers-color-scheme` rule, and Jira's theme setting is not followed. The page is dark even when Jira is light (seen live). Don't claim it |
| Keyboard use | **PARTLY TRUE, one bug fixed** | Every control is a native `<button>`, `<select>` or range input, so Tab, Enter and Space work, and Escape closes dialogs and leaves a scenario. **Bug (fixed):** the people and work-item rows in the side panel were `<li>` with click only, so the keyboard never reached them. They now have `tabindex="0" role="button"` and Enter/Space (`a11y.js`), plus a visible focus ring. Test: `app/src/test/a11y.test.js`. Seen live: Tab reaches "Priya Raman", and Enter opens her scenario (`2026-12-13-keyboard-focus-person-row-6.5.0.png`). **Still mouse-only:** the nodes on the canvas map (pan and hover). Everything on the map can also be reached through the side-panel lists |
| Contrast | **TRUE for text (WCAG AA)** | Computed ratios for all text colour pairs in the CSS: lowest is 5.04:1 (`--missed` red tile number on its tile), body text 13.5–14.6:1, muted text 6.5–7.0:1, pills 8.3–10.1:1, primary button 6.6:1. All are ≥ 4.5:1. Disabled buttons (opacity 0.5) are exempt and not checked. Canvas labels: light grey on near-black (85% opacity). Not measured with a tool on the rendered page |
| Colour not the only signal | **TRUE** | Each state has a shape too (ring = stalled, hollow = weakened, outer ring = misses due date, ✕ = unavailable). The legend shows them. Evidence `2026-12-12-polish-after-*.png` |
| Reduced motion | **TRUE in code, UNVERIFIED live** | `prefers-reduced-motion` turns off CSS animation, and the canvas skips ripples and shows the end state at once (`main.js` `RM`). The OS setting couldn't be switched from the browser extension |
| Screen-reader labels | **PARTLY TRUE** | The dataset switch is a labelled radiogroup, the headline is a live region, and dialogs have `role="dialog" aria-modal`. The canvas has only an `aria-label`; its content is available as text in the side panel |
