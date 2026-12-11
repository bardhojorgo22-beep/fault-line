# DEVLOG (append-only)

Rules: every entry has a timestamp (Europe/Tirana), the real command, the real output (trimmed but never invented), and the result.

---

## 2026-12-11 · Stage 1A · Environment check

Command (from PowerShell):
```
wsl -l -v; wsl -- bash -lc "uname -a; cat /etc/os-release | head -3; which node; node --version; npm --version; ..."
```
Output (trimmed):
```
 * Ubuntu          Stopped   2
   Ubuntu-24.04    Stopped   2
Linux DESKTOP-AKUT9S6 6.18.58.1-microsoft-standard-WSL2 ... x86_64 GNU/Linux
PRETTY_NAME="Ubuntu 26.04.1 LTS"
bash: line 1: node: command not found
10.9.3
gh version 2.46.0 (2025-12-13 Ubuntu 2.46.0-4)
git version 2.53.0
```
Result: WSL default distro is Ubuntu 26.04.1. No `node` on the PATH inside WSL. nvm is present in `~/.nvm`. The `npm` 10.9.3 that answered is the **Windows** npm reached through `/mnt/c` (see next entry).

## 2026-12-11 · Stage 1A · Mistake: Forge CLI went to the Windows npm

Command:
```
wsl -- bash -lc '... . "$NVM_DIR/nvm.sh"; nvm install 22 ...; npm install -g @forge/cli; forge --version'
```
Output (trimmed):
```
bash: line 1: /nvm.sh: No such file or directory
bash: line 1: nvm: command not found
/mnt/c/Program Files/nodejs//npm
added 811 packages in 1m
/mnt/c/Users/HP/AppData/Roaming/npm/forge: 15: exec: node: not found
```
Result: FAIL. PowerShell quoting removed `$NVM_DIR`, so nvm never loaded and the Windows npm installed `@forge/cli` into the Windows global folder. Fix: removed it from Windows (`npm uninstall -g @forge/cli` gave `removed 811 packages in 6s`, and `forge.cmd` no longer exists). From now on WSL commands run from script files (`wsl -- bash script.sh`) so no quoting is lost.

## 2026-12-11 · Stage 1A · Node and Forge CLI inside WSL

Script:
```
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
nvm install 22 | tail -4; nvm alias default 22
node --version; npm --version; which npm
npm install -g @forge/cli | tail -4
which forge; forge --version
```
Output (trimmed):
```
nvm: 0.40.3
Now using node v22.24.0 (npm v10.9.9)
node: v24.22.3  npm: 11.19.1  npm path: /home/hp/.nvm/versions/node/v24.22.3/bin/npm
added 718 packages in 11s
forge path: /home/hp/.nvm/versions/node/v24.22.3/bin/forge
16.1.0
```
Result: PASS. Node v24.22.3 was already installed through nvm and stayed active, because `nvm install 22` ran in a pipe subshell. Node 24.x is allowed, so we standardize on it: `nvm alias default 24`, which `nvm ls` confirms as `default -> 24 (-> v24.22.3 *)`. Forge CLI **16.1.0**, installed without sudo under the nvm prefix.

## 2026-12-11 · Stage 1C · GitHub auth check

Command: `gh auth status; git config --global user.name; git config --global user.email`
Output (trimmed):
```
✓ Logged in to github.com account bardhojorgo22-beep (/home/hp/.config/gh/hosts.yml)
- Token scopes: 'gist', 'read:org', 'repo', 'workflow'
Joani
```
Result: PASS. gh is already authenticated as the target account, and nothing was needed from Joani.

## 2026-12-11 · Stage 1 · Rules page

Tried to fetch https://codegeist2026.devpost.com/rules automatically and got `HTTP 403 Forbidden`. Result: BLOCKED for automated fetch. The rules must be read in a browser.

## 2026-12-11 · Stage 1C · Public repo created

Command:
```
git init -b main; git add -A; git commit -m "Initial commit: MIT license, README, PLAN, DEVLOG"
gh repo create bardhojorgo22-beep/fault-line --public --source . --remote origin --push
gh repo view bardhojorgo22-beep/fault-line --json url,visibility,licenseInfo
```
Output:
```
https://github.com/bardhojorgo22-beep/fault-line
 * [new branch]      HEAD -> main
{"licenseInfo":null,"url":"https://github.com/bardhojorgo22-beep/fault-line","visibility":"PUBLIC"}
```
Result: PASS. The repo is public and the MIT LICENSE file is committed. `licenseInfo` was still null right after the push; GitHub detects licenses asynchronously, so recheck.

## 2026-12-11 · Stage 1A · Confirm the stray Windows-side Forge CLI is gone

Command (PowerShell):
```
Get-Command node, npm, forge; npm ls -g --depth=0
Test-Path "$env:APPDATA\npm\forge.cmd"; Test-Path "$env:APPDATA\npm\node_modules\@forge"
```
Output:
```
node -> C:\Program Files\nodejs\node.exe
npm -> C:\Program Files\nodejs\npm.ps1
forge -> NOT FOUND
C:\Users\HP\AppData\Roaming\npm
+-- @github/copilot@1.0.65
`-- vercel@68.5.0
forge.cmd exists: False
forge folder exists: True
```
`npm uninstall` had left an **empty** `@forge` folder behind, so it was not fully gone yet. Follow-up:
```
items inside: 0
after removal, exists: False
```
Result: PASS. There is no Forge CLI on the Windows side now: no package in the global list, no `forge.cmd` shim, no `@forge` folder.

## 2026-12-11 · Stage 1A · Which Node/npm/forge each shell uses

| Shell | node | npm | forge |
|---|---|---|---|
| PowerShell (Windows) | `C:\Program Files\nodejs\node.exe` v22.20.0 | `C:\Program Files\nodejs\npm.ps1` 10.9.3 | NOT FOUND |
| Git Bash (Windows) | `/c/Program Files/nodejs/node` v22.20.0 | `/c/Program Files/nodejs/npm` | NOT FOUND |
| WSL Ubuntu, interactive login shell (`bash -lic`) | `/home/hp/.nvm/versions/node/v24.22.3/bin/node` v24.22.3 | `.../v24.22.3/bin/npm` 11.19.1 | `.../v24.22.3/bin/forge` 16.1.0 |

`type -a npm` in WSL also lists `/mnt/c/Program Files/nodejs/npm` **after** the nvm one. A plain non-login `bash -c` that does not source nvm falls through to that Windows npm, which caused the earlier mistake. Rule: **all project commands run in WSL, with nvm loaded** (`. ~/.nvm/nvm.sh` in every script).

## 2026-12-11 · Stage 1B · `forge whoami` hangs, not logged in yet

Script: `timeout 45 forge whoami --verbose </dev/null` (WSL, nvm loaded)
Output:
```
FORGE_EMAIL set:   FORGE_API_TOKEN set:
ls: cannot access '/home/hp/.forge': No such file or directory
ls: cannot access '/home/hp/.config/forge': No such file or directory
--- keyring bits:
/usr/bin/dbus-launch
DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus
--- timeout 45 forge whoami --verbose </dev/null
(no output; the whole call was still running after 90 s and was stopped)
```
Result: BLOCKED. There are no stored credentials and no env vars. `secret-tool` and `gnome-keyring-daemon` are not installed, so no Secret Service sits on the D-Bus session. A known WSL problem is that the CLI blocks when it tries to reach the OS keychain. Decision: authenticate with the `FORGE_EMAIL` / `FORGE_API_TOKEN` environment variables, kept in `~/.config/fault-line/forge.env` (chmod 600, outside the repo), instead of the keychain. This waits on Joani creating the API token.

## 2026-12-11 · Stage 1 · Rules notes

Jarvis read the rules page in a browser and supplied the facts. They are recorded in `RULES-NOTES.md`, marked "re-check before submitting". New spike **S9 (graceful degradation)** added to the stage 1 list.

## 2026-12-11 · Stage 1E · Spike research (docs) while login was pending

Read the Forge, Rovo, MCP, Teamwork Graph, scopes and limits docs on developer.atlassian.com, all HTTP 200 except: `/platform/forge/forge-pricing/` returned 404 (the real page is `/forge-platform-pricing/`), and the Jira/Confluence REST reference pages rendered empty in the fetcher. Findings, with page names and dates, are in `SPIKES.md` and marked **DOCS**.

## 2026-12-11 · Stage 1E · S5 `forge lint` attempt

Command: `cd spikes/s5-scopes && npm install && forge lint` (manifest declares `scopes: []`)
Output:
```
@forge/api: 8.6.0
Error: Not logged in. Run forge login, or set the FORGE_EMAIL and FORGE_API_TOKEN environment variables before trying again.
lint exit=1
```
Result: BLOCKED at the time (login missing). To be rerun now that login works.

## 2026-12-11 · Stage 1E · S6 300-node canvas graph (local)

Commands: `cd spikes/s6-graph && npm install && npm run build`, then `npx vite preview --port 4173`, opened in Chrome. Results read from `window.__s6` after about 30 s.
Build output:
```
build/index.html                  0.43 kB │ gzip: 0.30 kB
build/assets/index-C4noVypL.css   0.21 kB │ gzip: 0.18 kB
build/assets/index-DlyCJ5-a.js   16.92 kB │ gzip: 6.92 kB
total bytes: 17553   files: 3
```
(The `d3-force` version line errored because the package doesn't export `package.json`; cosmetic. `npm ls` shows `vite@7.3.8`.)
Run 1:
```
"nodes":300,"links":397,
"simulating":{"avgFps":100,"frames":1379,"p95FrameMs":7.1,"worstFrameMs":4137.8},
"settled":{"avgFps":143.1,"frames":2671,"p95FrameMs":7.1,"worstFrameMs":27.9}
ua: Chrome/159.0.0.0 (Windows), viewport 2048x905 @ DPR 0.9375, visibility "visible"
```
Run 2 (after reload):
```
"simulating":{"avgFps":93.2,"frames":1356,"p95FrameMs":7.1,"worstFrameMs":1006.8},
"settled":{"avgFps":143.5,"frames":3001,"p95FrameMs":7.1,"worstFrameMs":34.8}
```
Result: PASS locally. Measured outside the Atlassian iframe; to be re-measured inside `jira:globalPage`. The single long frame in each simulating phase is unexplained (it coincides with load and the automation tool attaching).

## 2026-12-11 22:15 · Stage 1B · Login confirmed

Script: `. ~/.config/fault-line/forge.env; forge whoami` (file mode `-rw-------`, outside the repo)
Output:
```
FORGE_EMAIL set: yes  FORGE_API_TOKEN set: yes
Logged in as <name masked> (<email>)
```
Result: PASS. All WSL scripts source the creds file through a shared `env.sh` and never print it.

## 2026-12-11 22:18 · Stage 1D · Demo site

Command: `forge site provision --non-interactive`
Output:
```
Provisioning your demo site...
ℹ Status: RUNNING
Provisioning timed out. You can close this window — the job will continue in the background.
exit=0
```
Rerun at about 22:30:
```
✔ You already have a demo site. Here are its details:
│ Site name      │ Site URL                             │ Status │ Expires    │
│ <masked>       │ https://<masked>.atlassian.net       │ active │ 2027-03-11 │
```
Result: PASS. We used a **demo site** (`forge site provision`), not a go.atlassian.com/cloud-dev developer site. No payment prompt. It expires 2027-03-11, well after judging. The site name is masked in this public log.

## 2026-12-11 22:32 · Stage 1E · `forge create` needs a Developer Space + terms

Command: `forge create --non-interactive -t no-such-template probe-app` (and the same with `--personal`)
Output (identical for both):
```
Error: [MISSING_INPUT] Missing required inputs for non-interactive mode.
 • -s, --developer-space-id <Developer Space id>   find one with: forge developer-spaces list --json
 • -y, --accept-terms                              accepts the Developer Terms, Privacy Policy and usage pricing
```
`forge developer-spaces list` gave: `You are not currently a member of a Developer Space.`
`forge developer-spaces create --help` gave: `creates a Developer Space, making you its admin and billing admin`
Result: BLOCKED on Joani's decision. Creating a space makes Joani billing admin, and app creation requires accepting the Developer Terms, Privacy Policy and usage pricing.

## 2026-12-11 22:24 · CORRECTION to two entries above

The entries "Stage 1D · Demo site" and "`forge create` needs a Developer Space" give clock times of "about 22:30" and "22:32". **Those times were my estimates and they are wrong.** The real clock (from `date -Is` in the next script) was `2026-12-11T22:24:41+01:00` when the Developer Space was created, so both earlier steps happened before 22:24. The outputs in those entries are real; only the times were wrong. From now on, every entry takes its time from a `date -Is` line in the same script.

## 2026-12-11 22:24 · Stage 1E · Developer Space created (Joani approved in chat)

Command: `forge developer-spaces create "Fault Line" --json --non-interactive`
Output:
```
2026-12-11T22:24:41+01:00
Creating a Developer Space makes you its admin and the billing admin for its linked transaction account. As the admin, you'll be responsible for managing access and paying for any usage charges.
{ "id": "7cac79a1-f96a-4063-802e-6ce39ab78b98", "name": "Fault Line" }
```
Result: PASS, with no payment method requested.

## 2026-12-11 22:24 · Stage 1E · App scaffolded

Command: `forge create fault-line -t blank -d app -s 7cac79a1-… --accept-terms --non-interactive`
Output (trimmed):
```
2026-12-11T22:24:59+01:00
✔ You are contributing to this Developer Space: Fault Line.
✔ Terms accepted. Continuing with app creation...
ℹ Registering app
ℹ Creating environments
✔ Created fault-line
We created 3 environments you can deploy to: production, staging, development.
```
Result: PASS. App id `ari:cloud:ecosystem::app/4b1b98e7-d930-432a-a6c5-5b600b7ce319`, runtime `nodejs24.x`.

## 2026-12-11 22:35 · Stage 1E · Spike app: lint, secret, first deploy attempts

- `forge lint` passed except one warning: `The "app.rovo" field is now required when using rovo:skill or rovo:mcp modules. Update your manifest before 5 Jan 2027`. Fixed by adding `app.rovo` (tag, description, keywords), after which it printed `No issues found.`
- `forge variables set --encrypt SPIKE_KEY <value>` failed: `The value of an encrypted variable can't be passed as an argument. Use --read-secret-value`. Rerun with `--read-secret-value < secrets/spike.key` (the file is gitignored), and `forge variables list` shows `SPIKE_KEY ****`.
- `forge deploy` failed: `Bundling failed: Module parse failed: 'import' and 'export' may appear only with 'sourceType: module'` (`npm init` had written `"type": "commonjs"`). Setting `"type": "module"` deployed, but every call then failed at runtime with `TypeError: resolver_out_namespaceObject is not a constructor` (seen in `forge logs`). **Fix:** remove the `"type"` field entirely, the way Forge's templates do.
- `forge lint` in `spikes/s5-scopes` with the placeholder app id: `Invalid ari string … violates … regex`. Fixed by using the real app id (lint only reads).

## 2026-12-11 22:36 · Stage 1E · S5 `forge lint` scope map (manifest declares `scopes: []`)

Output (trimmed to the scope names; 25 errors in total, all `permission-scope-required`):
```
GET /rest/api/3/search/jql requires "read:jira-work"
GET /rest/api/3/issue/{issueIdOrKey}[/changelog|/comment|/watchers|/worklog] requires "read:jira-work"
GET /rest/api/3/issueLinkType, /project/search, /project/{key}/components requires "read:jira-work"
GET /rest/api/3/users/search, /user requires "read:jira-user"
POST /rest/api/3/issue, /issueLink requires "write:jira-work"
POST /rest/api/3/project requires "manage:jira-configuration"
Confluence GET /pages, /pages/{id}, /versions, /likes/users, /children requires "read:page:confluence"
Confluence GET /pages/{id}/footer-comments, /inline-comments requires "read:comment:confluence"
Confluence GET /spaces requires "read:space:confluence"
Confluence GET /wiki/rest/api/user requires "read:confluence-user"
Confluence POST /pages requires "write:page:confluence"; POST /spaces requires "write:space:confluence"
```

## 2026-12-11 22:36–22:38 · Stage 1E · Deploy + install on the demo site

```
✔ Deployed  (development, version 2.0.0)
ℹ … not eligible for the Runs on Atlassian program.  [forge eligibility: "App is using a webtrigger module that can egress data"]
forge install --demo-site -p Jira  -e development --confirm-scopes   → ✔ Install in Jira complete!
forge install --demo-site -p Confluence -e development --confirm-scopes → ✔ Install in Confluence complete!
forge install list → 6b988dff-… │ development │ Site │ <demo-site>: Jira (required) + Confluence │ 2 │ Up-to-date
```
Result: PASS. An app with `rovo:agent`, `action`, `rovo:mcp`, `graph:connector`, `jira:globalPage` and `webtrigger` installs on a Rovo-enabled demo site. The web trigger is spike-only and will be removed, which should restore Runs on Atlassian eligibility (to verify).

## 2026-12-11 22:39–22:43 · Stage 1E · Backend probes through the web trigger (secret header)

- Right after each deploy, some calls still hit the old build and returned `HTTP 424 Failed Dependency` with the old error in the logs. A retry about 20 s later succeeded. Note: rollout is not instant.
- No secret header gives `{"error":"unauthorized"} [http 401]`.
- `op=action&name=Ada` gives HTTP 200, 0.61 s, 5 affected items with reason chains (2 red, 3 amber; longest chain 3 steps). SYNTHETIC data.
- `op=s5` (first run): JQL `order by updated DESC` returned HTTP 400 `Unbounded JQL queries are not allowed here. Please add a search restriction to your query.` Confluence v2 `/pages` and `/spaces` returned HTTP 401 `Unauthorized; scope does not match` with classic `read:confluence-content.all` (which `forge lint` had accepted).
- `op=s4readApp`: `{"error": "TypeError: asWho.requestTeamworkGraph is not a function"}`, so Teamwork Graph is not available on `asApp()`.
- `op=s8`: `jiraCreateIssue {status 201, key CLSD-6}`; Confluence skipped (spaces 401); `POST /project` 401 (scope not declared, expected). A second run created `CLSD-7` (my mistake: I reran the full op). Both are labeled synthetic.
- Fix: JQL `updated >= -3650d order by updated DESC`, plus granular Confluence scopes. `forge deploy` then refused: `This deployment triggers a major version upgrade … Change due to scope modification … Run forge deploy --approve MAJOR_VERSION_RULE`. Rerun with `--approve`: `✔ Deployed … version [3.0.0]`, then `forge install --upgrade` gave `✔ Upgrade complete!` (Jira) and `✔ Site is already at the latest version` (Confluence shares the installation).
- `op=s5` (after the fix), HTTP 200 in 9.8 s:
```
jiraSearch: 200, issues 25, withAssignee 23, withReporter 25, withCreator 25, withIssueLinks 1, withComments 1, assigneeEmailVisible false
issueDetail: changelog 33 entries / 3 authors; comments 1 / 1 author; watchers 2
projects 25 (25 with lead); users 200 (75 human); 16 link types
confluencePages: 200, 25 pages, 25 with authorId, 25 with ownerId, mentionsInBodies 4
pageDetail: versions 1 / 1 author; footer 0; inline 0; likes 0; children 0 (all 200); spaces 15
```
- `op=s8c` (Confluence only): `confluenceCreatePage {status 200, id 2916353}`.

Result: S5 PASS, S8 PASS.

## 2026-12-11 22:44 · Stage 1E · UI probes blocked on sign-in

Opened the app's global page in Chrome. The tab was redirected to `id.atlassian.com/login`. Claude does not type passwords, so I closed the tab. S2 chat, the S4 read as the user, S6 inside the iframe and the S9 `rovo.isEnabled()` check wait for Joani to sign in to the demo site in that Chrome profile.

---
# Session 2 (2026-12-11 night): review gate passed; admin steps, scope freeze, stages 2–3

Jarvis passed on the review approval in chat: plan changes approved; admin changes on **our demo site only** (enable the Fault Line MCP tools, create the connector connection); `claude mcp add` for Atlassian's endpoint only; OAuth consent and any sign-in are Joani's.

## 2026-12-11 ~22:55–23:08 · Admin console (demo site org only)

- Opened admin.atlassian.com in Chrome. **The browser already had a signed-in session**; no password or 2FA was entered by Claude. The org is the demo site's own org.
- **Connector connection.** Path: Connectors → All connectors → Add connector → search "Fault Line" → "Fault Line [development] by third-party" → name "Fault Line spike" → Connect.
  - The page warned "Capabilities … Not declared by the developer" (data permissions, change handling, sync mode). To do: declare `capabilities` in the manifest.
  - Clicking Connect included the standard connector data terms shown on that screen. No card or billing step appeared.
  - Result: "Fault Line [development] by third-party is now connected!", Added on Dec 11, 2026, 11:03 PM GMT+1.
- **MCP tools.** Path: admin → (site) → Connected apps → fault-line (DEV) → View app details → Tools → "Expose tools to MCP-compatible apps: Disabled" → Enable tools → confirm Enable. Result: **"Enabled"**.
  - The support article's path ("Apps > Sites > site > Connected apps") was correct, but the site page sidebar only rendered on a direct load of `/s/<siteId>/access-requests`.
  - Left untouched: the org "Atlassian MCP server" page (domain allowlist, API tokens). That was not part of the approval.
- Cookie banner on the Jira page: chose **Only necessary**.

## 2026-12-11 23:03 · S4 write: hands-on result

`op=s4write&issue=CLSD-6` through the web trigger (output trimmed, connectionId masked):
```
"setObjects": { "success": true, "results": { "accepted": [ { "entityType": "atlassian:document",
   "entityId": { "entityId": "fl-risk-spike-1" },
   "thirdPartyAri": "ari:third-party:…fault-line-connector::document/fl-risk-spike-1" } ], "rejected": [] } }
"setRelationships": {
  "external-document-backup-for-jira-work-item": { "success": false, … "errors":[{"message":"'type' is not valid.","key":"relationship.type.invalid"}] }
  "fault-line-backup-for":                       { "success": false, … "errors":[{"message":"'type' is not valid.","key":"relationship.type.invalid"}] } }
[http 200, 3.81s]
```
Result:
- **Document objects (with an association to a Jira issue) are accepted.**
- **Custom relationship types are rejected** by the server. "backup for" stays in our own store, as planned.
- The connector page showed "Indexed objects 0" right after; indexing may lag. To recheck.

## 2026-12-11 ~23:05 · S2, S4 read, S6 in iframe, S9 probe: hands-on via the spike page in Jira

The page loaded inside Jira at Apps → Fault Line (spike). Panel output (screenshots in `docs/evidence/2026-12-11_*`):
```
s6: nodes 300, links 397, viewport [1216,679,1.25]
    simulating: frames 1316, avgFps 94.7, p95FrameMs 7.1, worstFrameMs 1000.1
    settled:    frames 2341, avgFps 141.2, p95FrameMs 7.1, worstFrameMs 319.6   (first reading)
s9: rovoEnabled true; context { moduleKey "fault-line-page", product "jira:globalPage", environmentType "DEVELOPMENT", license null, theme "light" }
    connector { connectionIdStored true, lastEvent { action "CREATED", at "2026-12-11T22:03:33.598Z", name "Fault Line spike" } }
s4read: twgEchoAsUser { status 200, body: {"errors":[{"message":"You must set an operation name of the shape `[company]_[operation]` with company >= 3 chars and operation >= 4 chars and max length 100", … "DataFetchingException"}]} }
```
- S6 caveat, stated honestly: later readings of the *same* run, taken while my tool scrolled and screenshotted the page, showed settled avgFps falling to 119.3, then 111, 87.3 and 79.5, with worst frames of about 1,007 to 1,016 ms. **p95 stayed 7.1 ms in every reading.** The drops coincide with my automation, but I haven't proven that's the cause.
- S4 read as the user reaches the graph API (HTTP 200), but it needs an operation name like `faultline_echo`. Fixed in the next deploy; re-check pending.
- **S2:** clicked "Open Fault Line agent" (`rovo.open`). Rovo Chat opened the Fault Line agent with the prompt "What happens if Ada Okafor (synthetic) disappears?" and answered:
  - "Note: This data is SYNTHETIC demo data and the model used is a heuristic, not a direct measurement of impact."
  - The red and amber items with reason chains, exactly matching the action output.
  - **S2 PASS.**
- **Honesty finding:** Rovo rendered "Ada Okafor" as a person link to `/people/ari:cloud:identity::user/712020:8675309-ada-okafor`, which is **not a real account id**; the model fabricated it. Fix: the agent prompt now says synthetic people have no accounts, so write names as plain text and never link them. To recheck after deploy.

## 2026-12-11 23:09–23:11 · SCOPE FREEZE: final list, reasoning, upgrade path tested

Final `permissions.scopes` (20):

| Scope | Why (feature) |
|---|---|
| `storage:app` | KVS + custom entities: graph snapshots, scenarios, findings, connector state |
| `read:jira-work` | search, issues, changelog, comments, watchers, issue links, projects (S5, lint-confirmed) |
| `read:jira-user` | display names for account ids |
| `write:jira-work` | STRETCH healing loop: create backup/handover tasks, issue links, assign backups; optional demo-data materialize |
| `read:page:confluence` | v2 pages, versions (editors), likes, children |
| `read:space:confluence` | v2 spaces |
| `read:comment:confluence` | v2 footer and inline comments (commenters) |
| `read:confluence-user` | Confluence user lookup when an id isn't a Jira user |
| `write:page:confluence` | STRETCH: draft handover pages |
| `read:graph:user:atlassian`, `read:graph:team:atlassian` | Teamwork Graph: people, and **teams** for "remove a team" on live sites |
| `read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence`, `read:graph:space:confluence` | Teamwork Graph traversal (intermediate node types need scopes too) |
| `write:object:jira`, `read:object:jira`, `delete:object:jira` | connector: publish findings as Document objects linked to work items; delete them on uninstall or reset |

Deliberately **not** requested:
- Classic `read:confluence-content.all`, `read:confluence-space.summary`, `write:confluence-content` (v2 rejects them at runtime).
- `read:email-address:*` (account ids are enough; privacy).
- `manage:jira-configuration` (we won't create projects; materialize goes into an existing project).
- Any egress.
- `permissions.content.styles: unsafe-inline` (CSS moved to a file; it hurts Runs on Atlassian eligibility).

Modules that need no scopes and will be added later: `jira:issuePanel` and a Confluence page byline or panel (STRETCH), a scheduled trigger (weekly scan), async event queues.

Upgrade-path test on the demo site:
```
forge lint  → approval: This deployment triggers a major version upgrade … Change due to scope modification
forge deploy (no --approve) → The deploy failed due to 1 approval requested.
forge deploy --approve MAJOR_VERSION_RULE → ✔ Deployed … version [4.0.0]
forge install list (before) → 6b988dff-… │ development │ … Jira (required) │ 3 │ Outdated app
forge install --upgrade … --confirm-scopes (23:10:16) → ✔ Upgrade complete!
forge install list (after)  → … │ 4 │ Up-to-date
regression (op=s5, 23:10:52) → {"jira":200,"issues":25,"pages":200,"pageCount":25,"versions":200,"comments":200,"spaces":200}
code-only change → forge lint "No issues found." → ✔ Deployed … [4.1.0] → install list "4 │ Up-to-date"
```
Result:
- All 6 `read:graph:*` scope names are valid (deploy accepted them).
- The upgrade path works.
- Dropping the classic Confluence scopes broke nothing.
- **Code-only changes are minor versions that need no admin action.** The scope list is FROZEN at major version 4.

## 2026-12-11 23:12 · MCP client registered (OAuth pending)

Command shown to the user first, then run:
```
claude mcp add --transport http fault-line https://mcp.atlassian.com/forge/4b1b98e7-d930-432a-a6c5-5b600b7ce319
→ Added HTTP MCP server fault-line with URL: https://mcp.atlassian.com/forge/4b1b98e7-d930-432a-a6c5-5b600b7ce319 to local config
claude mcp list → fault-line: https://mcp.atlassian.com/forge/4b1b98e7-… (HTTP) - ! Needs authentication
```
Result: BLOCKED ON JOANI (OAuth consent). See PLAN.md.
