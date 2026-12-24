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

## 2026-12-12T01:37:03+01:00 · STAGE 2 + 3: engine, Northwind seed, live adapter, metrics, cascade

Files: `app/src/engine/` = `config.js` (all assumptions), `model.js` (entities, edge types, validation, index), `seed.js` (deterministic SYNTHETIC Northwind, mulberry32 seed 20261214), `adapter.js` (pure transform from Jira v3 / Confluence v2 JSON), `metrics.js` (concentration, backups, criticality, fragility, resilience), `cascade.js` (simulate, rankPeople), `cli.js`, `test/` (3 files). ESM via `src/engine/package.json` `{"type":"module"}`; the app root package.json still has no "type" (S-lesson).

Formulas are documented in README "Engine model (formulas)".

Mistake on the way, for the record: the first `npm test` used `node --test src/engine/test/` and failed with `Error: Cannot find module '/home/hp/fault-line/app/src/engine/test'` (a directory is not accepted). Changed it to the glob `src/engine/test/*.test.js`. Separately, a README edit sent through inline bash quoting broke, and Git Bash ran the backticked `npm run simulate` in `C:\Users\HP` ("Missing script: simulate"). Nothing changed there apart from npm debug logs in the npm cache. Redone from a script file.

### `npm test` (real output, timing lines included)
```
✔ adapter builds a valid graph with the expected entities and edges (2.619765ms)
✔ the engine runs unchanged on adapter output (3.29762ms)
✔ adapter rejects bad input (0.370454ms)
✔ Northwind: valid, labelled synthetic, about 25 people / 150 issues / 40 docs (1.752653ms)
✔ determinism: same seed gives identical graph and identical simulation (21.952695ms)
✔ removing someone with no sole-held items changes nothing (20.5927ms)
✔ every reason chain starts at the affected item, follows real edges, and ends at a removed person (58.233368ms)
✔ stalled items carry no delay number; every other delay is a non-negative number (48.20405ms)
✔ the engine finds the hidden hero on its own: Priya ranks first by a wide margin (38.753226ms)
✔ team and vendor scenarios remove every member (1.521506ms)
✔ config: unknown keys and wrong types are rejected (0.438882ms)
✔ results are JSON-safe (2.28909ms)
✔ criticality by hand: priority + urgency + 0.5 x open dependents (2.133815ms)
✔ resilience by hand (0.901945ms)
✔ sole holder WITH a backup: ramp-up delay, propagates downstream, due dates compared (2.932685ms)
✔ sole holder WITHOUT a backup: stalls on day 0 and everything downstream stalls (0.72268ms)
✔ dependency slack absorbs upstream delay (0.455669ms)
✔ orphaned doc: linked work loses docLossDays, or docRampUpDays when a sibling-doc author exists (0.512266ms)
✔ shared knowledge: losing one of two contributors weakens but does not delay (knowledgeLossDays = 0) (0.285831ms)
✔ dependency cycles terminate (0.249544ms)
✔ finished work never slips (0.195267ms)
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 264.345338
```

### `npm run simulate -- --remove priya` (real output, complete)
```
Fault Line cascade: remove Priya Raman
  SYNTHETIC demo data: the fictional company "Northwind". All people, issues and documents are invented.
  HEURISTIC model, not a measurement. Assumptions: rampUpDays=5, docLossDays=5, docRampUpDays=2, slack=0, horizon=30d.
  as of 2026-12-14; removed: Priya Raman

  stalled 14 | delayed 25 | at risk of missing due date 15 | weakened 15 | orphaned docs 6
  scenario impact 18.9/100 | resilience 67 -> 59

  [STALLED] PLAT-1  STALLED d0  crit 11.5  AT RISK: misses due 2026-12-23 (day 9)
      "Rotate signing keys for the deploy pipeline"
      why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0
      chain: w-PLAT-1 <- p-priya  via e0001
  [STALLED] PLAT-3  STALLED d0  crit 9.5  AT RISK: misses due 2027-01-07 (day 24)
      "Cut CI runners over to the hardened image"
      why: blocked by PLAT-2, which is stalled
      chain: w-PLAT-3 <- w-PLAT-2 <- p-priya  via e0500, e0004
      backup candidates: Kenji Mori (7), Ethan Park (5), Sven Aalto (5)
  [STALLED] PLAT-2  STALLED d0  crit 9  AT RISK: misses due 2027-01-01 (day 18)
      "Move the build cache to the new storage tier"
      why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0
      chain: w-PLAT-2 <- p-priya  via e0004
  [STALLED] PAY-11  STALLED d0  crit 7  AT RISK: misses due 2026-12-24 (day 10)
      "Investigate dunning emails"
      why: blocked by PAY-10, which is stalled
      chain: w-PAY-11 <- w-PAY-10 <- w-PLAT-3 <- w-PLAT-2 <- p-priya  via e0514, e0505, e0500, e0004
  [STALLED] PLAT-8  STALLED d0  crit 6  AT RISK: misses due 2027-01-23 (day 40)
      "Disaster recovery drill (Q1)"
      why: blocked by PLAT-7, which is stalled
      chain: w-PLAT-8 <- w-PLAT-7 <- p-priya  via e0502, e0019
      backup candidates: Pablo Ruiz (7), Grace Mwangi (4), Hana Sato (2)
  [STALLED] DATA-7  STALLED d0  crit 5.5  AT RISK: misses due 2027-02-08 (day 56)
      "Add event schema registry"
      why: blocked by PLAT-3, which is stalled
      chain: w-DATA-7 <- w-PLAT-3 <- w-PLAT-2 <- p-priya  via e0507, e0500, e0004
  [STALLED] PLAT-7  STALLED d0  crit 5.5  AT RISK: misses due 2027-01-18 (day 35)
      "Automate the auth token rotation runbook"
      why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0
      chain: w-PLAT-7 <- p-priya  via e0019
  [STALLED] DATA-8  STALLED d0  crit 5  AT RISK: misses due 2027-01-05 (day 22)
      "Upgrade data quality checks"
      why: blocked by DATA-7, which is stalled
      chain: w-DATA-8 <- w-DATA-7 <- w-PLAT-3 <- w-PLAT-2 <- p-priya  via e0516, e0507, e0500, e0004
  [STALLED] PLAT-6  STALLED d0  crit 4  AT RISK: misses due 2027-01-13 (day 30)
      "Rate limiter config for the partner API"
      why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0
      chain: w-PLAT-6 <- p-priya  via e0016
  [STALLED] OPS-1  STALLED d0  crit 3  AT RISK: misses due 2027-01-05 (day 22)
      "Remove chat routing"
      why: depends on OPS-9, which is stalled
      chain: w-OPS-1 <- w-OPS-9 <- w-PLAT-8 <- w-PLAT-7 <- p-priya  via e0542, e0513, e0502, e0019
  [STALLED] PAY-10  STALLED d0  crit 3  AT RISK: misses due 2027-01-05 (day 22)
      "Speed up fraud rules"
      why: blocked by PLAT-3, which is stalled
      chain: w-PAY-10 <- w-PLAT-3 <- w-PLAT-2 <- p-priya  via e0505, e0500, e0004
  [STALLED] MOB-5  STALLED d0  crit 2.5  AT RISK: misses due 2027-01-01 (day 18)
      "Document push opt-in"
      why: blocked by PLAT-3, which is stalled
      chain: w-MOB-5 <- w-PLAT-3 <- w-PLAT-2 <- p-priya  via e0506, e0500, e0004
  [STALLED] OPS-9  STALLED d0  crit 2.5  AT RISK: misses due 2027-01-04 (day 21)
      "Speed up known issues list"
      why: blocked by PLAT-8, which is stalled
      chain: w-OPS-9 <- w-PLAT-8 <- w-PLAT-7 <- p-priya  via e0513, e0502, e0019
  [STALLED] MOB-6  STALLED d0  crit 2  AT RISK: misses due 2027-01-16 (day 33)
      "Monitor payment sheet"
      why: blocked by MOB-5, which is stalled
      chain: w-MOB-6 <- w-MOB-5 <- w-PLAT-3 <- w-PLAT-2 <- p-priya  via e0515, e0506, e0500, e0004
  [DELAYED] OPS-4  +5d  crit 6.5  AT RISK: misses due 2026-12-21 (day 7), 4d late
      "Investigate status page"
      why: blocked by PAY-2, which slips 5 days
      chain: w-OPS-4 <- w-PAY-2 <- p-priya  via e0511, e0028
  [DELAYED] PAY-1  +5d  crit 9.5
      "Rewrite the ledger reconciliation job"
      why: Priya Raman was the only contributor (assignee, reporter, commenter); a backup needs 5 days to ramp up
      chain: w-PAY-1 <- p-priya  via e0025
      backup candidates: Sven Aalto (6)
  [DELAYED] PAY-15  +2d  crit 8
      "Add dunning emails"
      why: relies on "Rate limiter design", whose only author is gone (backup reads in 2 days)
      chain: w-PAY-15 <- d-05 <- p-priya  via e0596, e0593
  [DELAYED] PAY-2  +5d  crit 8
      "Collect PCI evidence for the annual audit"
      why: Priya Raman was the only contributor (assignee, reporter, commenter); a backup needs 5 days to ramp up
      chain: w-PAY-2 <- p-priya  via e0028
      backup candidates: Amara Diallo (15), Chloe Martin (4), Hana Sato (3)
  [DELAYED] PLAT-4  +5d  crit 8
      "Upgrade the event cluster"
      why: Priya Raman was the only contributor (assignee, reporter, commenter); a backup needs 5 days to ramp up
      chain: w-PLAT-4 <- p-priya  via e0010
      backup candidates: Grace Mwangi (4), Luis Ortega (2), Hana Sato (1)
  [DELAYED] PAY-4  +5d  crit 6.5
      "Refund idempotency fix"
      why: Priya Raman was the only contributor (assignee, reporter, commenter); a backup needs 5 days to ramp up
      chain: w-PAY-4 <- p-priya  via e0034
      backup candidates: Jonas Berg (8), Amara Diallo (2), Sofia Rossi (2)
  [DELAYED] PLAT-5  +5d  crit 6.5
      "Rebalance event topics after the upgrade"
      why: Priya Raman was the only contributor (assignee, reporter, commenter); a backup needs 5 days to ramp up
      chain: w-PLAT-5 <- p-priya  via e0013
      backup candidates: Kenji Mori (6), Ingrid Holm (5), Grace Mwangi (4)
  [DELAYED] MOB-20  +2d  crit 6
      "Push notification provider migration"
      why: depends on MOB-11, which slips 2 days
      chain: w-MOB-20 <- w-MOB-11 <- d-05 <- p-priya  via e0537, e0597, e0593
  [DELAYED] PAY-3  +5d  crit 5.5
      "Settlement file format change for the bank partner"
      why: Priya Raman was the only contributor (assignee, reporter, commenter); a backup needs 5 days to ramp up
      chain: w-PAY-3 <- p-priya  via e0031
      backup candidates: Nadia Petrova (5), Noah Brennan (1)
  [DELAYED] PLAT-10  +2d  crit 5.5
      "Refactor service mesh retries"
      why: blocked by PAY-15, which slips 2 days
      chain: w-PLAT-10 <- w-PAY-15 <- d-05 <- p-priya  via e0550, e0596, e0593
  [DELAYED] MOB-9  +2d  crit 5
      "Add dark mode"
      why: depends on MOB-23, which slips 2 days
      chain: w-MOB-9 <- w-MOB-23 <- w-MOB-20 <- w-MOB-11 <- d-05 <- p-priya  via e0535, e0518, e0537, e0597, e0593
  [DELAYED] OPS-5  +2d  crit 5
      "Add ticket macros"
      why: relies on "Payments ledger runbook", whose only author is gone (backup reads in 2 days)
      chain: w-OPS-5 <- d-03 <- p-priya  via e0588, e0583
  [DELAYED] MOB-11  +2d  crit 4.5
      "Add deep links"
      why: relies on "Rate limiter design", whose only author is gone (backup reads in 2 days)
      chain: w-MOB-11 <- d-05 <- p-priya  via e0597, e0593
  [DELAYED] MOB-23  +2d  crit 4.5
      "Fix push opt-in"
      why: blocked by MOB-20, which slips 2 days
      chain: w-MOB-23 <- w-MOB-20 <- w-MOB-11 <- d-05 <- p-priya  via e0518, e0537, e0597, e0593
  [DELAYED] PAY-14  +5d  crit 4.5
      "Remove dunning emails"
      why: relies on "PCI audit evidence map", whose only author is gone (no backup: 5 days lost)
      chain: w-PAY-14 <- d-04 <- p-priya  via e0592, e0590
  [DELAYED] DATA-25  +2d  crit 4
      "Investigate backfill job"
      why: blocked by PLAT-10, which slips 2 days
      chain: w-DATA-25 <- w-PLAT-10 <- w-PAY-15 <- d-05 <- p-priya  via e0549, e0550, e0596, e0593
  [DELAYED] DATA-9  +5d  crit 3.5
      "Remove backfill job"
      why: blocked by PLAT-5, which slips 5 days
      chain: w-DATA-9 <- w-PLAT-5 <- p-priya  via e0508, e0013
  [DELAYED] MOB-8  +5d  crit 3
      "Upgrade push opt-in"
      why: blocked by PLAT-5, which slips 5 days
      chain: w-MOB-8 <- w-PLAT-5 <- p-priya  via e0509, e0013
  [DELAYED] OPS-6  +5d  crit 3
      "Refactor chat routing"
      why: blocked by PAY-4, which slips 5 days
      chain: w-OPS-6 <- w-PAY-4 <- p-priya  via e0512, e0034
  [DELAYED] PAY-12  +5d  crit 3
      "Remove webhook retries"
      why: blocked by PAY-3, which slips 5 days
      chain: w-PAY-12 <- w-PAY-3 <- p-priya  via e0510, e0031
  [DELAYED] PAY-28  +5d  crit 3
      "Document invoice PDFs"
      why: blocked by OPS-4, which slips 5 days
      chain: w-PAY-28 <- w-OPS-4 <- w-PAY-2 <- p-priya  via e0555, e0511, e0028
  [DELAYED] DATA-12  +2d  crit 2
      "Investigate dbt tests"
      why: relies on "Event cluster recovery runbook", whose only author is gone (backup reads in 2 days)
      chain: w-DATA-12 <- d-02 <- p-priya  via e0582, e0577
  [DELAYED] PAY-27  +5d  crit 2
      "Test dunning emails"
      why: depends on PAY-14, which slips 5 days
      chain: w-PAY-27 <- w-PAY-14 <- d-04 <- p-priya  via e0524, e0592, e0590
  [DELAYED] DATA-16  +5d  crit 1
      "Remove PII masking"
      why: blocked by DATA-9, which slips 5 days
      chain: w-DATA-16 <- w-DATA-9 <- w-PLAT-5 <- p-priya  via e0531, e0508, e0013
  [DELAYED] MOB-12  +2d  crit 1
      "Speed up login screen"
      why: relies on "Auth token rotation", whose only author is gone (backup reads in 2 days)
      chain: w-MOB-12 <- d-06 <- p-priya  via e0602, e0598
  [ORPHANED-DOC] doc "Deploy pipeline internals"    crit 5.8
      why: Priya Raman was the only author/editor of "Deploy pipeline internals"
      chain: d-01 <- p-priya  via e0571
  [ORPHANED-DOC] doc "Payments ledger runbook"    crit 4.8
      why: Priya Raman was the only author/editor of "Payments ledger runbook"
      chain: d-03 <- p-priya  via e0583
      backup candidates: Sven Aalto (6), Jonas Berg (4), Chloe Martin (3)
  [ORPHANED-DOC] doc "Event cluster recovery runbook"    crit 4
      why: Priya Raman was the only author/editor of "Event cluster recovery runbook"
      chain: d-02 <- p-priya  via e0577
      backup candidates: Omar Haddad (9), Grace Mwangi (8), Laura Fischer (8)
  [ORPHANED-DOC] doc "PCI audit evidence map"    crit 4
      why: Priya Raman was the only author/editor of "PCI audit evidence map"
      chain: d-04 <- p-priya  via e0590
  [ORPHANED-DOC] doc "Rate limiter design"    crit 4
      why: Priya Raman was the only author/editor of "Rate limiter design"
      chain: d-05 <- p-priya  via e0593
      backup candidates: Sofia Rossi (6)
  [ORPHANED-DOC] doc "Auth token rotation"    crit 3
      why: Priya Raman was the only author/editor of "Auth token rotation"
      chain: d-06 <- p-priya  via e0598
      backup candidates: Grace Mwangi (4), Ravi Kapoor (4), Ingrid Holm (3)

  + 15 weakened items (others still hold knowledge; no delay at knowledgeLossDays=0).
```

### `npm run simulate -- --rank` (real output, complete)
```
Fault Line: who would hurt most to lose? (SYNTHETIC demo data: the fictional company "Northwind". All people, issues and documents are invented.)
HEURISTIC. Organisation resilience score: 67/100

  rank  person                 impact  stalled  delayed  atRisk  resilience after
     1  Priya Raman              18.9       14       25      15                59
     2  Aisha Bello               1.8        1        3       1                66
     3  Sven Aalto                1.3        0       13       2                64
     4  Victor Lane               1.3        1        2       1                66
     5  Owen Clarke               0.9        0        6       0                66
     6  Chloe Martin              0.8        0       11       1                65
     7  Jonas Berg                0.7        1        1       0                65
     8  Pablo Ruiz                0.6        0        4       1                65
     9  Amara Diallo              0.3        0        6       0                65
    10  Nadia Petrova             0.3        0        2       0                66
    11  Sofia Rossi               0.3        0        5       0                65
    12  Ethan Park                0.2        0        3       0                66
    13  Daniel Okoye              0.1        0        1       0                66
    14  Omar Haddad               0.1        0        3       0                65
    15  Ravi Kapoor               0.1        0        2       0                66
    16  Fatima Zahra                0        0        0       0                67
    17  Grace Mwangi                0        0        0       0                66
    18  Hana Sato                   0        0        0       0                65
    19  Ingrid Holm                 0        0        0       0                66
    20  Kenji Mori                  0        0        0       0                65
    21  Laura Fischer               0        0        0       0                66
    22  Luis Ortega                 0        0        0       0                66
    23  Mei Chen                    0        0        0       0                66
    24  Noah Brennan                0        0        0       0                66
    25  Tomasz Wierzbicki           0        0        0       0                66
```

### `npm run simulate -- --vendor lumen` (real output, first 14 lines)
```
Fault Line cascade: remove vendor Lumen Contracting (fictional vendor)
  SYNTHETIC demo data: the fictional company "Northwind". All people, issues and documents are invented.
  HEURISTIC model, not a measurement. Assumptions: rampUpDays=5, docLossDays=5, docRampUpDays=2, slack=0, horizon=30d.
  as of 2026-12-14; removed: Nadia Petrova, Owen Clarke, Victor Lane

  stalled 1 | delayed 10 | at risk of missing due date 1 | weakened 9 | orphaned docs 3
  scenario impact 2.6/100 | resilience 67 -> 64

  [STALLED] PLAT-20  STALLED d0  crit 5  AT RISK: misses due 2027-01-03 (day 20)
      "Terraform module for the staging network"
      why: Victor Lane was the only contributor (assignee, reporter) and nobody nearby can cover: stalls on day 0
      chain: w-PLAT-20 <- p-victor  via e0037
  [DELAYED] MOB-20  +5d  crit 6
      "Push notification provider migration"
```

Result:
- The engine finds the planted hero without being told: Priya Raman ranks first by impact, far ahead of the next person.
- Reason chains end at the removed person, and each step names the edge that justifies it. A test checks this for every person, team and vendor scenario.
- Observations, not hidden:
  - "Resilience after" also drops for people with zero impact. Removing anyone's comments raises the concentration of the remaining contributors. This is the formula working as written.
  - Backup candidates come only from *neighbouring* items. That is a deliberate, simple heuristic, and it is visible in each candidate's `via` edges.

## 2026-12-12 ~01:20–01:44 · STAGE 4: Rovo agent with five actions (one action set for Rovo and MCP)

New backend:
- `app/src/service.js`: datasets `demo` (SYNTHETIC Northwind, in memory) and `site` (read-only snapshot in KVS, chunked); `scanSite()`.
- `app/src/actions.js`: find-fragile-spots, simulate-outage, explain-impact, who-can-cover, publish-findings.
- `app/src/graphwrite.js`: findings become Teamwork Graph Documents.
- `app/src/capabilities.js`: available / not_enabled / unknown.
- `app/src/index.js`: entry point.
- Spike probes moved to `app/src/spike.js` (to be deleted before the judges' build).

Manifest:
- Five `action` modules, listed by both `rovo:agent` and `rovo:mcp`.
- `publish-findings` uses `actionVerb: CREATE`, so Rovo asks the user before it runs.
- New agent prompt.
- No scope change, so these deploys were minor versions with no admin action, as the scope freeze predicted.

Two more inline-quoting mistakes, recorded honestly:
- A python-in-bash manifest rewrite broke on an apostrophe. Python failed before writing; `git diff --stat manifest.yml` was empty afterwards. The stray lines bash tried to run were plain text ("command not found").
- A `sed` broke a JS template string in the spike UI. I saw it at once and fixed it with an Edit.

Lint then deploy (01:41): `No issues found.` / `✔ Deployed`. Each action was called through the spike web trigger, `dataset=demo`; the output is real, with the first lines shown:

**fragile-demo**
```
(empty: my logging script stopped here with `node: command not found`, because nvm was not loaded in that shell. The entry continues below, appended by the corrected script.)
```

**fragile-demo**
```
SYNTHETIC demo data (the fictional company "Northwind"; every person and item is invented). The model is a HEURISTIC, not a measurement.

Resilience score: 67/100 (100 = every critical item is shared by several people).
People whose sudden absence would hurt most (by simulated impact):
1. Priya Raman: impact 18.9/100; 14 stalled, 25 delayed, 15 at risk of missing a due date.
2. Aisha Bello: impact 1.8/100; 1 stalled, 3 delayed, 1 at risk of missing a due date.
3. Sven Aalto: impact 1.3/100; 0 stalled, 13 delayed, 2 at risk of missing a due date.
4. Victor Lane: impact 1.3/100; 1 stalled, 2 delayed, 1 at risk of missing a due date.
5. Owen Clarke: impact 0.9/100; 0 stalled, 6 delayed, 0 at risk of missing a due date.
```

**sim-demo**
```
SYNTHETIC demo data (the fictional company "Northwind"; every person and item is invented). The model is a HEURISTIC, not a measurement.

Scenario: Priya Raman becomes unavailable (removed: Priya Raman).
Result: 14 stalled, 25 delayed, 15 at risk of missing a due date, 6 orphaned pages, 15 weakened. Scenario impact 18.9/100. Resilience score 67 -> 59.
Assumptions: backup ramp-up 5 days, orphaned page costs 5 days, dependency slack 0 days.
Most severe 10 of 60 affected:
- PLAT-1 "Rotate signing keys for the deploy pipeline": STALLED from day 0; misses its due date 2026-12-23 (day 9). Why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0. Chain: PLAT-1 <-[assignee]- Priya Raman.
- PLAT-3 "Cut CI runners over to the hardened image": STALLED from day 0; misses its due date 2027-01-07 (day 24). Why: blocked by PLAT-2, which is stalled. Chain: PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
- PLAT-2 "Move the build cache to the new storage tier": STALLED from day 0; misses its due date 2027-01-01 (day 18). Why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0. Chain: PLAT-2 <-[assignee]- Priya Raman.
```

**explain-demo**
```
SYNTHETIC demo data (the fictional company "Northwind"; every person and item is invented). The model is a HEURISTIC, not a measurement.

- PAY-11 "Investigate dunning emails": STALLED from day 0; misses its due date 2026-12-24 (day 10). Why: blocked by PAY-10, which is stalled. Chain: PAY-11 <-[blocks]- PAY-10 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
All reasons (2):
1. blocked by PAY-10, which is stalled (stalls). Chain: PAY-11 <-[blocks]- PAY-10 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
2. relies on "Payments ledger runbook", whose only author is gone (backup reads in 2 days) (2 days). Chain: PAY-11 <-[linked]- page "Payments ledger runbook" <-[author]- Priya Raman.
No backup candidate was found next to this item.
Criticality 7 (priority + due-date urgency + work waiting on it).
```

**cover-demo**
```
SYNTHETIC demo data (the fictional company "Northwind"; every person and item is invented). The model is a HEURISTIC, not a measurement.

Priya Raman is the only contributor on 10 open item(s). Backup candidates for each:
- PLAT-1: NOBODY nearby: this would stall.
- PAY-1: Sven Aalto (score 6, knows page "Webhook contract")
- PLAT-3: Kenji Mori (score 7, knows DATA-7); Ethan Park (score 5, knows MOB-5); Sven Aalto (score 5, knows PAY-10)
- PLAT-2: NOBODY nearby: this would stall.
- PAY-2: Amara Diallo (score 15, knows OPS-4, OPS-5); Chloe Martin (score 4, knows OPS-4, OPS-5); Hana Sato (score 3, knows OPS-4)
- PLAT-4: Grace Mwangi (score 4, knows page "Kubernetes upgrade guide"); Luis Ortega (score 2, knows page "Kubernetes upgrade guide"); Hana Sato (score 1, knows page "Kubernetes upgrade guide")
```

**sim-vendor-demo**
```
SYNTHETIC demo data (the fictional company "Northwind"; every person and item is invented). The model is a HEURISTIC, not a measurement.

Scenario: vendor Lumen Contracting (fictional vendor) becomes unavailable (removed: Nadia Petrova, Owen Clarke, Victor Lane).
Result: 1 stalled, 10 delayed, 1 at risk of missing a due date, 3 orphaned pages, 9 weakened. Scenario impact 2.6/100. Resilience score 67 -> 64.
Assumptions: backup ramp-up 5 days, orphaned page costs 5 days, dependency slack 0 days.
Most severe 10 of 23 affected:
- PLAT-20 "Terraform module for the staging network": STALLED from day 0; misses its due date 2027-01-03 (day 20). Why: Victor Lane was the only contributor (assignee, reporter) and nobody nearby can cover: stalls on day 0. Chain: PLAT-20 <-[assignee]- Victor Lane.
- MOB-20 "Push notification provider migration": delayed 5 days. Why: Owen Clarke was the only contributor (assignee, reporter); a backup needs 5 days to ramp up. Chain: MOB-20 <-[assignee]- Owen Clarke.
- PAY-20 "Card network certification test suite": delayed 5 days. Why: Nadia Petrova was the only contributor (assignee, reporter); a backup needs 5 days to ramp up. Chain: PAY-20 <-[assignee]- Nadia Petrova.
```

**sim-unknown-demo**
```
{"error":"Nobody called \"nobody-here\" in this dataset. Some people: Priya Raman, Tomasz Wierzbicki, Hana Sato, Luis Ortega, Grace Mwangi, Daniel Okoye, Mei Chen, Sven Aalto, Fatima Zahra, Noah Brennan, Aisha Bello, Kenji Mori, .... Teams: Platform, Payments, Data, Mobile, Customer Ops."}
```

**publish-demo**
```
{"error":"Findings can only be published for this site's own data (the demo dataset has no real work items to link to). Ask with dataset \"site\" after a scan."}
```

Two fixes after reading this output, then redeployed (01:43):
- explain-impact said "No backup candidate was found" for PAY-11, which is only *blocked*; its own people are still there. That was misleading. It now says: "Its own contributors are still available: it is waiting on PAY-10. Covering the item at the end of the chain (PLAT-2) unblocks it."
- who-can-cover counted the items *after* the 10-item display limit ("10 items"). It now says: "Priya Raman is the only contributor on 18 open item(s) and page(s); the 10 most critical are shown."

## 2026-12-12 01:42–01:45 · STAGE 5a: live scan of the demo site, plus Teamwork Graph write of findings

Real output. People's names on the demo site are not printed here; the work item keys are sample projects.
```
site action BEFORE any scan -> {"error": "No scan of this site exists yet. Open Fault Line (Apps menu in Jira) and press \"Scan this site\", or ask about the demo dataset instead."}
scan -> {"counts":{"people":21,"workItems":200,"docs":100,"edges":526},"ms":12905,"warnings":["Only the 200 most recently updated issues were scanned."],"asOf":"2026-12-12"}
find-fragile-spots dataset=site -> {"resilience":35,"peopleRanked":5,"top":[{"impact":31.7,"stalled":41,"delayed":0,"atRisk":0},{"impact":8.7,"stalled":12,...},{"impact":5.7,"stalled":5,...},{"impact":1.4,"stalled":2,...},{"impact":1.4,"stalled":2,...}],"items":5}
publish-findings dataset=site target=<top-ranked person> -> {"published":25,"rejected":0,"ids":["fl-64064","fl-64066","fl-64084"],"idCount":25,"text":"Published 25 finding(s) to the Teamwork Graph, each linked to its work item (<keys>)."}
findingStatus fl-64064 -> {"object":{"displayName":"Fault Line: SALES-11 depends on one person","associations":[{"values":["SALES-11"],"associationType":"issueIdOrKeys"}]},"index":{"success":true,...,"status":"NOT_INDEXED","checkedAt":"2026-12-12T00:45:02.373724102Z"}}
publish-findings dataset=demo -> {"error":"Findings can only be published for this site's own data (the demo dataset has no real work items to link to). ..."}
```
Result:
- The live scan works asApp within the resolver limit: 12.9 s for 200 issues and 100 pages, capped and with a warning shown.
- On the sample data, findings are all "stalled" with no due-date risk, because the sample issues have no due dates or blocking links. That is the honest output of the model.
- **Teamwork Graph write PASS.** 25 Document objects were accepted and read back with their `issueIdOrKeys` association.
- Index status right after writing: `NOT_INDEXED`. Recheck pending; indexing may lag.

## 2026-12-12 ~01:46 · Capability panel in Jira (signed-in browser session; no credentials entered)

`capabilities` resolver, as rendered by the page:
- core **available**
- teamworkGraphRead **available**: "Teamwork Graph answered as the signed-in user." This confirms the `company_operation` query-name fix; S4 read **PASS**.
- teamworkGraphWrite **available**: "Connector connected (\"Fault Line spike\")."
- mcp **unknown**: the app cannot see the admin toggle.

S6 note: this time the spike page's FPS readings were poor (settled avgFps 11.8 → 41.3, worst frame about 112 s), because the tab sat in the background while I worked in the terminal. Browsers throttle animation in background tabs. **These are not a measurement**, and S6 keeps its earlier foreground numbers.

## 2026-12-12T01:51:42+01:00 · S3 PASS: all five Fault Line tools called from an external MCP client

Joani completed the OAuth consent. `claude mcp list` then showed: `fault-line: https://mcp.atlassian.com/forge/4b1b98e7-d930-432a-a6c5-5b600b7ce319 (HTTP) - √ Connected`.

The external client was a separate `claude -p` process (Claude Code CLI, headless):
- `--allowedTools "mcp__fault-line"`, with shell, file and web tools disallowed.
- `--output-format stream-json`, so the log below holds the **raw tool results** as the MCP server returned them, extracted from the stream by `mcp_extract.js`. Each result is trimmed to 1,500 characters; the character counts are real.

Run: 2026-12-12T01:45:43+01:00 → 01:46:15+01:00, exit 0.
```
﻿ASSISTANT: The fault-line server exposes these tools:
- explain-impact_development
- find-fragile-spots_development
- publish-findings_development
- simulate-outage_development
- who-can-cover_development

Before I can call them I have to load their schemas.

CALL ToolSearch {"query":"select:mcp__fault-line__find-fragile-spots_development,mcp__fault-line__simulate-outage_development,mcp__fault-line__explain-impact_development,mcp__fault-line__who-can-cover_development,mcp__fault-line__publish-findings_development"}
RESULT [421 chars]:
{"type":"tool_reference","tool_name":"mcp__fault-line__find-fragile-spots_development"}{"type":"tool_reference","tool_name":"mcp__fault-line__simulate-outage_development"}{"type":"tool_reference","tool_name":"mcp__fault-line__explain-impact_development"}{"type":"tool_reference","tool_name":"mcp__fault-line__who-can-cover_development"}{"type":"tool_reference","tool_name":"mcp__fault-line__publish-findings_development"}

CALL mcp__fault-line__find-fragile-spots_development {"dataset":"demo"}
RESULT [2856 chars]:
{"dataset":"demo","notice":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.","text":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.\n\nResilience score: 67/100 (100 = every critical item is shared by several people).\nPeople whose sudden absence would hurt most (by simulated impact):\n1. Priya Raman: impact 18.9/100; 14 stalled, 25 delayed, 15 at risk of missing a due date.\n2. Aisha Bello: impact 1.8/100; 1 stalled, 3 delayed, 1 at risk of missing a due date.\n3. Sven Aalto: impact 1.3/100; 0 stalled, 13 delayed, 2 at risk of missing a due date.\n4. Victor Lane: impact 1.3/100; 1 stalled, 2 delayed, 1 at risk of missing a due date.\n5. Owen Clarke: impact 0.9/100; 0 stalled, 6 delayed, 0 at risk of missing a due date.\nMost fragile items:\n- PLAT-1: single contributor, no backup candidate (Priya Raman); criticality 11.5.\n- PLAT-2: single contributor, no backup candidate (Priya Raman); criticality 9.\n- DATA-22: single contributor, no backup candidate (Aisha Bello); criticality 6.\n- page \"Deploy pipeline internals\": single contributor, no backup candidate (Priya Raman); criticality 5.75.\n- PLAT-7: single contributor, no backup candidate (Priya Raman); criticality 5.5.","data":{"resilience":67,"people":[{"personId":"p-priya","name":"Priya Raman","stalled":14,"delayed":25,"atRisk":15,"weakened
…(trimmed)

CALL mcp__fault-line__simulate-outage_development {"target":"Priya Raman","dataset":"demo"}
RESULT [6157 chars]:
{"dataset":"demo","notice":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.","text":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.\n\nScenario: Priya Raman becomes unavailable (removed: Priya Raman).\nResult: 14 stalled, 25 delayed, 15 at risk of missing a due date, 6 orphaned pages, 15 weakened. Scenario impact 18.9/100. Resilience score 67 -> 59.\nAssumptions: backup ramp-up 5 days, orphaned page costs 5 days, dependency slack 0 days.\nMost severe 10 of 60 affected:\n- PLAT-1 \"Rotate signing keys for the deploy pipeline\": STALLED from day 0; misses its due date 2026-12-23 (day 9). Why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0. Chain: PLAT-1 <-[assignee]- Priya Raman.\n- PLAT-3 \"Cut CI runners over to the hardened image\": STALLED from day 0; misses its due date 2027-01-07 (day 24). Why: blocked by PLAT-2, which is stalled. Chain: PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.\n- PLAT-2 \"Move the build cache to the new storage tier\": STALLED from day 0; misses its due date 2027-01-01 (day 18). Why: Priya Raman was the only contributor (assignee, reporter, commenter) and nobody nearby can cover: stalls on day 0. Chain: PLAT-2 <-[assignee]- Priya Raman.\n- PAY-11 \"Investigate dunning emails\": STALLED from day 0;
…(trimmed)

CALL mcp__fault-line__explain-impact_development {"item":"PAY-11","target":"Priya Raman","dataset":"demo"}
RESULT [1383 chars]:
{"dataset":"demo","notice":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.","text":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.\n\n- PAY-11 \"Investigate dunning emails\": STALLED from day 0; misses its due date 2026-12-24 (day 10). Why: blocked by PAY-10, which is stalled. Chain: PAY-11 <-[blocks]- PAY-10 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.\nAll reasons (2):\n1. blocked by PAY-10, which is stalled (stalls). Chain: PAY-11 <-[blocks]- PAY-10 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.\n2. relies on \"Payments ledger runbook\", whose only author is gone (backup reads in 2 days) (2 days). Chain: PAY-11 <-[linked]- page \"Payments ledger runbook\" <-[author]- Priya Raman.\nIts own contributors are still available: it is waiting on PAY-10. Covering the item at the end of the chain (PLAT-2) unblocks it.\nCriticality 7 (priority + due-date urgency + work waiting on it).","data":{"item":{"id":"w-PAY-11","key":"PAY-11","title":"Investigate dunning emails","state":"stalled","delayDays":null,"atRisk":true,"slipDate":"2026-12-24","reason":"blocked by PAY-10, which is stalled","path":["w-PAY-11","w-PAY-10","w-PLAT-3","w-PLAT-2","p-priya"]}}}

CALL mcp__fault-line__who-can-cover_development {"item":"PLAT-1","dataset":"demo"}
RESULT [654 chars]:
{"dataset":"demo","notice":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.","text":"SYNTHETIC demo data (the fictional company \"Northwind\"; every person and item is invented). The model is a HEURISTIC, not a measurement.\n\nPLAT-1 has 1 contributor(s): Priya Raman (8). People nearby who could learn it:\n- PLAT-1: NOBODY nearby: this would stall.\nBackup candidates are people who worked on neighbouring items (dependencies, related items, linked pages). Score = their contribution there.","data":{"items":[{"id":"w-PLAT-1","name":"PLAT-1","candidates":[]}]}}

CALL mcp__fault-line__publish-findings_development {"target":"Priya Raman","dataset":"demo"}
RESULT [161 chars]:
{"error":"Findings can only be published for this site's own data (the demo dataset has no real work items to link to). Ask with dataset \"site\" after a scan."}
ASSISTANT: I ran all five tools once each, in the order you gave. Publish-findings returned the error you expected, and I didn't retry it. Before the calls I had to run ToolSearch once, only to load the tool definitions so they could be called.

find-fragile-spots — OK
simulate-outage — OK
explain-impact — OK
who-can-cover — OK
publish-findings — ERROR
```
Result: **S3 PASS.**
- The tools appear to MCP clients as `<action-key>_development` (the environment is appended).
- All five tools ran. publish-findings returned the designed refusal for the demo dataset.
- The same handlers and the same output serve Rovo and MCP.

### How the app can tell an MCP call from a Rovo call (observed, not documented)

`seen:last-invocation` records only key *names*, plus the module key. Two observations:
- Rovo, through the agent in Jira (01:48:23): `payload.context` has `accountId, agentId, cloudId, moduleKey, userAccess`, and the payload also has `orgId` and `targetType`.
- MCP, through the external client (01:46:11 and 01:47:59): `payload.context` has `cloudId, moduleKey, userAccess` only, with **no agentId**. `moduleKey` is the action key in both cases (`find-fragile-spots`), so it doesn't identify the caller.

Rule shipped: a call with `payload.context` but no `agentId` sets `seen:mcp`, and the capability panel then shows MCP **available (inferred)**.

Verified after deploy (01:49): one MCP call to who-can-cover, then `op=seen` → `{"mcp":{"action":"who-can-cover","at":"2026-12-12T00:50:36.823Z"}, ...}`.

### Stage 4 in Rovo Chat (01:48)

"Open Fault Line agent" sent: "What happens if Priya Raman (demo) is suddenly unavailable?" The answer matched the action exactly:
- "scenario impact score of 18.9/100", "resilience score dropping from 67 to 59";
- 14 stalled, 25 delayed, 15 at risk, 6 orphaned pages;
- "SYNTHETIC … HEURISTIC, not a measurement".

**No fabricated profile links this time** (a `find` for `/people/` links in the answer returned none), so the prompt fix worked. Evidence: `docs/evidence/2026-12-12_s4-stage4_rovo-agent-new-actions.png`.

## 2026-12-12 01:52–01:55 · STAGE 5b: Teamwork Graph read beyond echo (time-boxed; NOT finished)

A spike resolver `twgIntrospect` ran schema introspection as the signed-in user, inside the Jira page. Real results, read from the page (screenshot `docs/evidence/2026-12-12_twg-introspection.jpg`):
```
twgIntrospect: { status: 200, total: 36 (query root fields), teamish: [
  atlassianUserAssignedJiraWorkItems(userId,first,after), atlassianUserPullRequests(userId,roles,since,first,after),
  atlassianUserGoalsAndProjects(userId,roles,first,after), atlassianUserInTeams(userId,first,after),
  atlassianTeamMembers(teamAri,first,after), spacesByAtlassianTeam(teamAri,first,after), atlassianTeamsBySpace(spaceAri,first,after),
  atlassianUserReportedJiraWorkItems(userId,first,after), atlassianUserWorkItems(userId,roles,since,first,after), ...,
  atlassianUserWorkQuery(userId,first,after) ] }
userInTeamsReturns: "AtlassianUserInTeamsConnection"
shape: AtlassianUserInTeamsConnection { edges: AtlassianUserInTeamsEdge, pageInfo: PageInfo }
       AtlassianUserInTeamsEdge { cursor: String, node: AtlassianUserInTeamsResponse }
       AtlassianUserInTeamsResponse: []   <- no fields reported
```
Result: the fields for "remove a team" on a live site exist (`atlassianUserInTeams`, `atlassianTeamMembers`). The node type reports no fields, so it is most likely a union or interface that needs inline fragments. **Team membership from the Teamwork Graph is NOT working yet.** Time-box reached; this goes into the mid-point findings. Capability panel at the same time: mcp **available** (the inference rule fired on the earlier MCP call).

## 2026-12-12 · MID-POINT CHECK (stop point after stage 5)

Status is honest below. **Stages 1–4 are done. Stage 5 is partly done:**
- MCP: done.
- Teamwork Graph write: done.
- Teamwork Graph read: capability check works and the schema is mapped, but team data is not read yet.
- Capability detection: done as data. The visible panel belongs to the stage 6 UI.

Full answer in chat to Joani and Jarvis; the key risks are repeated here so they are on the record:
1. **Permissions leak (must fix before any judge sees it).**
   - The site snapshot is scanned `asApp`, so any user who asks the agent can learn about issues and pages they are not allowed to see.
   - Published findings use `principals: EVERYONE`.
   - Fix: filter every answer to what the asking user can see (a permission check as the user), and give findings the issue's own visibility, not EVERYONE.
2. **Live data on the sample site is thin.** No due dates and no blocking links, so every finding is "stalled" and nothing cascades.
3. **The UI is still the spike JSON dump.** Stages 6–7 decide whether this stands out.
4. Teamwork Graph team read is unfinished (see above).
5. The scan is synchronous: 12.9 s for 200 issues. Larger sites need the async queue (limit 900 s).

---
# Session 3 (2026-12-12 night): PERMISSION LEAK FIX (Jarvis mid-point decision, step 1)

## The leak
- The site snapshot was scanned `asApp`, and every action answered from the full snapshot. Anyone asking the agent or MCP could learn about issues and pages they cannot open.
- Published findings carried `principals: EVERYONE`.

## What the platform allows (probed 02:04, no scope change)
- `POST /rest/api/3/permissions/check` with another user's accountId → 403 for 20 of 21 accounts, with `"Only Jira administrators and Connect apps can perform this operation."` A Forge app can check only its own identity.
- `GET /rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&issueKey=…` works asApp: it lists everyone who may browse that issue (project permissions **and** issue security). The first issue gave `count 33, humans 16`.
- Teamwork Graph object principals support `USER` (by account), `GROUP`, `EVERYONE`, `ATLASSIAN_WORKSPACE` and `CONTAINER` (SDK types).

## Design
1. The scan stores each issue's browse list. A list that cannot be read completely is stored as `unknown`, and that issue is hidden from everyone (fail closed).
2. Every answer is computed on `visibleSubgraph(snapshot, what the caller may see)`. Hidden items do not exist for that caller: they never appear in results, chains, backups or counts.
   - The caller is `context.principal.accountId`, from the platform; for Rovo, `payload.context.accountId` too.
   - With no caller, nothing from the site is returned.
3. Confluence pages are checked live **as the caller** (`asUser`, v2 `pages?id=…`). If that check is impossible, all pages are left out, and the answer says so.
4. A finding is readable only by the intersection of the browse lists of every work item it mentions. Its text has no page titles and no backup names. With an empty audience, it is not published.
5. The scan-info shown to users has no counts, because counts would reveal how much exists that a user cannot see.

Code: `app/src/engine/visibility.js` (pure) plus `test/visibility.test.js`, `service.js` (scan ACLs, caller-filtered `loadGraph`), `actions.js` (`callerOf`), `index.js` (resolvers use `context.accountId`), `graphwrite.js` (USER principals, safe text). Spike harness (`spike.js`, guarded web trigger, deleted before the judges' build): `act&as=A|B` calls an action with that user as `context.principal`, the same shape as a real call.

## Test setup (02:06–02:09, our demo site only, labelled synthetic)
- Created a **private team-managed space** "Fault Line permission test (synthetic)", key FLPTS, in Chrome under Joani's signed-in session. This is a normal user action, not an admin setting. "Private" means only admins and the people added can see it.
- `op=permsetup` (app):
  - FLPTS-1, RESTRICTED, assignee user A;
  - CLSD-8, PUBLIC, assignee user A;
  - link: FLPTS-1 blocks CLSD-8.

  Both carry the labels `fault-line-permission-test, synthetic`. Output: `restricted 201 FLPTS-1, public 201 CLSD-8, link 201, humansWhoCanBrowseRestricted 1, userAIsAmongThem true, humansWhoCanBrowsePublic 16, candidatesForUserB 15`.
- **User A** = the project lead (Joani's account). **User B** = a human who can browse CLSD-8 but not FLPTS-1. Account ids are kept only in app storage and never printed.
- On the way, I found and fixed a modelling flaw, committed separately (b83885c): the app's own account, as *reporter*, counted as a second knowledge holder. App and bot accounts no longer count.
- My own mistake: the first harness run printed one real account name to **my terminal** (not to any file or the repo), because my masking regex missed a line. From then on, masking replaces every name in the snapshot's people list, and the log files below were machine-checked for names before writing.

## BEFORE: deployed code without the fix (02:11), the same questions asked as A, as B, and with no identity
```
﻿=== 2026-12-12T02:10:45+01:00 [before] deploy

✔ Deployed
Deployed fault-line to the development environment.
=== 2026-12-12T02:11:53+01:00 [before] rescan
{"counts":{"people":20,"workItems":200,"docs":100,"edges":437},"ms":12879,"warnings":["Only the 200 most recently updated issues were scanned."]}
--- [before] asked by user A: simulateOutageAction --data-urlencode targetUser=A
  summary: Result: 2 stalled, 0 delayed, 2 at risk of missing a due date, 0 orphaned pages, 0 weakened. Scenario impact 2.4/100. Resilience score 32 -> 32.
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
    - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]- <user A>.
--- [before] asked by user A: explainImpactAction --data-urlencode item=CLSD-8 --data-urlencode targetUser=A
  summary: - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
    1. <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0 (stalls). Chain: CLSD-8 <-[assignee]- <user A>.
--- [before] asked by user A: explainImpactAction --data-urlencode item=FLPTS-1 --data-urlencode targetUser=A
  summary: - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]-
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: no
    - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]- <user A>.
    1. <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0 (stalls). Chain: FLPTS-1 <-[assignee]- <user A>.
--- [before] asked by user A: whoCanCoverAction --data-urlencode item=FLPTS-1
  summary: FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: no
    FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
    - FLPTS-1: NOBODY nearby: this would stall.
--- [before] asked by user A: findFragileSpotsAction 
  summary: Resilience score: 32/100 (100 = every critical item is shared by several people).
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8: single contributor, no backup candidate (<person>); criticality 5.5.
--- [before] asked by user B: simulateOutageAction --data-urlencode targetUser=A
  summary: Result: 2 stalled, 0 delayed, 2 at risk of missing a due date, 0 orphaned pages, 0 weakened. Scenario impact 2.4/100. Resilience score 32 -> 32.
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
    - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]- <user A>.
--- [before] asked by user B: explainImpactAction --data-urlencode item=CLSD-8 --data-urlencode targetUser=A
  summary: - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
    1. <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0 (stalls). Chain: CLSD-8 <-[assignee]- <user A>.
--- [before] asked by user B: explainImpactAction --data-urlencode item=FLPTS-1 --data-urlencode targetUser=A
  summary: - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]-
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: no
    - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]- <user A>.
    1. <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0 (stalls). Chain: FLPTS-1 <-[assignee]- <user A>.
--- [before] asked by user B: whoCanCoverAction --data-urlencode item=FLPTS-1
  summary: FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: no
    FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
    - FLPTS-1: NOBODY nearby: this would stall.
--- [before] asked by user B: findFragileSpotsAction 
  summary: Resilience score: 32/100 (100 = every critical item is shared by several people).
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8: single contributor, no backup candidate (<person>); criticality 5.5.
--- [before] no caller identity at all (harness without as=)
  summary: FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: no
    FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
    - FLPTS-1: NOBODY nearby: this would stall.
```
**The leak, confirmed:** user B was told FLPTS-1's title, due date and sole owner by simulate-outage, explain-impact and who-can-cover. The same happened with no caller identity at all.

## AFTER: the fix deployed (02:16), the same questions
```
﻿=== 2026-12-12T02:16:05+01:00 [after] deploy

✔ Deployed
Deployed fault-line to the development environment.
=== 2026-12-12T02:17:14+01:00 [after] rescan
{"counts":{"people":20,"workItems":200,"docs":100,"edges":437},"acl":{"users":16,"unknown":0},"ms":19183,"warnings":["Only the 200 most recently updated issues were scanned."]}
--- [after] asked by user A: simulateOutageAction --data-urlencode targetUser=A
  summary: Result: 2 stalled, 0 delayed, 2 at risk of missing a due date, 0 orphaned pages, 0 weakened. Scenario impact 2.4/100. Resilience score 32 -> 32.
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
    - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]- <user A>.
--- [after] asked by user A: explainImpactAction --data-urlencode item=CLSD-8 --data-urlencode targetUser=A
  summary: - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
    1. <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0 (stalls). Chain: CLSD-8 <-[assignee]- <user A>.
--- [after] asked by user A: explainImpactAction --data-urlencode item=FLPTS-1 --data-urlencode targetUser=A
  summary: - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]-
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: no
    - FLPTS-1 "[Fault Line permission test] RESTRICTED synthetic issue: only members of this private space can see it": STALLED from day 0; misses its due date 2026-12-19 (day 7). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: FLPTS-1 <-[assignee]- <user A>.
    1. <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0 (stalls). Chain: FLPTS-1 <-[assignee]- <user A>.
--- [after] asked by user A: whoCanCoverAction --data-urlencode item=FLPTS-1
  summary: FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
  mentions restricted FLPTS-1: YES | mentions public CLSD-8: no
    FLPTS-1 has 1 contributor(s): <person> (5). People nearby who could learn it:
    - FLPTS-1: NOBODY nearby: this would stall.
--- [after] asked by user A: findFragileSpotsAction 
  summary: Resilience score: 32/100 (100 = every critical item is shared by several people).
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8: single contributor, no backup candidate (<person>); criticality 5.5.
--- [after] asked by user B: simulateOutageAction --data-urlencode targetUser=A
  summary: Result: 1 stalled, 0 delayed, 1 at risk of missing a due date, 0 orphaned pages, 0 weakened. Scenario impact 1.1/100. Resilience score 33 -> 33.
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
--- [after] asked by user B: explainImpactAction --data-urlencode item=CLSD-8 --data-urlencode targetUser=A
  summary: - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
  mentions restricted FLPTS-1: no | mentions public CLSD-8: YES
    - CLSD-8 "[Fault Line permission test] PUBLIC synthetic issue, blocked by a restricted one": STALLED from day 0; misses its due date 2026-12-22 (day 10). Why: <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0. Chain: CLSD-8 <-[assignee]- <user A>.
    1. <user A> was the only contributor (assignee) and nobody nearby can cover: stalls on day 0 (stalls). Chain: CLSD-8 <-[assignee]- <user A>.
--- [after] asked by user B: explainImpactAction --data-urlencode item=FLPTS-1 --data-urlencode targetUser=A
  ERROR returned to the caller: No work item or page matches "FLPTS-1". Use a work item key such as MOBL-2.
--- [after] asked by user B: whoCanCoverAction --data-urlencode item=FLPTS-1
  ERROR returned to the caller: No work item or page matches "FLPTS-1". Use a work item key such as MOBL-2.
--- [after] asked by user B: findFragileSpotsAction 
  summary: Resilience score: 33/100 (100 = every critical item is shared by several people).
  mentions restricted FLPTS-1: no | mentions public CLSD-8: no
--- [after] no caller identity at all (harness without as=)
  ERROR returned to the caller: Fault Line could not tell who is asking, so it shows nothing from this site. Ask from inside Jira or Rovo while signed in, or ask about the demo dataset.
```
Notes returned with every site answer from the harness:
`["Confluence pages are left out of this answer: Fault Line could not confirm which pages you may see.","Only work items and pages you can open are included; risk that runs through items you cannot see is not shown."]`

The page check fails closed here because a web trigger has no signed-in user for `asUser`. A real Rovo, MCP or page call runs as the user; checked separately below.

**Result:**
- **User A** gets the same answers as before.
- **User B** never sees FLPTS-1. A direct question returns the same message as for a key that doesn't exist, so even its existence isn't confirmed. B's figures (1 stalled, resilience 33) are computed only on what B can see.
- **No identity** gets a refusal.

## Findings: old EVERYONE findings deleted, new ones per audience (02:18–02:19)
```
﻿=== 2026-12-12T02:18:04+01:00 delete the old findings (published before the fix with EVERYONE visibility) + the stage-1 spike object
{
 "deleted": 26,
 "text": "Deleted 26 published finding(s)."
}
=== 2026-12-12T02:18:05+01:00 old finding fl-64064 after delete:
{"object":{"displayName":"Fault Line: SALES-11 depends on one person","associations":[{"values":["SALES-11"],"associationType":"issueIdOrKeys"}],"description":"Fault Line finding (heuristic simulation, 2026-12-12): if <person> became unavailable, SALES-11 stalls. Why: <person> was the only contributor (assignee, reporter) and nobody nearby can cover: stalls on day 0. No backup candidate found next to th","permissionsSummary":{"principals":1,"types":["EVERYONE"],"everyone":true}},"index":{"status":"NOT_INDEXED","success":true}}
=== 2026-12-12T02:18:06+01:00 publish-findings asked by user A, target=<user A>
{"published":2,"rejected":0,"rejectedDetail":[],"skipped":0,"ids":["fl-66403","fl-66402"]}
=== 2026-12-12T02:18:07+01:00 publish-findings asked by user B, target=<user A> (B cannot see FLPTS-1)
{"published":1,"skipped":0,"ids":["fl-66403"]}
--- read back fl-66403
{"displayName":"Fault Line: CLSD-8 depends on one person","description":"Fault Line finding (heuristic simulation, 2026-12-12): if <user A> became unavailable, CLSD-8 stalls and would miss its due date 2026-12-22. Why: its only contributor would be unavailable and nobody nearby can cover.","associations":[{"values":["CLSD-8"],"associationType":"issueIdOrKeys"}],"permissions":{"principals":16,"types":["USER"],"everyone":false}}
--- read back fl-66402
{"displayName":"Fault Line: FLPTS-1 depends on one person","description":"Fault Line finding (heuristic simulation, 2026-12-12): if <user A> became unavailable, FLPTS-1 stalls and would miss its due date 2026-12-19. Why: its only contributor would be unavailable and nobody nearby can cover.","associations":[{"values":["FLPTS-1"],"associationType":"issueIdOrKeys"}],"permissions":{"principals":1,"types":["USER"],"everyone":false}}
=== which accounts may read each finding (user A / user B membership only; ids not printed)
[
 {
  "id": "fl-66403",
  "name": "Fault Line: CLSD-8 depends on one person",
  "principals": 16,
  "userA": false,
  "userB": false,
  "everyone": false
 },
 {
  "id": "fl-66402",
  "name": "Fault Line: FLPTS-1 depends on one person",
  "principals": 1,
  "userA": false,
  "userB": false,
  "everyone": false
 }
]
```
Membership re-checked after fixing my checker (02:19). Principals come back as `{type, ari}`, not as `atlassianAccountId`, so the first check compared the wrong field:
```
fl-66403 "Fault Line: CLSD-8 depends on one person"  principals 16  principalShape {type: string(4), ari: string(49)}  userA true  userB true   everyone false
fl-66402 "Fault Line: FLPTS-1 depends on one person" principals 1   principalShape {type: string(4), ari: string(68)}  userA true  userB false  everyone false
old fl-64064 (deleted 02:18) at 02:19:41 -> {"exists":true,"permissions":{"principals":0,...,"everyone":false},"index":"NOT_INDEXED"}
spike object fl-risk-spike-1 (deleted)  -> {"exists":true,"permissions":{"principals":0,...}}
```
**Result:**
- The finding about the restricted issue is readable by user A only. The public one is readable by its 16 browsers, B included.
- When user B published, only the CLSD-8 finding was created (B cannot see FLPTS-1).
- Open point, stated honestly: about 1.5 minutes after `deleteObjectsByExternalId` returned success, the deleted objects can still be fetched by id, now with **0 principals** where they had EVERYONE before. That looks like a tombstone, but I haven't proven it. Recheck later.

## Unit tests
```
✔ app and bot accounts are never counted as knowledge holders (0.207095ms)
✔ visibleWorkFor: per-user sets from access lists; unknown lists and unknown users see nothing (0.97982ms)
✔ two users, same question: the restricted item, its doc and its chain exist only for the user who may see them (2.983141ms)
✔ finding audience is the intersection of every work item the finding mentions (1.374662ms)
ℹ tests 25
ℹ pass 25
ℹ fail 0
```

## Known limits (in PLAN.md)
- Access lists are taken at scan time. If permissions change, answers follow at the next scan.
- Pages for **another** user cannot be checked with the frozen scopes. That needs `read:content.permission:confluence`, a scope change. **Not done**; written as a proposal in PLAN.md. Pages are checked live for the asking user instead.
- Hiding invisible items can understate risk that runs through them. Every affected answer says so.

## 2026-12-12T02:22:47+01:00: permission fix checked in a real Rovo call (Chrome, foreground tab, signed in as Joani = user A)
- Asked the Fault Line agent: "Now use dataset site: what happens if the person who owns CLSD-8 becomes unavailable? Quote any Note the action returns word for word."
- Answer, read from the screen (names masked here): the owner of CLSD-8 is <user A>; resilience stays at 32; 2 items stalled, 2 at risk; scenario impact 2.4/100. Both CLSD-8 and FLPTS-1 are listed: correct, because user A can browse both.
- The Note the agent quoted: "Only work items and pages you can open are included; risk that runs through items you cannot see is not shown."
  The note "Confluence pages are left out…" did **not** appear. In a real call, the live page check as the user (`asUser` v2 pages) succeeded, while from the web trigger, which has no user, it fails closed (see the earlier entry).
- I didn't take a screenshot for docs/evidence: the answer shows a real account name. The user B view can't be shown in Rovo, because nobody can sign in as B; B is proven by the harness output above.
- Same tab, foreground, inside the Atlassian frame: the stage-1 300-node graph panel reported settled `avgFps 139.1, p95FrameMs 7.1` (first reading). A second reading taken while the Rovo panel streamed was `avgFps 113, p95FrameMs 7.1, worstFrameMs 1007.2`. The worst frame came while the chat was rendering. This is the old spike panel, not the new UI; the new UI will be measured on its own.

---
# Session 3 (continued): rename, seed, first real UI (Jarvis overnight list, steps b and c)

## Rename (commit 14e4e9f)
The demo company is now **Halden Works**, a fictional software company. The name lives in one constant, `ORG_NAME` in `app/src/engine/org.js`. The manifest's agent prompt no longer names the company, because YAML cannot import a constant; every action notice carries the name instead.

## Seed plan (commit 74fddb3)
Apps cannot create people, so each seeded work item stores its fictional owners, team, simulated status and estimate in an issue property `fault-line.synthetic`, next to the label `fault-line-synthetic`. The scan accepts the property only when **both** markers are present (test: `without the label, the property is ignored`).

New test `seed round trip`: it fakes the Jira responses after seeding, with the *installer* as real assignee and reporter of every issue, and checks:
- the cascade summary equals the in-memory demo exactly, both on the seed date and with dates shifted 37 days;
- the installer is not counted as a knowledge holder.

29/29 tests pass.

## "Load demo data" (commits 2c44781, plus the asApp change below)
- It never runs on its own. The dialog shows the exact counts; the server rejects a start without `confirm: true` **and** the issue count the user was shown.
- It runs step by step, each step well under the 25 s resolver limit (bulk create of 30 issues, then links, then statuses, then optional pages), with on-screen progress.
- **Removal** deletes only issues in this job's own list that still carry the label (checked by JQL right before deleting). Pages go to the space trash, never purged.
- **Empty site:** projects cannot be created without the scope `manage:jira-project`, a scope change, so that is NOT done; proposal in PLAN.md. If the user cannot create work items in any project, the dialog says to create a project first.
- **My mistake, fixed:** the first try failed with `Unexpected error: Authentication Required`. The writes ran `asUser`, this user has not granted write consent, and my error wrapper swallowed `NEEDS_AUTHENTICATION_ERR`, so Forge could not show its "Allow access" prompt.
  - Fix: that error is now rethrown, so the platform prompts.
  - Writes now run `asApp`. Permission is still checked as the user, because the project list comes from `project/search?action=create` called `asUser`.
  - The app account is the reporter, and the adapter never counts app accounts.

## Run on our demo site (02:55–03:05, Chrome, foreground tab, Joani's signed-in session)
- Created an empty team-managed project **"Halden Works demo (synthetic)"**, key HWDS (Kanban template). I invited nobody and connected nothing.
- Pressed **Demo data… → project HWDS → Create 150 synthetic work items**. Result on screen: "Demo data created. 150 work items in HWDS." Warning shown: "Link direction checked on HWDS-1 -> HWDS-2: reversed and fixed."
- **My mistake, found by that check:** `POST /issueLink` with `outwardIssue: A, inwardIssue: B` makes **B block A**. The permission-test link from `op=permsetup` was therefore created backwards: it reads "CLSD-8 blocks FLPTS-1", not "FLPTS-1 blocks CLSD-8" as logged. The leak test still holds, because the leaked facts came from FLPTS-1's sole ownership, not from the link. The seed calibrates the direction once at run time and fixes the first link.
- **Scan and show this site:** the map shows site data with "Includes SYNTHETIC demo issues (fictional people)" in the notice. Priya Raman (fictional) ranks first, at 25 stalled and 24 due dates missed. That differs from the demo's 14 and 15: the scan takes the 200 most recently updated issues across the whole site, and no pages were seeded, because none of the existing spaces is ours.

## First real UI (branch feat/xray, commit 391ecbe and later)
- The org x-ray landing view, the cascade ripple ordered by reason-chain depth, the time scrubber, the explain panel and the preset scenarios (top person, most exposed team, vendor).
- The engine runs in the browser, on the graph the `graph` resolver returns, which the server has already filtered for the caller.
- Two bugs I caused and fixed:
  - `#modal{display:flex}` overrode `[hidden]`, so an empty dialog dimmed the page;
  - the scrubber stopped at day 30 while 4 of 15 due-date misses fall later. It now runs to the last miss, and the label reads "N of M due dates missed".

## Performance, measured INSIDE the Atlassian frame, in a foreground tab (About → "Measure frame rate", 10 s while the top scenario plays)
```
2026-12-12T01:37:40Z dataset demo  nodes 215 links 767 viewport 1216x623@1.25 visibleWholeTime true focusedWholeTime true layoutMs 71  analysisMs 37 simulateMs 2  frames 649 avgFps 62   p95FrameMs 8.3 worstFrameMs 510.9
2026-12-12T01:48:05Z dataset site  nodes 322 links 743 viewport 1216x623@1.25 visibleWholeTime true focusedWholeTime true layoutMs 114 analysisMs 45 simulateMs 2  frames 798 avgFps 78.9 p95FrameMs 8.3 worstFrameMs 517
```
(The UTC times are when the page recorded them.) Both runs had one frame of about 0.5 s; the cause is **unexplained so far**. The average FPS differs between runs (62 vs 78.9) with the same p95, so it should not be read as a throughput number. p95 of 8.3 ms means 95% of frames finished within 8.3 ms. Evidence: `docs/evidence/2026-12-12-perf-322-nodes-site-in-frame.png`.

Evidence (demo data only, cropped to the app frame, no account details): `2026-12-12-xray-landing-demo.png`, `2026-12-12-xray-cascade-explain-demo.png`, `2026-12-12-load-demo-data-confirm.png`. Site-data screenshots show real account names, so I kept none.

## 2026-12-12T02:50:20+01:00: correction to the entry above
The heading "Run on our demo site (02:55–03:05 …)" carries times **I estimated instead of taking from `date -Is`**, and they are wrong: that entry was written at 02:50:01+01:00. The page itself recorded the site measurement at 01:48:05Z (02:48 local), and the seed run came before it. I will not estimate times again.

## 2026-12-12T02:52:01+01:00: fresh-run test before merging feat/xray into main
Fresh clone of feat/xray into a temp dir, `npm ci`, `npm test`, UI `npm ci` plus `npm run build:ui`, then `forge lint`:
```
ℹ tests 29 / ℹ pass 29 / ℹ fail 0
✓ built in 519ms   (build/ contains index.html, assets)
No issues found.
```
- My mistake: the first fresh run printed a lint error, because my script linted before the build had finished in that clone (`missing resource 'static/app/build'`). After building, lint is clean.
- The PII grep matched only the public repo handle (`<owner>/fault-line`, which is the repo URL itself) and git metadata. The commit author email is the configured git identity; that is for Jarvis to decide (STATUS.md).

## 2026-12-12T03:08:58+01:00: Teamwork Graph team data, time-boxed to 45 min (started 02:52:26, clean read by 03:04, wired in by 03:08)
How: a diagnostics button (About → "Teamwork Graph team probe") calls the `twgIntrospect` resolver **as the user** (`requestTeamworkGraph` is asUser-only). The resolver runs fixed server-side queries only and stores shapes and counts, no names or emails, in app storage. I read the result through the guarded test trigger (`op=twgProbe`).

Attempts, with real results:
1. Introspection of `AtlassianUserInTeamsConnection` failed on **my operation names**: "faultline_t" and "faultline_q" are rejected with "You must set an operation name of the shape `[company]_[operation]` with company >= 3 chars and operation >= 4 chars". Renamed.
2. `atlassianUserInTeams(userId: <plain accountId>)` → "Semantic Error: Invalid ARI string". With `userId: "ari:cloud:identity::user/<accountId>"` → status 200, no errors.
3. Shapes: the edge node is a **UNION** `AtlassianUserInTeamsResponse` with one possible type, `AtlassianTeam` (id is an ARI; displayName, description, organizationId, avatar and header URLs, profileUrl). Field args: `userId:ID!, first:Int, after:String`. That's why the stage-5 probe saw no fields: it needs `... on AtlassianTeam`.
4. The signed-in user's teams: **20** `AtlassianTeam` nodes, hasNextPage false.
5. `atlassianTeamMembers(teamAri:ID!, first, after)` → node `AtlassianUserMembers…` → `AtlassianUser {id, accountId, name, email}`. With `first: 50` → "The 'first' argument must not exceed 25". With 25 → **10 members** for the first team; keys `accountId string(43)`, `id string(ari)`. Only `id` and `accountId` are selected; email and name are never read.

**Result: a clean read.** Wired into the scan (`readTeams` in service.js):
- For each scanned human (up to 60), the scan reads their teams as the user who pressed Scan.
- Each person gets the team with the most scanned members; teams with fewer than 2 scanned members are dropped.
- A scan without a user (the web trigger) skips teams with a warning. A missing consent gives a warning, never a failure.

Real scan from the page, as recorded by the app (`op=scanMeta`, counts only):
```
scannedAt 2026-12-12T02:06:09Z  ms 20367  people 40 workItems 200 docs 100 edges 775
teams: real 1, synthetic 5, realPeopleWithTeam 7 of realPeople 15
```
The UI now offers "Team <real team> is unavailable" as a preset. **Risk:** the synchronous scan took 20.4 s against the 25 s resolver limit. The background job (step e) is next.

## 2026-12-12T03:34:41+01:00 — Step e: capped, resumable scan with "scanned N of M" on screen

**Mistake first.** My first design was a server-side Forge async-events queue (`@forge/events` 3.0.12, a consumer function with timeoutSeconds 900).
It deployed, but every `queue.push` returned `400 Bad Request` with no body detail, both from the page resolver and from the test web trigger,
including with a minimal event body `{ start: true }`. The installation was "Up-to-date" (version 4), and `forge logs` showed nothing.
I did not find the cause, so I removed the consumer, the function and the package, and did no scope change. Time spent on it was about 10 minutes.

**What replaced it (src/scanstep.js).** It is a step-wise scan driven by the page. Each `scanStep` call does one bounded slice of work
(2 search pages, 80 remote-link reads, 50 access lists or 40 pages), well under the 25 s resolver limit.
State and raw chunks are kept in app storage, so closing the page and opening it again resumes the scan.
- Cap: the 1000 most recently updated work items. The total M comes from `POST /rest/api/3/search/approximate-count`.
- Rate limits: 429 and 5xx responses are retried with backoff (at most 3 times, honouring Retry-After). Access lists that are still rate-limited
  go into a slow retry queue after the main pass (up to 3 rounds). Anything still missing stays "unknown", which hides the item from everyone (fail closed).
- Exact counts are shown only to the person who started the scan. Everyone else sees a percentage (counts reveal how much exists).
- Teams: after the scan, the page calls `scanTeams`, which reads Teamwork Graph AS THE USER and applies the teams to the stored snapshot
  through a new pure `withTeams(graph, teams)`.

**Real runs on the demo site (test web trigger, same code path):**
- Run 1: 1000 of about 48388 work items, 96232 ms. **43** access lists were unknown (hidden).
- Run 2 (after adding retry with backoff and lowering parallelism from 10 to 6): 133412 ms. **20** were unknown, and all 20 were HTTP 429
  (job.aclErrors = {'429': 20}).
- Run 3 (with the slow retry queue): 148592 ms. **0** unknown, 21 lists recovered on retry, and the only warning is the cap.

**In the page (Chrome, foreground tab, inside the Atlassian frame):** I pressed Rescan. The notice bar showed, among others,
"Scanning (page links): 720 of 1000 · 1000 work items so far…" and "Scanning (access lists): 1000 of 1000…".
Then it reloaded the map. Stored metadata afterwards: ms 146429; counts people 48, workItems 1000, docs 100, edges 1734;
teams real 1, synthetic 5, realPeopleWithTeam 9 of realPeople 23. Evidence: docs/evidence/2026-12-12-scan-progress-in-frame.png
(the progress line only; the full-frame capture shows real people's names, so it is not committed).

**Correction to the Teamwork Graph entry:** the members field returns `AtlassianTeamMembersResponse`, and its nodes resolve to `AtlassianUser`
(id, accountId, …), not "AtlassianUserMembers…" as I wrote. Only id and accountId are read.

Still open: the single ~0.5 s frame in the performance runs is unexplained.

## 2026-12-12T03:39:49+01:00 — The ~0.5 s frame: not our main thread (cause not proven further)

I added instrumentation to "Measure frame rate" (about.js): each frame over 50 ms is recorded as [ms since start, frame ms, our draw ms in that frame];
`maxDrawMs` is recorded; and a `PerformanceObserver('longtask')` collects browser long tasks. All runs are on "This site" after the 1000-item scan:
1130 nodes, 1702 links, Chrome foreground tab, inside the Atlassian frame, visibleWholeTime true, focusedWholeTime true.
- Run A (02:37:17Z, before draw timing was added): 536 frames, avg 56 FPS, p95 8.5 ms, worst 522.5 ms. There were about ten long frames, each about 491–512 ms,
  at about 0.5–1 s intervals (970 ms, …, 4087, 5113, 6163, 6686, 7710, 8240, 9271).
- Run B (02:39:20Z, full instrumentation): 1082 frames, avg 104.5 FPS, p95 8.4 ms, worst 518 ms, maxDrawMs 27.
  The long frames were [7239, 510, 1], [7766, 518, 0], [8824, 496, 1], [9854, 495, 1]. longTasks: [] (none).

**Reading:** in the frames next to each stall our draw took 0–1 ms, and the browser recorded no long task. So during the ~500 ms gaps the page's main thread was
not running our code, and requestAnimationFrame was simply not delivered. The durations are all about 500 ms, and the count varies a lot between identical
runs (about ten vs four). That points at the browser or the automation environment (this Chrome is driven by an extension) rather than at the app.
**I have not proven that cause.** The honest statement for the submission is: p95 8.4–8.5 ms at 1130 nodes, with periodic ~0.5 s stalls in our test browser
that are not caused by the app's JavaScript. The next check is a manual run in a Chrome without the automation extension (Joani, daytime).
Note: layoutMs is 852–887 ms at 1130 nodes (the one-off initial force layout).

## 2026-12-12T03:47:07+01:00 — Stretch f (branch stretch/healing): healing loop with human approval

**Engine (pure, src/engine/heal.js, labelled HEURISTIC):**
- `healingPlan(graph, personId)` lists the critical items the person holds alone (top 12, most critical first). Each item gets the best existing backup candidate (people on neighbouring items), or "no backup found".
- `applyHealing` models an approved handover as the backup gaining `handoverWeight` (new config value, default 3, a heuristic) of contribution on the item.
- `healingImpact` re-runs the person's cascade before and after.
- Tests: 34/34 pass. Demo company, top person Priya Raman (fictional): 12 items, 8 with a backup, 4 without. With those 8 handovers, resilience 67 → 71, impact 18.9 → 15.5, stalled 14 → 11, at risk 15 → 12 (delayed 25 → 26: some stalled items become delayed).

**Page:** the scenario panel has "Heal → Suggest handovers", with ticks per item and a live before/after.
- On "This site" (1000-item snapshot), Priya's 6 proposed handovers (synthetic people) give: resilience 49 → 51, stalled if out 25 → 11, miss a due date 24 → 12, impact 11.8 → 6.5, computed in 11 ms in the browser.
- Evidence: docs/evidence/2026-12-12-heal-panel-priya-synthetic.png (fictional names only).

**Writes, only after confirmation (src/healing.js; no scope change, write:jira-work was already granted):**
- The server recomputes the plan on the caller's own filtered view and accepts only handovers the engine proposed.
- It checks CREATE_ISSUES as the user, then creates the task as the app. Nobody is assigned or @mentioned.
- Labels: fault-line-healing, plus fault-line-synthetic when the item is synthetic. Each task is linked "relates to" the item, and its key is recorded for removal.

**Real test on our demo site:**
- I confirmed the 6 tasks. Result: "Created 6 of 6", HWDS-151 … HWDS-156, all linked.
- Read back through REST for HWDS-151: summary "Handover: HWDS-3 from Priya Raman to Kenji Mori", labels [fault-line-healing, fault-line-synthetic], assignee null, reporter = the app, issuelinks Relates → HWDS-3.
- About → "Handover tasks…" → Remove: "Deleted 6; kept 0; already gone 0; still to do 0". HWDS-151 now returns "Issue does not exist…", and HWDS-3 is intact.
- Side note: opening /browse/HWDS-151 showed a Jira onboarding survey. I did not answer it (it would change account preferences) and read the item through REST instead.

The notice bar no longer says "read-only", because the app writes to Jira after explicit confirmation (demo data, handover tasks). About was updated to say so.
Not done in this stretch: Confluence handover docs (no space of ours exists), issue/page panels, and a weekly scheduled scan.

## 2026-12-12T03:49:14+01:00 — Fresh-run test of stretch/healing (before merging)
```
﻿=== 2026-12-12T03:48:45+01:00 fresh clone of stretch/healing into a temp dir
ℹ tests 34
ℹ pass 34
ℹ fail 0
✓ built in 484ms
lint runs in: <tmp>/fl/app
No issues found.
no PII/secrets in tracked files (repo handle excluded)
=== 2026-12-12T03:48:56+01:00 fresh run done
```
**My mistake, found here:** my first attempt reported a lint "validation error". The cause was my test script: the helper that loads the
Forge credentials changes directory to the repo root, so `forge lint` ran where there is no manifest. After the script returns to the clone,
lint says "No issues found." The earlier fresh run on feat/xray ("lint failed before the build had run") was probably the same script problem,
not the build. I did not re-verify that.

## 2026-12-12T14:13:23+01:00 — Session restart: what was lost (nothing found)
The previous session was killed overnight (cause unknown). I rebuilt context from STATUS.md, PLAN.md, SPIKES.md, the last 150 lines of DEVLOG.md and git, not from memory.
- `main` = `origin/main` = 6758bd7 ("STATUS update", after the 03:49 STATUS write). Working tree clean, no stash. `stretch/healing` and `feat/xray` match their origin branches; `feat/scan-steps` exists only locally but is fully merged into main (3a24fa5).
- The last DEVLOG entry (03:49:14, fresh-run test of stretch/healing) is complete. No half-written entry, no half-finished work.
- **Nothing lost** as far as files and git show. Work order steps b–f were already done before the crash (see STATUS.md), so this session applies only the new decisions: org name Tarnwick Labs, category Apps for Software Teams, code freeze Mon Dec 21 evening.
- Re-verified 40468de (permission-leak fix) in a temporary worktree: `npm ci && npm test` → tests 25, pass 25, fail 0 (includes "visibleWorkFor: per-user sets from access lists; unknown lists and unknown users see nothing"). main: tests 34, pass 34, fail 0.
- **My mistake while checking:** my first test run printed "tests 0" for both, because my script ran in a non-login shell without nvm (no Node 24). With nvm loaded, the numbers above are real.

## 2026-12-12T14:23:27+01:00 — Correction: the Forge login was never lost
Around 14:16 I concluded that "the Forge CLI login was lost in the restart" because `forge whoami` printed "Error: Not logged in". **That was wrong.** My script ran in a non-interactive shell that did not source the Forge env file (kept outside the repo, never printed). With that file sourced, `forge whoami` reports the usual account and `forge lint` prints "No issues found." The restart did not cause it; my script did. The BLOCKED entry I drafted in PLAN.md was never committed and is gone. Every script that calls forge now sources nvm and the env file first.
- Decisions applied in PLAN.md: category **Apps for Software Teams**, demo company **Tarnwick Labs**, code freeze **Mon Dec 21 evening**.
- Rename merged on main as 2274fcd. Fresh clone: tests 34/34, UI build OK, the bundle contains "Tarnwick Labs" and no "Halden". The PII/secret grep matched only README placeholders (`you@example.com`, `<Atlassian API token with Forge scope>`).

## 2026-12-12T14:34:58+01:00 — Tarnwick Labs: deployed, demo data replaced on our site, new evidence
**Deploy.** `forge lint` → "No issues found." `forge deploy -e development` → "✔ Deployed", version 4.35.0 (no scope change, no major version). In the page, Demo company now reads "SYNTHETIC demo data: Tarnwick Labs, a fictional software company…".

**Removal of our old demo data (Chrome, foreground tab, inside the Atlassian frame).** Demo data… → Remove demo data → "Demo data removed". No "left alone" warnings were shown. Checked with REST in the same signed-in session: `project = HWDS` → 0, `labels = "fault-line-synthetic"` (whole site) → 0.
- Quirk found: before removal the dialog said "Tarnwick Labs demo data is loaded in HWDS (150 work items)", although those items had been created as Halden Works. The dialog takes the name from the current `ORG_NAME`, not from the stored job. It only shows up right after a rename, so I logged it and did not fix it.
- Our project was renamed through REST (`PUT /rest/api/3/project/HWDS` → 200): "Halden Works demo (synthetic)" → "Tarnwick Labs demo (synthetic)". The key stays HWDS.

**Reseed.** The project picker **defaulted to CLSD (Commercial Legal Service Desk), which is not ours.** I switched it to HWDS before confirming and kept "No pages" (none of the spaces is ours). Result on screen: "Demo data created. 150 work items in HWDS." Warning: "Link direction checked on HWDS-157 -> HWDS-158: reversed and fixed." Read back through REST:
```
total 150, labelled fault-line-synthetic 150, text ~ "Halden" 0
first HWDS-157 "[PLAT-1] Rotate signing keys for the deploy pipeline", labels [fault-line-synthetic, fl-team-platform], assignee null
issue property org "Tarnwick Labs", description "...fictional software company Tarnwick Labs..."
```
**Suggestion for stage 9 (not done, UX only):** default the picker to "choose a project" instead of the first project in the list. That way a hurried judge can't seed into a real project. I'm writing it in PLAN.md first, per the scope rule.

**Scan after reseed (pressed "Scan and show this site").** Stored metadata (`op=scanMeta`): scannedAt 2026-12-12T13:32:49Z, ms 145611, workItems 1000 (of about 48388), people 48, docs 100, edges 1734; teams real 1, synthetic 5, realPeopleWithTeam 9 of 23. Map: resilience 49, top person Priya Raman (fictional), 25 stalled and 24 due dates missed, the same as before the reseed (the seed is deterministic).
- **Unexplained:** when I first opened the page at about 14:27 (before I pressed anything), the notice bar showed "Scanning (pages): 0 of 0 · 1000 work items so far", and the scan then finished by itself. A scan job had been left in app storage unfinished. Nothing in last night's DEVLOG or STATUS says a scan was running, so I don't know what started it. It resumed and completed as designed.

**Demo company in the page:** resilience 67. "Priya Raman is out tomorrow": 14 stalled, 25 delayed, 15 miss a due date, resilience 67 → 59, impact 18.9 (the same numbers as before the rename). The scrubber ran to day 56: "15 of 15 due dates missed · 14 stalled". The explain panel for PLAT-1 shows the chain "Priya Raman was the only contributor … stalls on day 0".

Evidence (demo data only, cropped to the app frame, no account details): `docs/evidence/2026-12-12-xray-landing-tarnwick.png`, `2026-12-12-xray-cascade-explain-tarnwick.png`, `2026-12-12-load-demo-data-confirm-tarnwick.png`. The older Halden Works screenshots stay as history.

## 2026-12-12T15:08:16+01:00 — Who started the leftover scan (investigation)
**What the code proves.** On load, the page resumes a scan only if `scanStatus` returns `mine`, i.e. `job.startedBy === accountId` of the signed-in user (main.js `boot`). It shows exact counts ("0 of 0 · 1000 work items so far") only in that case, too. Test-trigger scans carry `startedBy: 'harness'` and would show a percentage instead and not resume. **So the leftover job was started from the Jira page by the same Atlassian account this browser uses** (Rescan, the empty-state Scan button, or "Scan and show this site" after seeding). It was not started by the test trigger, and nobody else did it.

**What I could not recover.** The job itself: my two scans at 14:27 and 14:30 overwrote `scan:job` and `snapshot:info`, and the app logs nothing on a scan (`forge logs --since 30h`: one unrelated error from Dec 11 21:39Z).

**Invocation metrics** (developer console → Invocation metrics, environment Development, 30-minute buckets, grouped by module key; times UTC):
```
label 02:00  fault-line-page 55   spike-trigger 2
label 02:30  fault-line-page 19   spike-trigger 123
label 03:00  fault-line-page 74   spike-trigger 24
label 03:30  0 / 0      label 04:00  0 / 0
label 06:30  fault-line-page 3    spike-trigger 0
```
- The labels fit last night's DEVLOG only if each label marks the **end** of its bucket. Then the 123 trigger calls (scan runs 1–3, logged before 03:34 local) fall in 02:00–02:30Z. The 74 page calls (in-page Rescan, perf runs at 02:37Z/02:39Z, the healing create/remove test) fall in 02:30–03:00Z. Read the other way round, the trigger runs would land in a bucket that shows only 2 trigger calls. **This reading is my inference, not documented.**
- Under that reading, **all page activity ended by 03:00Z (04:00 local), right after the last STATUS write (02:49Z)**. No page or trigger work happened later in the night, except 3 page calls in 06:00–06:30Z (07:00–07:30 local). A scan that reaches the "pages" phase needs dozens of step calls, so those 3 calls neither started nor advanced it. They fit a page load that ended before resuming (boot makes about 4 calls before it would resume).
- **Most likely:** last night's session started one more scan from the page in 02:30–03:00Z (for example a Rescan after the healing test), and the tab closed or the session ended while that scan was in its "pages" phase, before the 03:49 local STATUS was written. STATUS and DEVLOG don't mention it. **Not proven:** the job record that would prove it is overwritten.

**Fix so this is answerable next time (scanstep.js, main.js):**
- Every job records `startedVia` ("page" or "harness") and a list of resume times.
- The last 10 jobs are kept in `scan:history`, with no account ids.
- A resume is never silent: the page records it (`scanResumed`) and says "Scanning (resumed; you started it at …)".
- Real test, Chrome, foreground: I started a scan from the page and reloaded the page mid-scan. The notice read "Scanning (resumed; you started it at 12/12/2026, 3:04:10 PM) (page links): 640 of 1000 · …". `op=scanHistory` then returned:
```
[{"startedAt":"2026-12-12T14:04:10.965Z","via":"page","resumes":["2026-12-12T14:04:41.213Z"],"status":"done","phase":"done","finishedAt":"2026-12-12T14:06:35.531Z"}]
```
scanMeta: ms 144855, workItems 1000 of about 48388, people 48, docs 100, edges 1734, teams real 1 / synthetic 5, 9 of 23 real people with a team.

## 2026-12-12T15:08:16+01:00 — Demo-data picker and two-step confirmation (approved by Jarvis)
- The picker starts at "Choose a project…", and **Continue stays disabled until a project is chosen**. The server also refuses an empty project ("choose a project first").
- **Only projects you can create work items in:** the list was already `project/search?action=create` read as the user, but only the first 50. It now pages through up to 500. `seedStart` additionally checks `mypermissions?projectKey=…&permissions=CREATE_ISSUES` as the user before anything is written.
- **Confirmation step:** "Create demo data in HWDS?", "Project: HWDS · Tarnwick Labs demo (synthetic)", "150 new work items will be created in HWDS, with 72 dependency links…", Confluence pages or "No Confluence pages", then the button "Create 150 work items in HWDS" (or Back).
- The job now stores the org and project name. The loaded view reads "Tarnwick Labs demo data is loaded in HWDS · Tarnwick Labs demo (synthetic) (150 work items)".
- Tests 34/34; `forge lint` "No issues found" (no new scope needed for mypermissions); deployed to development. The first deploy attempt failed with "Error: fetch failed" (network); the retry deployed.
- **Real run on our site:**
  - Removed our 150 labelled Tarnwick items.
  - Opened the form: "Choose a project…", Continue dimmed; clicking it did nothing.
  - Picked HWDS: Continue enabled. Pressed Continue: the confirmation step showed exactly the text above.
  - Created: "Demo data created. 150 work items in HWDS" (keys from HWDS-307).
  - REST read-back: HWDS 150, labelled 150, synthetic label on the whole site 150 (nothing landed elsewhere), assigned 0.
- **Not tested:** a user who lacks CREATE_ISSUES in some projects (it needs a second account set up for that). The guard is server-side and fails closed.
- Evidence: `docs/evidence/2026-12-12-seed-picker-default.png`, `2026-12-12-seed-confirm-step.png`.

## 2026-12-12T15:22:30+01:00 — State of play (Jarvis review) and fresh-clone proof of origin/main

All branches below are merged into `origin/main` (checked with `git merge-base --is-ancestor`). Tests: `npm test` in app/ → 34/34; every test name is in DEVLOG. "No automated test" means only live runs logged in DEVLOG cover it.

| Step | Status | Branch → main | Automated tests | Evidence (docs/evidence) | Gaps |
|---|---|---|---|---|---|
| a) Permission-leak fix | **DONE** | committed on main: 40468de | visibility.test.js (3): per-user visible sets; "two users, same question"; finding audience = intersection | none (the two-user test and the real Rovo call are logged as text in DEVLOG; screenshots would show real accounts) | No screenshot. Pages are checked only for the person asking (scope proposal open) |
| b) Load demo data, confirmed, on an empty site | **DONE on an empty *project***; an empty *site* is **not proven** | 74fddb3, 2c44781 on main; dialog in feat/xray (a1d3d22); picker in feat/seed-picker (a7d2032) | seedplan.test.js (4): plan, two round trips, label+property rule. **The Jira write/remove code (demoseed.js) has no automated test** | load-demo-data-confirm(-tarnwick).png, seed-picker-default.png, seed-confirm-step.png | Empty-site run needs the second site (RELEASE part C) |
| c) Real UI on feat/xray: x-ray, cascade, scrubber, explain, presets, foreground measurement, screenshots | **DONE** | feat/xray → a1d3d22 | No UI tests; the engine underneath has 21 (cascade, reason chains, criticality, resilience, determinism) | xray-landing-(demo/tarnwick).png (map, presets, score), xray-cascade-explain-(demo/tarnwick).png (ripple, scrubber at day 56, explain chain), perf-322-nodes-site-in-frame.png | Perf: p95 8.3–8.5 ms in the frame, foreground; ~0.5 s stalls are not app JS, cause unproven (Joani's normal-Chrome run pending) |
| d) Teamwork Graph team data (45 min) | **DONE (team read only)** | committed on main: 06abe2f; applied after the scan via feat/scan-steps (3a24fa5) | withteams.test.js (2), pure apply only. **The GraphQL read (`readTeams`) has no automated test** | **none showing it working.** twg-introspection.jpg is the stage-5b schema dump from *before* the read worked (`AtlassianUserInTeamsResponse: []`), so it doesn't count | No screenshot (site views show real names). Live result in DEVLOG: 1 real team, 9 of 23 real people |
| e) Background scan with cap and "scanned N of M" | **DONE** | feat/scan-steps → 3a24fa5; provenance added in a7d2032 | **No automated test for scanstep.js** | scan-progress-in-frame.png: "Scanning (access lists): 1000 of 1000 · 1000 work items so far" | Real runs: 144.9–149 s for 1000; 0 hidden after the retry queue. `SCAN_CAP = 1000` is defined twice (service.js, scanstep.js), same value; a trap, not yet fixed |
| f) Stretch: healing | **PARTIAL** | stretch/healing → 39cf10a | heal.test.js (3), engine only. **The Jira task create/remove code (healing.js) has no automated test** | heal-panel-priya-synthetic.png (ticked handovers, 49→51, 25→11, 24→12, "Create 6 handover task(s)…") | Built: suggestions, before/after, approved Jira handover tasks and exact removal. **Not built:** Confluence handover docs, issue/page panels, weekly scheduled scan |

**(d) exactly.**
- *Read, as the user who pressed Scan, right after the scan (`scanTeams` → `readTeams`, service.js):* for up to 60 scanned real people (those with account ids, not synthetic), `atlassianUserInTeams(userId: "ari:cloud:identity::user/<accountId>", first: 25)`, selecting only `... on AtlassianTeam { id displayName }`.
- *How teams are formed:* a team's members are the scanned people who list it. Each person gets one team, the one with the most scanned members. Teams with fewer than 2 scanned members are dropped. Failures become a warning, never an error.
- *Not read:* team members who weren't scanned; `atlassianTeamMembers` (used only in the About → diagnostics probe, `twgIntrospect`); names or emails of members; teams beyond the first 25 per person (no paging); people beyond the first 60; work items, pages, projects or spaces through the graph (all of those come from REST).
- So the scopes `read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence` and `read:graph:space:confluence` are declared but used by no query (decision in RELEASE part A step 3).
- *No background reads:* `asApp()` has no graph access (S4).
- *Writes (stage 5, not part of d):* findings as `atlassian:document` objects through the connector, linked to their work items.

**(e) exactly.** The cap is the 1000 most recently updated work items (`updated >= -3650d order by updated DESC`). M comes from `POST /rest/api/3/search/approximate-count`. The person who started the scan sees "Scanning (<phase>): N of M (capped at the 1000 most recently updated of about X) · K work items so far"; everyone else sees a percentage. The phases are: work items, page links, access lists, pages, saving. The scan resumes after the page closes (now labelled "resumed"), retries 429/5xx, and runs a slow retry queue for access lists.

**(f) exactly.** Engine: `app/src/engine/heal.js`. Server writes: `app/src/healing.js` (checks CREATE_ISSUES as the user, then creates as the app; label `fault-line-healing`; links "relates to"; exact removal). UI: `app/static/app/src/heal.js` (scenario panel → Heal → Suggest handovers; About → Handover tasks…).

**Fresh clone of origin/main into a new empty directory: complete output.** The temp path is shown as <tmp>, and one maintainer email inside an npm deprecation notice is shown as <email>; nothing else is changed.
```
=== 2026-12-12T15:19:22+01:00 fresh clone of origin/main into new empty dir <tmp>
entries in dir before clone: 0
Cloning into '<tmp>/fl'...
HEAD: 9f930a5 (STATUS update)
node v24.22.3, npm 11.19.1, forge 16.1.0
=== cd app && npm ci
npm warn deprecated whatwg-encoding@3.1.1: Use @exodus/bytes instead for a more spec-conformant and faster implementation
npm warn deprecated glob@13.0.7: Old versions of glob are not supported, and contain widely publicized security vulnerabilities, which have been fixed in the current version. Please update. Support for old versions may be purchased (at exorbitant rates) by contacting <email>

added 56 packages, and audited 57 packages in 5s

23 packages are looking for funding
  run `npm fund` for details

7 moderate severity vulnerabilities

To address all issues, run:
  npm audit fix

Run `npm audit` for details.
exit 0
=== npm test

> fault-line@0.1.0 test
> node --test src/engine/test/*.test.js

✔ adapter builds a valid graph with the expected entities and edges (2.433577ms)
✔ the engine runs unchanged on adapter output (2.776579ms)
✔ app and bot accounts are never counted as knowledge holders (1.444781ms)
✔ adapter rejects bad input (0.348765ms)
[heal demo] Priya Raman {"items":12,"handovers":8,"noBackup":4,"heuristic":true,"before":{"resilience":67,"impactScore":18.9,"stalled":14,"delayed":25,"atRisk":15,"orphanedDocs":6},"after":{"resilience":71,"impactScore":15.5,"stalled":11,"delayed":26,"atRisk":12,"orphanedDocs":6}}
✔ healingPlan lists the top person's sole critical items, most critical first, with backups where they exist (1.540902ms)
✔ applyHealing adds one modelled edge per distinct assignment and keeps the graph valid, input untouched (1.368493ms)
✔ healingImpact: handovers never make things worse and improve resilience for the top person (7.900834ms)
✔ demo company: valid, labelled synthetic, about 25 people / 150 issues / 40 docs (2.454016ms)
✔ determinism: same seed gives identical graph and identical simulation (23.346644ms)
✔ removing someone with no sole-held items changes nothing (22.739173ms)
✔ every reason chain starts at the affected item, follows real edges, and ends at a removed person (57.322544ms)
✔ stalled items carry no delay number; every other delay is a non-negative number (45.924331ms)
✔ the engine finds the hidden hero on its own: Priya ranks first by a wide margin (34.498371ms)
✔ team and vendor scenarios remove every member (1.354955ms)
✔ config: unknown keys and wrong types are rejected (0.409177ms)
✔ results are JSON-safe (2.157013ms)
✔ seed plan: one issue per demo work item, all labelled synthetic, property carries the fictional owners (3.006201ms)
✔ seed round trip: the cascade from seeded Jira issues equals the in-memory demo (installer ignored) (67.6249ms)
✔ seed round trip: dates shift with "today", the story stays the same (5.843228ms)
✔ without the label, the property is ignored (no one can fake synthetic owners on real work by label alone or property alone) (4.052423ms)
✔ criticality by hand: priority + urgency + 0.5 x open dependents (2.73972ms)
✔ resilience by hand (1.420614ms)
✔ sole holder WITH a backup: ramp-up delay, propagates downstream, due dates compared (3.180171ms)
✔ sole holder WITHOUT a backup: stalls on day 0 and everything downstream stalls (0.401999ms)
✔ dependency slack absorbs upstream delay (0.312232ms)
✔ orphaned doc: linked work loses docLossDays, or docRampUpDays when a sibling-doc author exists (0.48288ms)
✔ shared knowledge: losing one of two contributors weakens but does not delay (knowledgeLossDays = 0) (0.289759ms)
✔ dependency cycles terminate (0.247297ms)
✔ finished work never slips (0.224531ms)
✔ visibleWorkFor: per-user sets from access lists; unknown lists and unknown users see nothing (1.027866ms)
✔ two users, same question: the restricted item, its doc and its chain exist only for the user who may see them (4.486171ms)
✔ finding audience is the intersection of every work item the finding mentions (1.297311ms)
✔ withTeams applies teams, keeps synthetic teams, replaces earlier Teamwork Graph teams, does not mutate (1.612211ms)
✔ withTeams with no teams clears earlier Teamwork Graph teams only (0.189504ms)
ℹ tests 34
ℹ suites 0
ℹ pass 34
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 273.393032
exit 0
=== (cd static/app && npm ci) && npm run build:ui
npm warn deprecated whatwg-encoding@3.1.1: Use @exodus/bytes instead for a more spec-conformant and faster implementation
npm warn deprecated glob@13.0.7: Old versions of glob are not supported, and contain widely publicized security vulnerabilities, which have been fixed in the current version. Please update. Support for old versions may be purchased (at exorbitant rates) by contacting <email>

added 150 packages, and audited 151 packages in 5s

32 packages are looking for funding
  run `npm fund` for details

12 vulnerabilities (7 moderate, 5 high)

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force

Run `npm audit` for details.
npm warn install-scripts 2 packages have install scripts not yet covered by allowScripts:
npm warn install-scripts   esbuild@0.28.2 (postinstall: node install.js)
npm warn install-scripts   iframe-resizer@4.4.5 (postinstall: node bin/post.js)
npm warn install-scripts
npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
exit 0

> fault-line@0.1.0 build:ui
> npm --prefix static/app run build


> build
> vite build

vite v7.3.8 building client environment for production...
transforming...
✓ 243 modules transformed.
rendering chunks...
computing gzip size...
build/index.html                   2.05 kB │ gzip:  0.85 kB
build/assets/index-DPmnhzn0.css    6.83 kB │ gzip:  2.23 kB
build/assets/index-DEVtyEzj.js    30.04 kB │ gzip: 10.88 kB
build/assets/index-UY2Xvkab.js   136.99 kB │ gzip: 45.86 kB
✓ built in 503ms
exit 0
=== forge lint (in <tmp>/fl/app)
The linter checks the app code for known errors. Warnings are issues you should fix, but they won't stop the app code from building.
Press Ctrl+C to cancel.

No issues found.

exit 0
=== 2026-12-12T15:19:39+01:00 done
```
Reading: tests 34/34, UI build OK, **forge lint: "No issues found." (exit 0)**. Flagged for the freeze plan: npm audit (app: 7 moderate; static/app: 7 moderate + 5 high) and two UI packages with install scripts (esbuild, iframe-resizer). Not changed before Jarvis's review.

**Docs written this session (no code changes):** README rewritten (judge section marked DRAFT until the install-link test; the developer steps had gone stale: they still built `static/spike` and opened "Fault Line (spike)"), RULES-NOTES category line, `docs/RELEASE.md` (judges' build, production deploy, install-link test checklist), and the code freeze plan plus BLOCKED ON JOANI items 3–4 in PLAN.md.

## 2026-12-12T15:40:46+01:00 — forge eligibility, outbound-call check, npm audit (Jarvis items 5–6)
**`forge eligibility -e development`** (real output, 15:37):
```
✔ Checking eligibility...
ℹ The version of your app [4.37.0] that's deployed to [development] is not eligible for the Runs on Atlassian program.
 - App is using a webtrigger module that can egress data
```
The only reason given is the spike web trigger, which the judges' build removes. **No "Runs on Atlassian" or "no data leaves Atlassian" claim** until the judges' build passes this check.

**Outbound calls (static check of the current code):** the manifest has no `permissions.external` section. `grep` over `app/src` and `app/static/app/src` finds no `fetch(`, `XMLHttpRequest`, `axios`, `node-fetch` or `WebSocket`. Every request goes through `requestJira`, `requestConfluence`, `requestTeamworkGraph` or the `@forge/teamwork-graph` SDK. The only URL literals are test fixtures and one `https://example.com/...` *field value* in `spike.js` (an object URL in a spike write, not a request). It goes away with the trigger. This is a code reading, not a network capture.

**npm audit (before):** app/: 7 moderate. static/app/: 12 (7 moderate, 5 high).
- **All 5 highs are one chain:** `@forge/bridge@7.5.0` → `@atlaskit/adf-schema@56.7.3` → `@atlaskit/editor-prosemirror` → `prosemirror-view <1.42.3` (GHSA-c8x8-7fp4-3x9w, "XSS in prosemirror-view's paste handling"). npm's suggested fix is `@forge/bridge@5.8.0`, flagged semver-major (a *downgrade*), so it was rejected.
- **Runtime or build?** The bundle we ship contains none of the vulnerable code: `grep` of `build/assets/*.js` for `prosemirror`, `EditorView`, `handlePaste`, `adf-schema`, `cheerio`, `minimatch` and `css-what` gives 0 files each. We import only `invoke` and `rovo` from `@forge/bridge`, and Vite tree-shakes the rest. **The highs affected install and build only, never runtime.**
- **All moderates (both folders)** come through `@forge/api@8.6.0` / `@forge/bridge` → `@forge/manifest@13.10.0` → glob, minimatch, cheerio, css-select, css-what. These are the newest `@forge/api` (8.6.0) and `@forge/bridge` (7.5.0). The fixes need glob 14, minimatch 11 and css-what 8.1, all major bumps under a pinned `@forge/manifest`, so they are **not fixable without breaking changes**. They are build-time tooling (not in the bundle, see the grep).

**Applied (non-breaking, branch chore/npm-audit → main):**
- `npm audit fix` (no `--force`) in both folders: **changed nothing** (empty `git diff --stat`).
- static/app `package.json`: `"overrides": {"prosemirror-view": "^1.42.3"}` gives prosemirror-view 1.44.3, a minor bump within 1.x. Audit after: **0 high, 8 moderate**.
- Pinned `"@forge/bridge": "latest"` to `"^7.5.0"`, because a plain `npm install` could have pulled a new major during the freeze.
- Tests 34/34, `forge lint` "No issues found.". The UI bundle file names (content hashes) are unchanged (`index-DEVtyEzj.js`, `index-UY2Xvkab.js`), which shows the runtime code is byte-for-byte the same.

**Packages that run install scripts (flagged):**
- static/app: `esbuild@0.28.2` (dev only, `postinstall: node install.js`, which picks a platform binary for Vite's build) and `iframe-resizer@4.4.5` (runtime dependency of `@forge/bridge`, `postinstall: node bin/post.js`, which prints an "IFRAME-RESIZER 5 is now available" notice; I read the file).
- app/: none.
- npm 11 warns that neither is covered by `allowScripts`. Nothing changed; for Jarvis: approve them explicitly or run `npm ci --ignore-scripts` (esbuild then needs its binary another way).

## 2026-12-12T15:53:49+01:00 — Evidence gaps (d), (e), (f): tests, the cap defined once, and a scan bug found by a test (branch feat/evidence-tests)
**What changed (commit 75242ce):**
- `app/src/engine/scanprogress.js` (pure) now holds **the only definition of `SCAN_CAP` (1000)**. It also holds `publicJob` (moved unchanged from scanstep.js), `scanTotal`, `capWarning`, and `scanProgressText`, the progress line that used to be inline in main.js; page and server now share one copy. service.js's duplicate `SCAN_CAP` (unused) is gone. A test fails if `SCAN_CAP =` appears in any other source file.
- `app/src/engine/teams.js` (pure): the team query, `parseUserTeams` and `teamsFromResponses`, moved out of `service.readTeams` without changing the rules. `readTeams` now sorts responses back into input order before assigning teams. Before, the order in which parallel requests finished could change a team's member order.
- Server tests with a mocked Forge runtime: `node --test --experimental-test-module-mocks` (Node 24.22.3), an in-memory KVS and a scripted Jira/Confluence/Teamwork Graph (`app/src/test/fakes.js`). No network, no site. `npm test` now runs `src/engine/test` and `src/test`.

**New tests (27; total 34 → 61, all pass):**
- (d) `engine/test/teams.test.js` (4): query shape (named operation, identity ARI, `first: 25`, no email/members fields); parsing (non-team nodes skipped, a nameless team labelled, an errors-or-no-edges body → failure, empty edges → no teams); one team per person, biggest first, ties by name, teams under 2 dropped, failures counted. `test/readteams.test.js` (2): every graph call is made **as the user**, one per person; a failure becomes a warning; a missing consent becomes the "needs your permission" warning, never an exception.
- (e) `engine/test/scanprogress.test.js` (5): cap defined once; `scanTotal`/`capWarning`; exact counts **only** for the starter (others get no done/total/scanned/cap/siteTotal/ms); percent 0→100; the exact progress strings (with the cap note, resumed note, no cap note on small sites or later phases, percentage for others). `test/scanstep.test.js` (5): on a 48,388-item site exactly 10 search pages and 1000 items are read, "200 of 1000 … 800 of 1000", then the warning "Only the 1000 most recently updated work items were scanned (of about 48388)."; short pages (60) stop at exactly 17 requests with no empty chunk; a 150-item site gives M = 150 and no warning; a failed count gives M = cap; **end to end** on 300 items with short pages, every item gets its page links and access list exactly once.
- (f) `test/healing.test.js` (7): refusals before any Jira call (no confirmation / no user / nothing selected); a handover the engine did not propose is never created; without CREATE_ISSUES (checked **as the user**) nothing is written; approved handovers become Task items as the app, labelled `fault-line-healing` + `fault-line-synthetic`, **no assignee**, HEURISTIC/SYNTHETIC text, linked "Relates", recorded; at most 12 per call; removal deletes only recorded tasks still labelled, keeps one a person relabelled, counts one already gone. `test/demoseed.test.js` (4): projects listed as the user with `action=create` over 2 pages (60 projects); start refuses (no confirmation, wrong count, no project, a project not offered, no CREATE_ISSUES) with **zero writes and no job**; a confirmed start records project key/name/org; the first step bulk-creates 30 items, each with the label and the `fault-line.synthetic` property, no assignee; removal deletes exactly the 29 still labelled (the search itself filters on the label), leaves the relabelled one, and warns about it.

**Mutation check (do the tests catch real bugs?):** I broke the code three ways, one at a time, ran `npm test`, then restored it:
- "ignore the cap in the page loop": first caught by **nothing** (59 pass). With 100 per page and 2 pages per step, the cap always fell on a step boundary. I added the short-page test, and now it's caught (1 fail).
- "seed removal ignores the label": caught (1 fail).
- "healing skips the permission check": caught (2 fail).

**Bug found by the new end-to-end test, and fixed:** `scanstep.issuesRange` assumed every stored chunk held 100 work items. Jira's `search/jql` may return fewer than `maxResults`. With 60-item pages the test showed **240 of 300** work items had their page links read; the rest were skipped or read twice.
- Effect: items without an access list are **hidden from everyone** (`visibleWorkFor` fails closed), so this was never a leak, only missing data.
- Fix: the job records `chunkSizes`, and `issuesRange` walks the real sizes. Jobs started before the fix fall back to 100 per chunk.
- **Did it affect any real scan?** The last real job (read through the dev trigger, `op=scanJob`): `issues 1000, issueChunks 10, linksDone 1000, aclDone 1000`. Ten chunks for 1000 items means every page was full, so **no live result was affected**.

`forge lint`: "No issues found.". Deployed to **development** as 4.38.0 (not production).

**Live check on development 4.38.0 (page "Rescan", 15:50–15:52 local):**
- Job: `issues 1000, issueChunks 10, chunkSizes [100 ×10], linksDone 1000, aclDone 1000, ms 146108`, 21 access lists recovered by the slow retry, warning "Only the 1000 most recently updated work items were scanned (of about 48388)."
- Snapshot counts match the runs before the change: people 48, work items 1000, docs 100, edges 1734.
- Progress line (the shared `scanProgressText`) seen in the page: "Scanning (page links): 720 of 1000 · 1000 work items so far…", "Scanning (access lists): 950 of 1000 …", "Scanning (pages): 40 of 100 …".
- **(d) team read, live, through the refactored `readTeams`:** teams real 1 / synthetic 5, 9 of 23 real people with a team. The preset "Team Product Team is unavailable" ran: "team Product Team becomes unavailable (9 people). 141 stalled · 1 delayed · 2 miss a due date · 2 orphaned page(s) · 12 weakened · scenario impact 47.9/100 · resilience 49 → 29".
- Evidence: `docs/evidence/2026-12-12-twg-team-scenario-live.png`, a crop of the scenario panel only. The map next to it shows real account names of the dev site, so it isn't committed.

## 2026-12-12T16:03:23+01:00 — Graph-scope time-box (Jarvis decision 1): every read verified, no new information; recommendation: remove the four scopes
Branch `spike/twg-work` (diagnostics only, not merged). Each probe ran **as the signed-in user** from About → "Teamwork Graph team probe" on development 4.39–4.43 and stored **shapes and counts only** (no titles, names or emails). I read the results through the dev trigger (`op=twgProbe`). Real results:

**1. What the graph offers (introspection, 36 query root fields).** Relevant fields and their arguments:
- `atlassianUserAssignedJiraWorkItems(userId!)` and `atlassianUserReportedJiraWorkItems(userId!)`
- `atlassianUserWorkItems(userId!, roles: ASSIGNED|CREATED|REPORTED|UPDATED|VIEWED, since!)`
- `atlassianUserWorkQuery(userId!)`, a union of 18 types (work items, pages, PRs, goals…)
- `confluencePageContributors(id!)`, `confluencePageOwners(id!)`, `confluencePageCreator(id!)`
- `jiraWorkItemHierarchy(id!, kinds: CHILD|PARENT|BLOCKS|BLOCKED_BY|LINKED)`
- `spacesByAtlassianTeam(teamAri!)` → `JiraSpace|ConfluenceSpace`
- `jiraSpaceWorkItems(spaceAri!)`

**2. Reads that worked (status 200, no errors):**
- `atlassianUserAssignedJiraWorkItems` for me: 2 `JiraWorkItem`s (`id` = `ari:cloud:jira:…:issue/…`, `issueId`), **both also in our scan**. Reported: 0.
- `confluencePageContributors(id: "ari:cloud:confluence:<cloudId>:page/<id>")` on **40 of 40** scanned pages: 11 contributors, 10 of them scanned people. **New person→page edges REST did not have: 0.** One page returned a null node, which the server flagged as a non-null violation.
- `jiraWorkItemHierarchy(id: issue ARI)` on **40** scanned work items (every 25th): 5 have related items, 10 related in total, all 10 in the scan. **Links REST did not have: 0.**
- `spacesByAtlassianTeam` for the one real team: **0 spaces**.

**3. Reads that failed:**
- `atlassianUserWorkItems` **with `roles`** (UPDATED, CREATED, VIEWED; every duration form) fails on the server with "An operation is not implemented: In evaluation not implemented yet". The API is Preview.
- **Without `roles`** it answers, with `since` as a duration: `P365D`, `365d`, `-365d` and `PT8760H` are accepted; `P1Y`, "365 days" and an ISO date are rejected with "Invalid duration string format". But the result then mixes assigned, created, updated *and viewed* items with no role marker. Viewing is not knowledge, so these can't become contribution edges without inventing data.
- `atlassianUserWorkQuery` with an inline fragment per type: "FieldsConflict … `status` returns different types" (my query; not pursued, same role problem).

**Verdict: not clean.**
- The graph can link people, work items and pages, and every read I needed works as the user.
- On this site it adds **0** person→page edges, **0** work-item links and **0** team spaces over the REST scan.
- The one signal REST lacks, "updated by", is blocked by the server's unimplemented `roles` filter.
- Wiring these reads in would make the integration look bigger without changing a single result, so I'm not doing it.

**Recommendation for Jarvis:** remove `read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence` and `read:graph:space:confluence` now (major version, nothing in production). The Teamwork Graph claim becomes: teams read as the user (`read:graph:user`, `read:graph:team`) for team scenarios, plus findings published as documents linked to work items (connector). Prepared on `release/judges`, verified on the **staging** environment, not production; see the next entry.

## 2026-12-12T16:09:11+01:00 — Judges' build on `release/judges` (5d09f09): staging only, eligibility passes
**Changes (RELEASE part A steps 1–3):**
- Removed the `spike-trigger` web trigger (manifest module, function, `src/spike.js`).
- Removed the Teamwork Graph diagnostics: About → "Teamwork Graph team probe", the `twgIntrospect` resolver, and `_rawSnapshotForTests`.
- Removed the **four unused graph scopes** (`read:graph:issue:jira`, `read:graph:project:jira`, `read:graph:page:confluence`, `read:graph:space:confluence`). I did this ahead of Jarvis's Monday decision because the time-box gave a clear answer. **Not in production.**
- Fixed two misleading scope comments: nobody is assigned, and Confluence writes are for demo data.
- Results: tests 61/61; UI build OK; `forge lint` gives 0 errors and 0 warnings, plus 1 "approval": "This deployment triggers a major version upgrade … because: Change due to scope modification" (expected).

**Staging, not production:**
- `forge deploy -e staging` gave **2.0.0**.
- `forge eligibility -e staging` (real output): "The version of your app [2.0.0] that's deployed to [staging] is **eligible for the Runs on Atlassian program**." Development (4.x, with the trigger) is still not eligible: "App is using a webtrigger module that can egress data".
- Installed staging on our own dev site, **Jira only** (`forge install -p Jira -e staging --confirm-scopes`). Installs now: development (Jira + Confluence) and staging (Jira).
- A fresh staging install **opens on the Demo company**: "SYNTHETIC demo data: Tarnwick Labs, a fictional software company…". This site → "This site has not been scanned yet" → Scan this site → "Scanning (work items): 600 of 1000 (capped at the 1000 most recently updated of about 48388) · 600 work items so far…".
- The scan finished (Confluence skipped, as staging has no Confluence install), and the map and scores match development: resilience 49, top people the same.
- **The team read works without the four scopes:** the preset "Team Product Team is unavailable · impact 47.9" appears on staging exactly as on development. Evidence: `docs/evidence/2026-12-12-staging-team-preset-without-graph-work-scopes.png`, a crop of that row only.
- UX nit seen: during the first scan, the "This site has not been scanned yet" box stays on screen under the progress line. Added to the UI polish queue.

**Branch state:** `main` has the tests and the fix (merged). `release/judges` = main + the judges' build commit and is **not merged**, waiting for Jarvis's scope confirmation. `spike/twg-work` holds the probes (pushed for the record, never merged). Development runs the spike build (4.43.0); before the next dev demo it gets main redeployed.

## 2026-12-12T16:17:25+01:00: Jarvis approved the scope removal; fresh-clone gate, then merged release/judges into main
Jarvis (2026-12-12): yes to removing the four graph scopes, to merging `release/judges` after a green fresh clone, and to scaling the Teamwork Graph claim to what is built and proven (team membership read + linked findings).

**First fresh clone (16:15): not green.** Tests 61/61 and build OK, but `forge lint` **exit 1**: `0 errors, 0 warnings, 1 approval`, which is "This deployment triggers a major version upgrade in the default environment because: Change due to scope modification". Lint compares against the default (development) environment, which still had the old scopes, so I didn't merge.

**Fix:** deployed `release/judges` 5d09f09 to **development** (not production) with `--approve MAJOR_VERSION_RULE`, giving **5.0.0**, "eligible for the Runs on Atlassian program". Then `forge install --upgrade -e development` on our dev site: "Upgrade complete!". Installs: development major 5, staging major 2, both on our dev site only. The development trigger is gone, so backend checks now go through the page.

**Second fresh clone (complete output):**
```
=== 2026-12-12T16:16:54+01:00 fresh clone of origin/release/judges into an empty directory
entries before: 0
HEAD 5d09f09 branch release/judges
node v24.22.3 npm 11.19.1 forge 16.1.0
=== npm ci (app)
7 moderate severity vulnerabilities
To address all issues, run:
  npm audit fix
Run `npm audit` for details.
exit 0
=== npm test
ℹ tests 61
ℹ pass 61
ℹ fail 0
exit 0
=== npm ci (static/app)
To address all issues (including breaking changes), run:
  npm audit fix --force
Run `npm audit` for details.
exit 0
=== build:ui
build/index.html                   2.05 kB │ gzip:  0.84 kB
build/assets/index-DPmnhzn0.css    6.83 kB │ gzip:  2.23 kB
build/assets/index-DH9erBYJ.js    30.04 kB │ gzip: 10.88 kB
build/assets/index-Dut1gOnA.js   136.73 kB │ gzip: 45.81 kB
✓ built in 575ms
exit 0
=== forge lint (full output)
The linter checks the app code for known errors. Warnings are issues you should fix, but they won't stop the app code from building.
Press Ctrl+C to cancel.
No issues found.
exit 0
=== scopes in this manifest
-storage:app -read:jira-work -read:jira-user -write:jira-work -read:page:confluence -read:space:confluence -read:comment:confluence -read:confluence-user -write:page:confluence -read:graph:user:atlassian -read:graph:team:atlassian -write:object:jira -read:object:jira -delete:object:jira 
=== webtrigger / spike references
none
=== done 2026-12-12T16:17:06+01:00
```
Result: install OK, **tests 61/61, build OK, `forge lint` "No issues found." exit 0**, 14 scopes, no trigger or probe references. Merged into main.

## 2026-12-12T16:21:38+01:00: second site: development install refused (account isn't site admin); install-link environment answered; score investigation

**Jarvis's second-site order, step 1: real output** (16:19, main 76a1ba8, development 5.0.0):
```
$ forge install -e development --site dunhillgri22-1797086032867.atlassian.net --product jira --non-interactive
Your app will be installed into Jira. Once this is done, you can install your app into any other Atlassian apps.
Installing your app onto Jira on dunhillgri22-1797086032867.atlassian.net.
Your app will be installed with the following scopes:
- storage:app  - read:jira-work  - read:jira-user  - write:jira-work  - read:page:confluence  - read:space:confluence
- read:comment:confluence  - write:page:confluence  - read:confluence-user  - read:graph:user:atlassian
- read:graph:team:atlassian  - write:object:jira  - read:object:jira  - delete:object:jira
WARNING: You are about to install a development app to a production site. ...
Installing your app in Jira on to development...
Error: Insufficient permissions to install app (requestId: 713b927d0871434b8b1499fb29c15a18)
To install the app on this site, generate an installation link in the developer console and share it with the site admin: https://developer.atlassian.com/console/myapps/4b1b98e7-d930-432a-a6c5-5b600b7ce319/manage/distribution
We detected your app requires scopes across multiple Atlassian apps.
Run forge install for each of the following:
 - forge install -p Jira -s dunhillgri22-1797086032867.atlassian.net -e development
 - forge install -p Confluence -s dunhillgri22-1797086032867.atlassian.net -e development
Your app in development was not installed on any Atlassian apps on https://dunhillgri22-1797086032867.atlassian.net/.
Error: Failed to install into the following Atlassian apps: Jira. Run forge install again to reattempt this installation.
exit 1
```
(The scope list is joined onto fewer lines here; otherwise the output is verbatim.) `forge install list` afterwards: still only our two installs on one-atlas-tryu (development major 5, staging major 2). Nothing was installed on the new site.

**Diagnosis (real output; no secret printed):**
- `forge whoami`: the CLI account is bardhojorgo22, the invited account.
- With the same account's API token on the new site: `/rest/api/3/myself` 200.
- `mypermissions`: `{'BROWSE_PROJECTS': True, 'CREATE_ISSUES': True, 'ADMINISTER': False}`.
- Groups: `analytics-admins-…, analytics-users-…, assets-users-…, goals-users-…, jira-users-…, projects-users-…`. **No site-admins group.**
- `--verbose` install: `"message": "Authorization failed: Principal has insufficient permissions", "errorType": "PERMISSION_DENIED", "statusCode": 403` (second requestId 450b626655b949159262f418f775eef2).
- So the account is a Jira user on the site but **not site admin**. Either the admin role hasn't been applied or accepted, or a different role was granted. PLAN: BLOCKED ON JOANI 5, with exact steps.

**Steps 2–5 not done (not tested, not claimed):** opening the app on a site without Confluence, loading demo data into KAN, the scan, the cascade, the agent actions, the capability panel, and screenshots. I can't install a development app there without site admin. An install link needs production, and that isn't allowed yet. Nothing was created on the new site, and its 3 KAN tasks weren't touched. Write access through the API token exists (CREATE_ISSUES true), but I didn't use it: the order is to seed through the app's own dialog.

**Finding for step 2 from the CLI alone:** on a Jira-only site, Forge still lists a Confluence install step, because the manifest asks for Confluence scopes. Whether the Jira-only install works is unproven on a site **without** Confluence. Our staging install is Jira-only, but on a site that has Confluence, where the scan said "Confluence skipped". This is the first thing to check once access exists.

**Step 6:** nothing in our code blocks the install. The block is the account's role, so no code changed.

**Step 7:** docs/RELEASE.md part B now answers it: a shareable install link needs **production**. The installing user must be admin of the site. Development and staging go through `forge install` by contributors, who also need site admin (shown above). From Feb 1, 2027, dev/staging deployments have a TTL. Sources: developer.atlassian.com distribute-your-apps and staging-and-production-apps (read today through the web-fetch agent).

**UI polish item 2 (score clarity): investigation only, no code changed.** Measured in WSL with the engine on the demo company (`generateDemoCompany()`, default config):
```
== Priya Raman: stalled 14, delayed 25, atRisk 15, impact 18.9, resilience 67 -> 59
== Aisha Bello: stalled 1, delayed 3, atRisk 1, impact 1.8, resilience 67 -> 66
== Sven Aalto: stalled 0, delayed 13, atRisk 2, impact 1.3, resilience 67 -> 64
Total criticality 586.8, weighted fragility before 193.7 => 67
Items whose top holder is Priya Raman: 18, criticality 115.0 (19.6% of total), already-counted fragility 77.4
their fragility reasons before: { 'single contributor': 18 }
max possible drop if all her items went to fragility 1: 6.4 points
```
- The "49 → 46" in Jarvis's screenshot is **This site** mode (live-scan resilience is 49; the demo company starts at 67). It's not the demo company, which fits polish item 4: judges should land on demo.
- Why the drop is small: resilience is criticality-weighted 1 − fragility over *all* items, measured **before** anyone leaves. Priya's 18 items are already priced in as single-contributor fragile (fragility 0.67 of a possible 1 on average). The ceiling is ~6.4 points on demo, even if all her items went to fragility 1, and she only holds ~20% of the criticality.
- So stalled and missed counts barely move resilience by design. It's a standing property of the org, while the impact score and the tiles describe the scenario. Neither formula nor seed is "wrong". The fix is wording: say on screen what each number means, and lead with the headline (stalls / misses), not the resilience delta. **No formula tuning and no seed change** (a seed change would only be justified if the story were wrong, and it isn't).

## 2026-12-12T19:43:03+01:00: second site, retry after "access done": still refused; cause found (Jira role is "User", not admin)
Jarvis: bardhojorgo22 accepted the invite and is Site admin. Two retries (19:41 and 19:42, main fbbf724), same command:
```
$ forge install -e development --site dunhillgri22-1797086032867.atlassian.net --product jira --non-interactive
Error: Insufficient permissions to install app (requestId: 1f1655c29d734d05a90153a1b16ef104)
...
Error: Failed to install into the following Atlassian apps: Jira.
exit 1          (second retry: requestId b1092331f7744393a2ff50903d430811, same result)
```
Same checks as before, both times: Jira `mypermissions` → `ADMINISTER: False`; groups unchanged (no admin group); `/wiki/rest/api/space` → **401** (the site has no Confluence, as stated).

**Read-only look in admin.atlassian.com** (Chrome, signed in as the same account; `/rest/api/3/myself` in the browser returns the same accountId as the CLI):
- Users list: this account shows **"Site admin · Active"**. There is also a **second, pending invite to a misspelled address** (`…@gmai.com`, missing the "l"), also marked Site admin. I left it alone; it's not ours to remove.
- The account's app page, roles per app: Insights **App admin, User**. Assets, Goals, **Jira** and Projects: **User** only. Jira plan: Standard.
- **Cause:** the "Site admin" label doesn't give admin rights in Jira here. Jira grants the account only the *User* role, Jira's own permission check says ADMINISTER false, and Forge refuses to install into Jira. I changed no roles or settings (it's account administration, Joani's call). Nothing was installed or created on that site.
- Still not tested: steps 2–5 (the Confluence-less check first, then demo data in KAN, the scan, cascade, agent, capability panel, screenshots).

## 2026-12-12T19:48:08+01:00: second site, retry 3 (Jira App admin + User access admin granted): still refused; nothing changed
Jarvis: bardhojorgo22 now has App admin on Jira Administration and Jira User access admin. Retry at 19:46:59 (main 883cbe3).
- **The account now has Jira admin rights:** `mypermissions` → `ADMINISTER: True`. New groups: `jira-admins-…`, `jira-user-access-admins-…`, `assets-admins-…`, `goals-admins-…`, `projects-admins-…` (plus the earlier user groups). Still **no site-admins group**.
- `/wiki/rest/api/space` → **401** (no Confluence on the site).
- Install, same command as before:
```
Error: Insufficient permissions to install app (requestId: e6455256950e49b8bfe438073b2a5dc5)
 - forge install -p Confluence -s dunhillgri22-1797086032867.atlassian.net -e development   (listed again although the site has no Confluence)
Your app in development was not installed on any Atlassian apps on https://dunhillgri22-1797086032867.atlassian.net/.
Error: Failed to install into the following Atlassian apps: Jira. ...
exit 1
```
- `--verbose` (request id a3d118f1ed594c6b9e84759b54db6730): the GraphQL mutation `forge_cli_installApplication` returned `"message": "Authorization failed: Principal has insufficient permissions", "errorType": "PERMISSION_DENIED", "statusCode": 403`, thrown at `InstallationsGraphqlClient.submitInstallMutation`. Exit 1.

**The account's roles as the site shows them** (admin.atlassian.com, org dunhillgri22-1797086032867, Users, (the second account; name masked 2026-12-12), Apps tab; read-only, 19:48). Header label: **Site admin**, Active.

| App | Plan | Roles |
|---|---|---|
| Insights | Free | App admin, User |
| Assets | Free | App admin, User |
| Goals | Free | App admin, User |
| Jira Administration | None | App admin |
| Jira | Standard | User, User access admin |
| Projects | Free | App admin, User |

The only org-level role on the users list is **Organization admin**, held by the other account (the site owner). This account doesn't have it.

**Likely cause (not proven):** SPIKES.md (lines 103 and 256, from the Teamwork Graph docs read during the spikes) says *"Installing an app with Teamwork Graph scopes needs an org admin."* Our manifest still asks for `read:graph:user:atlassian` and `read:graph:team:atlassian`. With Jira admin present and org admin the only role missing, that's the most likely reason. Proving it means either making the account Organization admin (Joani's decision) or installing a build without graph scopes (a scope change, so not done). **Nothing was changed:** no roles, no settings, no scopes, nothing on that site.

**If confirmed, it matters for judges:** a judge who is site admin but not org admin couldn't install. README line 25 hedges this today ("may need an org admin"); it has to become a firm statement or be resolved before the link goes out.

## 2026-12-12T19:51:03+01:00: Jarvis test: judges' build on development, install as site admin only, still refused
Jarvis: don't make the account org admin (judges will be site admins). Deploy release/judges to development and retry as site admin only.
- `release/judges` = 5d09f09, merged into main earlier today. `git diff --name-only release/judges HEAD -- app` → **0 files**, so main's app is the judges' build. Manifest graph scopes: only `read:graph:user:atlassian` and `read:graph:team:atlassian` (plus the `graph:connector` module).
- `npm run build:ui` ok, then `forge deploy -e development --non-interactive`: "✔ Deployed", **version 5.1.0**, "eligible for the Runs on Atlassian program". (5.0.0 was already this build. The three earlier retries ran against it too.)
- Install (19:49, account unchanged: site admin + Jira App admin + Jira User access admin, **not** org admin):
```
Your app will be installed with the following scopes:
- write:object:jira  - read:object:jira  - delete:object:jira  - storage:app  - read:jira-work  - read:jira-user
- write:jira-work  - read:page:confluence  - read:space:confluence  - read:comment:confluence  - write:page:confluence
- read:confluence-user  - read:graph:user:atlassian  - read:graph:team:atlassian
WARNING: You are about to install a development app to a production site. ...
Installing your app in Jira on to development...
Error: Insufficient permissions to install app (requestId: a06204bd5fbd452896d41141eff86843)
...
 - forge install -p Confluence -s dunhillgri22-1797086032867.atlassian.net -e development
Your app in development was not installed on any Atlassian apps on https://dunhillgri22-1797086032867.atlassian.net/.
Error: Failed to install into the following Atlassian apps: Jira. ...
exit 1
```
(The scope list is joined onto fewer lines here; otherwise verbatim.) `forge install list`: unchanged, no install on the new site.
- **Result: site admin is not enough for this build** on this site.
- **What isn't proven:** that the graph scopes are the reason. The 403 doesn't name a scope or a rule. The org-admin rule for Teamwork Graph scopes comes from the docs (SPIKES.md lines 103 and 256), not from this error. A dev install from the CLI could also have its own requirement. PLAN has a cheap test that tells these apart and doesn't touch Fault Line's scopes. Proposal written; **waiting for Jarvis's decision; no scope change.**

## 2026-12-12T19:53:32+01:00: scope bisect (Jarvis approved): the throwaway app can't be registered without accepting terms plus a billing clause, so it's blocked on Joani
- Scaffolded outside the repo in `/home/hp/fl-scopetest`: a minimal `jira:globalPage` with a static HTML page, no function, and layer A's manifest (`storage:app` only).
- `forge register --non-interactive "FL scope test (throwaway, delete)"` → `[MISSING_INPUT] "Select or create a Developer Space:"`, exit 1.
- With `-s 7cac79a1-… (Fault Line)`: "✔ You are assigning your app to this Developer Space: Fault Line", then:
  > [ ] By continuing, I agree to the Atlassian Developer Terms and the Privacy Policy. If any Forge app added to this Developer Space exceeds the free usage allowance, I agree to be billed for any excess usage based on the then-current price.

  `Error: [MISSING_INPUT] "Do you accept?" needs an answer`, exit 1.
- **Stopped there.** Accepting terms is Joani's call, and the billing clause falls under the hard limit (no billing prompts), so I didn't use `--accept-terms`. **Nothing was registered**: the manifest has no app id, and the developer console has no new app. PLAN: BLOCKED ON JOANI 6, with the exact command.
- Layer plan, once registered. Each layer: fresh deploy to development, install as site admin only, uninstall before the next layer.
  - A: `storage:app`
  - B: A + `read:jira-work`, `read:jira-user`, `write:jira-work`, `write:object:jira`, `read:object:jira`, `delete:object:jira` (Jarvis's "7 Jira scopes" counts `storage:app`; there are 6 besides it). The `*:object:jira` scopes are Teamwork Graph connector writes. If B fails, I split it: B1 = the 3 REST scopes, B2 = + the 3 object scopes.
  - C: B + the 5 Confluence scopes
  - D: C + `read:graph:user:atlassian`, `read:graph:team:atlassian`

## 2026-12-12T20:02:34+01:00: UI polish queue (Jarvis items 1–7) on feat/polish → merged; development 5.3.0
While the scope bisect waits on Joani (BLOCKED 6). All screenshots are demo-company mode only: Tarnwick Labs, every name invented.

**What changed** (app/static/app, plus the new engine module app/src/engine/headline.js):
1. **Headline** above the map. `scenarioHeadline(result)` builds it from the engine result only: stalled, delayed and atRisk from `summary`, plus the latest due date among the at-risk rows. Overview: the top preset, run through the same `simulate`. Demo: "Biggest single-person risk: losing Priya Raman stalls 14 items and delays 25; 15 miss their due date by 2027-02-08." It says "single-person" because Team Platform's impact is higher (29.8 vs 18.9). The live scrubber ends at "Day 56 · 2027-02-08 · 15 of 15 due dates missed", the same date as the headline.
2. **Score help**, one line each, as text and tooltip (`SCORE_HELP`). Scenario view: impact (18.9) is now the big number, and resilience 67 → 59 is secondary, with "it moves little in a scenario because single-holder work is already counted as fragile". This is the honest finding from the investigation. **No formula or seed change.**
3. **Labels**: greedy collision avoidance, by priority (hover/selected > unavailable > top 3 > node size). A label that would overlap one already drawn is skipped and appears on hover. Before: "Owen Clarke" and "Julian Park" overprinted each other. After: no text overlaps text. **Remaining:** a label can still sit on a neighbouring circle (e.g. Jonas Berg's name over Pablo Ruiz's node).
4. **Demo shows no real names:** new test `demonames.test.js` checks that no demo person has an account id or is "Former user". The landing default was already demo (`settings` default `dataset: demo`, service.js line 31). A fresh install lands on the demo company; a user who picked "This site" keeps it.
5. **"Former user"**: no map label. The tooltip says it's a deleted or deactivated account whose name Atlassian hides, plus how many items only it held. The ranked list adds "(left the site)". **Not checked live:** the demo has no such account, and I didn't open This site for screenshots.
6. **Accessibility:** shapes as well as colour. Stalled has a dark centre, weakened is hollow, a missed due date gets a ring, unavailable gets ✕. All are in the legend, which now fits on one line. Reduced motion (`prefers-reduced-motion`): no ripple or pulse, the cascade is fully shown at once, the scrubber jumps to the end state (no autoplay), the layout settles before the first frame, and a CSS rule stops transitions. **Not tested in a browser:** the OS setting can't be switched from the extension. Code only.
7. **First scan:** when the "not scanned yet" box is on screen and a scan starts, it becomes "Scanning this site…" with the live progress line (`#emptyProgress`). **Not tested live:** the dev site already has a snapshot.

**Tests:** 61 → **67** (headline.test.js 5, demonames.test.js 1). **Deploys** (development only, manifest unchanged): 5.2.0, then 5.3.0 (legend fix), both "eligible for the Runs on Atlassian program". Nothing on staging; no production.

**Evidence** (docs/evidence, demo only, app area cropped):
- `2026-12-12-polish-before-overview-demo.png`, `…-before-scenario-priya-demo.png` (dev 5.1.0)
- `…-after-overview-demo.png`, `…-after-scenario-priya-demo.png` (dev 5.3.0)

The first load after the 5.2.0 deploy sat on "Loading…" for ~20 s, then rendered. The only console error was Jira's own Statsig telemetry (`xp.atlassian.com … Failed to fetch`), not Fault Line.

**Fresh clone of origin/feat/polish (full output):**
```
=== 2026-12-12T20:01:42+01:00 fresh clone of origin/feat/polish
HEAD 82adaf0; node v24.22.3
app npm ci exit 0
npm test exit 0
ℹ tests 67
ℹ pass 67
ℹ fail 0
static/app npm ci exit 0
build:ui exit 0
build/assets/index-D91Fi3rt.css    7.74 kB │ gzip:  2.48 kB
build/assets/index-BiwrbDpr.js    30.04 kB │ gzip: 10.88 kB
build/assets/index-7JLJpIFh.js   139.77 kB │ gzip: 46.88 kB
✓ built in 929ms
forge lint exit 0
The linter checks the app code for known errors. Warnings are issues you should fix, but they won't stop the app code from building.
Press Ctrl+C to cancel.
No issues found.
```
Merged feat/polish into main (--no-ff).

## 2026-12-12T20:53:12+01:00: scope bisect with a throwaway app: the two Teamwork Graph READ scopes block a site-admin install
Joani registered "FL scope test (throwaway, delete)" (app e4d05cd6-9a01-4a75-a86b-3d673147df8c, Fault Line Developer Space).
- **The app:** one `jira:globalPage` with static HTML, no function. Before running, the script checked the manifest id wasn't the real app's.
- **Each layer:** rewrite the scopes, `forge deploy -e development --non-interactive --approve MAJOR_VERSION_RULE` (throwaway only), `forge install -e development --site dunhillgri22-1797086032867.atlassian.net --product jira --non-interactive` as bardhojorgo22, then uninstall.
- **The account:** site admin + Jira App admin + Jira User access admin, **not** org admin. Its roles didn't change during the test.

**First attempt (20:38–20:43): invalid, and not counted.** For B–D the deploy printed only the major-version "approval" notice and no "✔ Deployed". A non-interactive deploy stops there, so B–D re-installed layer A's build. My filter also hid the install-time scope list. I noticed both and re-ran every layer with `--approve` and the printed scope list captured.

**Second attempt (real output; the scope list is what Forge printed at install time):**
```
LAYER A (20:44:09)  deploy exit 0 "✔ Deployed … with 1 approval acknowledged"
  scopes: storage:app
  ✔ Install in Jira complete!   → install exit 0, then "✔ Uninstalled"
LAYER B (20:45:37)  deploy exit 0
  scopes: storage:app read:jira-work read:jira-user write:jira-work write:object:jira read:object:jira delete:object:jira
  ✔ Install in Jira complete!   → install exit 0, then "✔ Uninstalled"
LAYER C (20:47:13)  deploy exit 0
  scopes: B + read:page:confluence read:space:confluence read:comment:confluence write:page:confluence read:confluence-user
  ✔ Install in Jira complete!   → install exit 0, then "✔ Uninstalled"
LAYER D (20:48:53)  deploy exit 0
  scopes: C + read:graph:user:atlassian read:graph:team:atlassian
  Error: Insufficient permissions to install app (requestId: 7f4371ce9d44463ebee5f3fd6b914ab8)
  Error: Failed to install into the following Atlassian apps: Jira.   → install exit 1
CONTROL E (20:49:31) deploy exit 0
  scopes: storage:app read:graph:user:atlassian read:graph:team:atlassian
  Error: Insufficient permissions to install app (requestId: 70b48df99fa94ca4bc7f6a5eb8e1bc5f)   → install exit 1
```
**Result:**
- The blocker is **`read:graph:user:atlassian` + `read:graph:team:atlassian`**. With them, a site admin who isn't an org admin can't install, even with only `storage:app` besides them (control E).
- Jira (7), Teamwork Graph **object write** (`*:object:jira`) and Confluence (5) scopes all install as site admin only, and Confluence scopes install fine on a site **without Confluence** (layer C).
- This matches the docs note in SPIKES.md (org admin for Teamwork Graph scopes), now narrowed to the **read** scopes.

**Cleanup:**
- `forge install list` for the throwaway app afterwards: none.
- Deleted in the developer console (Settings → Delete app → confirm "once you've deleted an app, it can't be restored"). "My apps" now shows **1** app, `fault-line`.
- Local scaffold `/home/hp/fl-scopetest` removed.
- Nothing remains on dunhillgri22-1797086032867 from this test.

**Jarvis's decision rule applied** ("graph scopes are the blocker"): branch `feat/no-graph-read` (9094ed8, pushed, **not merged, not deployed**):
- **manifest:** `read:graph:user:atlassian` and `read:graph:team:atlassian` removed. 12 scopes left: storage:app, read:jira-work, read:jira-user, write:jira-work, read:page/space/comment:confluence, read:confluence-user, write:page:confluence, write/read/delete:object:jira.
- **Code removed:** `readTeams`/`scanTeams` (service.js), the `scanTeams` resolver (index.js), the page step "Reading teams from the Teamwork Graph…" (main.js), the Teamwork Graph read capability probe (capabilities.js), engine `teams.js`, plus `teams.test.js` and `readteams.test.js`. `withTeams` (pure engine) stays.
- **Docs:** README says plainly that Fault Line writes findings to the graph and reads nothing from it, and why. RULES-NOTES marks the Teamwork Graph bonus **Weak (said plainly)**. The install note says site admin is enough (based on this test).
- **Fresh clone of origin/feat/no-graph-read:**
```
=== 2026-12-12T20:52:27+01:00 fresh clone of origin/feat/no-graph-read
HEAD 9094ed8; node v24.22.3
app npm ci exit 0
npm test exit 0
ℹ tests 61
ℹ pass 61
ℹ fail 0
static/app npm ci exit 0
build:ui exit 0
✓ built in 511ms
forge lint exit 1
The linter checks the app code for known errors. Warnings are issues you should fix, but they won't stop the app code from building.
0:0     approval This deployment triggers a major version upgrade in the default environment because: Change due to scope modification
⚠ 1 issue (0 errors, 0 warnings, 1 approval)
scopes: storage:app read:jira-work read:jira-user write:jira-work read:page:confluence read:space:confluence read:comment:confluence read:confluence-user write:page:confluence write:object:jira read:object:jira delete:object:jira 
graph read refs in code: 0
```
- **`forge lint` exit 1 is the expected scope-change approval** (`0 errors, 0 warnings, 1 approval`, "Change due to scope modification"). It clears once the change is deployed to development with `--approve MAJOR_VERSION_RULE`, which is a scope change to the real app and **waits for Jarvis's OK**.
- **Still unproven:** the throwaway app had no `graph:connector` module, which the real app does have. Only installing the real branch build on the second site shows whether site admin is enough for the real app. That's the first step after the OK.
- **What we lose:** real-team scenarios on This site (one real team, 9 of 23 people, in today's live scan). The demo company and Tarnwick demo data keep their teams.

## 2026-12-12T21:03:48+01:00: real app without graph read scopes installs as site admin on the Jira-only second site; demo data, scan, panels; merged
Jarvis OK: deploy feat/no-graph-read to development only and install on dunhillgri22-1797086032867 as site admin only.

**Deploy and install (real output, 20:54):**
```
$ forge deploy -e development --non-interactive --approve MAJOR_VERSION_RULE
✔ Deployed
Deployed fault-line to the development environment with 1 approval acknowledged.
ℹ The version of your app [6.0.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.
$ forge install -e development --site dunhillgri22-1797086032867.atlassian.net --product jira --non-interactive
Your app will be installed with the following scopes:
- storage:app - read:jira-work - read:jira-user - write:jira-work - read:page:confluence - read:space:confluence
- read:comment:confluence - write:page:confluence - read:confluence-user - write:object:jira - read:object:jira - delete:object:jira
WARNING: You are about to install a development app to a production site. ...
✔ Install in Jira complete!
We detected your app requires scopes across multiple Atlassian apps.
Run forge install for each of the following:
 - forge install -p Confluence -s dunhillgri22-1797086032867.atlassian.net -e development
Your app in the development environment is now installed in Jira on dunhillgri22-1797086032867.atlassian.net.
install exit 0
```
(The scope list is joined onto fewer lines here.) The account is unchanged: site admin + Jira App admin + Jira User access admin, **not org admin**. **Site admin is enough for the real app, `graph:connector` module included.** Forge still suggests a Confluence install, but the site has none; the Jira install works on its own.

**Second site, in the order Jarvis asked (browser, signed in as the same account):**
1. **Without Confluence:** the page loads and lands on the demo company (same headline and numbers as on our dev site). No error anywhere. The agent button is hidden, because `rovo.isEnabled()` is false here (Jira "Standard trial"). This partly covers S9 (Rovo off): the core works and the agent entry point disappears.
2. **This site, before any scan:** the "This site has not been scanned yet" box. **Bug found:** the demo map stayed drawn behind the box (the canvas wasn't cleared), and so did the legend. Fixed on the branch (6.1.0): empty state clears the canvas and hides the legend. Not re-checked live, because the site now has a snapshot.
3. **Load demo data into KAN:**
   - The picker starts at "Choose a project…" and lists the site's projects, so I picked KAN by typing. The Confluence space select shows **"No pages"**, with no error.
   - Confirmation step: "Create demo data in KAN? · Project: KAN · My Data Science Team · 150 new work items … 72 dependency links … labelled fault-line-synthetic … Nobody is assigned or notified. · No Confluence pages." I clicked "Create 150 work items in KAN".
   - Progress showed work items 30/150 at 12 s and 90/150 at 45 s, then links and statuses. Result: "Demo data created: 150 work items in KAN … Link direction checked on KAN-4 -> KAN-5: reversed and fixed."
   - The new items start at KAN-4. The 3 existing tasks (KAN-1..3) weren't touched (the seed only creates).
4. **Scan (light: 170 work items on the whole site):** polish item 7 works live. The box became "Scanning this site…" with "Scanning (access lists): 0 of 170 · 170 work items so far…", then 100 of 170. It finished in about 30 s.
   - Overview: resilience **59**. Presets: "Priya Raman is out tomorrow" impact 24.5, "Team Platform (synthetic)" 30.6, "Vendor Lumen Contracting (fictional vendor)" 2.3. Headline: "Biggest single-person risk: losing Priya Raman stalls 25 items and delays 2; 24 miss their due date by 2027-02-07."
   - Cascade (Priya): 25 stalled, 2 delayed, 24 miss a due date, 0 orphaned pages, 16 weakened, impact 24.5, resilience 59 → 54. The scrubber ended at "Day 57 · 2027-02-07 · 24 of 24 due dates missed · 25 stalled", the same date as the headline.
   - **This site shows one real account:** the site owner, holder of the example projects' work. That's allowed in This site mode, but none of the evidence crops include it.
5. **Agent: not testable on this site** (Rovo not enabled). Agent actions were last verified on our dev site (earlier DEVLOG). **Publish findings: not tried** (the connector isn't connected here; it would be a write).
6. **Capability panel:** "core: available · rovo: unknown · teamworkGraphWrite: not_enabled · mcp: unknown". No Teamwork Graph read line, as intended. **Bug:** rovo showed "unknown" although the page knew it was off. Fixed (the panel now uses the page's `rovo.isEnabled()` result). Re-checked live on 6.1.0: "rovo: not_enabled".

**Evidence** (docs/evidence, crops with synthetic names only, `2026-12-12-site2-*`): no-confluence-landing-demo, seed-confirm-KAN, first-scan-progress-box, headline-site-mode, overview-panel-synthetic, scenario-panel-priya, capability-panel.

**Fresh clone of origin/feat/no-graph-read after the fixes:**
```
=== 2026-12-12T21:02:47+01:00 fresh clone of origin/feat/no-graph-read
HEAD beb6a04; node v24.22.3
app npm ci exit 0
npm test exit 0
ℹ tests 61
ℹ pass 61
ℹ fail 0
static/app npm ci exit 0
build:ui exit 0
✓ built in 513ms
forge lint exit 0
No issues found.
```
Lint is green now that development carries the same scopes. **Merged into main.** Our first dev site was upgraded too (`forge install --upgrade … one-atlas-tryu` → "✔ Upgrade complete!"), so both development installs are major 6, Up-to-date. Staging (2.0.0, our dev site only) still has the older scope set; it gets updated with the next staging deploy. No production deploy.

**Forge usage, developer console → fault-line → Usage and charges, "Current month, Dec 01 to Dec 12"** (the page says data may be up to 1 hour delayed):

| Usage type | Included | Used | Left |
|---|---|---|---|
| Functions compute | 200,000 GB-seconds | 530.8 GB-s | ~199,469 GB-s (99.7% left) |
| Key-value store reads | 0.1 GB | **0.0594 GB** | **0.0406 GB (41% left)** |
| Key-value store writes | 0.1 GB | 0.0178 GB | 0.0822 GB (82% left) |
| Logs written | 1 GB | 0 GB | all |
| Object store, SQL, containers, LLM | (various) | 0 | all |

Extra usage charges: **$0**, forecast **$0**.
- **Risk: KV reads.** 59% of the monthly 0.1 GB went in 12 days. A "This site" page load reads the whole snapshot from KVS, and so does every scan step.
- **Rule from now on:** keep test scans light (small sites, the 1000-item cap only when needed), avoid needless "This site" reloads on the big dev site, and prefer the demo company for UI checks (it uses no KVS).
- Re-check before the video recording and before Dec 21.

## 2026-12-12T21:15:56+01:00: storage reads cut (Jarvis work order item 1)
**Why:** 0.0594 of the month's free 0.1 GB of app-storage (KVS) reads were used by Dec 12. Forge bills KVS reads by the size of the data returned; an empty read counts as 1 KB, and usage counts across all environments (Forge pricing page and usage-metrics page, read today). Whether installs on other people's sites count against our allowance isn't stated plainly; the console's "Site breakdown" suggests they do, so I assume they do.

**Where the bytes went (code read):**
- Every "This site" graph load, Rovo action and MCP call read the whole saved scan (uncompressed JSON).
- Every page-link and access-list scan step re-read one or two whole chunks of 100 work items, only to get ids and keys.

**Changes (branch feat/kvs-reads, merged):**
- `app/src/packed.js`: values stored gzip-compressed (`z1:` + base64). Old plain values are still read.
- The saved scan and the scan's working chunks are stored compressed.
- An `[id, key]` index per chunk, so page-link and access-list steps read about 1 KB instead of about 75–150 KB.
- Graph loads read the small summary `snapshot:info` first. A warm Forge function instance that already holds that same scan (same `scannedAt`) skips the full read. The cached copy is the stored text, parsed fresh on each call, so no caller can change it for the next.
- A stale warning ("Teams are read after the scan…") is gone from new scan summaries; teams aren't read any more.
- One log line per scan with sizes only (no names), to check real compression.

**Measured, harness** (`app/src/test/kvsreads.test.js`, a scripted site of 1000 work items, 23 people, 40 pages; it counts bytes the way Forge bills, empty read = 1 KB). "Before" is the same test run against main before the change:

| | Before | After |
|---|---|---|
| One full scan (42 steps) | 4,486,439 bytes | 94,396 bytes (−98%) |
| Largest page-link step | 152,702 | 1,534 |
| Largest access-list step | 76,596 | 1,012 |
| Final saving step | 1,418,667 | 53,722 |
| One "This site" graph load, cold | 876,872 | 70,245 (−92%) |
| Same, warm instance | 876,872 | 192 |
| Bootstrap (settings + summary) | 1,278 | 1,216 |

The test also asserts budgets about 25% above the "after" numbers, so a regression fails. Old-format snapshots still load, and a new scan replaces the cached one.

**Real data** (development 6.2.0 on the second site, 170 work items):
- The old uncompressed scan still loaded.
- A rescan took about 40 s, and the page showed the same headline and numbers afterwards.
- `forge logs`: `snapshot saved: 14043 chars stored (89090 as plain JSON), 1 chunk(s), 170 work items`. That's **6.3×** on real data. The harness's synthetic data compresses better (12.5×), so expect a real cold load to read about 1/6 of what it did, not 1/12.
- How often Forge reuses a warm instance isn't measured, so projections below assume every load is cold.

**Fresh clone of origin/feat/kvs-reads:**
```
=== 2026-12-12T21:15:20+01:00 fresh clone of origin/feat/kvs-reads
HEAD 2d8c49a; node v24.22.3
app npm ci exit 0
npm test exit 0
ℹ tests 65
ℹ pass 65
ℹ fail 0
KVS_READS {"scan":{"steps":42,"totalBytes":94396,"byPhase":{"work items":{"steps":4,"bytes":1621,"max":422},"page links":{"steps":13,"bytes":16006,"max":1534},"access lists":{"steps":21,"bytes":20993,"max":1012},"pages":{"steps":2,"bytes":928,"max":467},"saving":{"steps":1,"bytes":1126,"max":1126},"done":{"steps":1,"bytes":53722,"max":53722}}},"pageLoad":{"bootstrapBytes":1216,"graphBytes":70246,"graphGets":3,"repeatGraphBytes":192},"snapshotStoredBytes":70246}
static/app npm ci exit 0
build:ui exit 0
✓ built in 522ms
forge lint exit 0
No issues found.
```

**Projection per judge session** (estimates, cold loads only; the parts marked "est." aren't measured):
- Judge site like our second site (about 170–200 work items after "Load demo data").
- Session: about 10 page opens (bootstrap plus a few empty 1 KB reads, about 5 KB each, so 50 KB), one "Load demo data" (est. ≤ 200 KB: about 30 seed steps reading a job record of up to about 6 KB), one scan (est. about 30–50 KB, scaled from the harness with real compression), 10 "This site" loads plus 10 agent or MCP questions on site data (20 × about 15 KB = 300 KB).
- **About 0.6 MB per judge session after, against about 2.5–3 MB before.**
- 0.1 GB a month is about 100 MB, so about **160 such sessions a month** (about 35 before).
- A judge with a big site (cap 1000 items, about 140 KB per cold load): about 3 MB per session, about 30 a month.
- **A handful of judges can't exhaust the allowance.** Our own testing is the bigger risk. December has about 40 MB left; judging (Jan 5 – Feb 3) falls in January's fresh allowance.

## 2026-12-12T21:24:24+01:00: Best Agents proof, staging + second-site recheck, production prep, cleanup (Jarvis work order 2–5)
**2) Rovo agent, real run.** Our dev site one-atlas-tryu has Rovo on. Development 6.2.0 has no graph read scopes. Demo dataset only, so no real names.
- "Ask the agent" sent the starter "Using dataset demo: where are we most fragile?".
- Rovo showed "Invoking tool: Find fragile spots". Answer: resilience **67/100**; top person Priya Raman, impact **18.9**, **14 stalled, 25 delayed**. Identical to the page.
- My follow-up: "Using dataset demo: simulate Team Platform being unavailable. How many items stall, and why does the first one stall?"
- Answer: **26 stalled, 27 delayed, 26 at risk, 12 orphaned pages, resilience 67 → 48**. It named PLAT-1 with the reason "Priya Raman was the only contributor … stalls on Day 0" and the chain `PLAT-1 ← [assignee] — Priya Raman`.
- The page's preset "Team Platform is unavailable" shows the same numbers: 26 / 27 / 26, 12 orphaned, 67 → 48, impact 29.8.
- **So the agent works without the dropped graph read scopes.**
- Not shown here: the agent on site data (it calls the same `loadGraph` as the page, which works on 6.2.0), and publish-findings on 6.x (last proven on development before 6.0, DEVLOG 2026-12-12 ~01:30: 25 published). Publish-findings is a write and needs a connector connection; it's re-checked on the final build (RELEASE part D).
- Evidence: `2026-12-12-rovo-6.2-find-fragile-spots-demo.png`, `…-simulate-team-platform-demo.png`, `…-why-first-item-stalls-demo.png`, `2026-12-12-page-6.2-team-platform-matches-agent.png`.
- **MCP on 6.2.0 too:** `simulate-outage_development {target: "Lumen", dataset: "demo", targetType: "vendor"}` returned "1 stalled, 10 delayed, 1 at risk … 3 orphaned pages, 9 weakened. Scenario impact 2.6/100. Resilience score 67 -> 64", the same as the page preset (impact 2.6).

**What we can honestly claim for Best Agents:** a Rovo agent with five actions (four read-only, one write that Rovo asks to confirm). Every answer carries the SYNTHETIC/HEURISTIC notice and reason chains. Its numbers are verified identical to the app's own engine on a Rovo-enabled site. The same actions work over MCP. On sites without Rovo the app works and the agent button hides itself (verified on the second site).

**3) Staging + install recheck** (main 79fc599):
```
$ forge deploy -e staging --non-interactive --approve MAJOR_VERSION_RULE
✔ Deployed
Deployed fault-line to the staging environment with 1 approval acknowledged.
ℹ The version of your app [3.0.0] that was just deployed to [staging] is eligible for the Runs on Atlassian program.
$ forge install --upgrade -e staging --site one-atlas-tryu.atlassian.net --product jira --non-interactive
Your app in the staging environment is now the latest in Jira on one-atlas-tryu.atlassian.net.
$ forge install -e staging --site dunhillgri22-1797086032867.atlassian.net --product jira --non-interactive
Your app will be installed with the following scopes: (the 12 scopes, as for development 6.0.0)
✔ Install in Jira complete!   (exit 0)
forge install list:
 development  one-atlas-tryu: Jira (required)          major 6  Up-to-date
 development  dunhillgri22-1797086032867: Jira         major 6  Up-to-date
 staging      one-atlas-tryu: Jira                     major 3  Up-to-date
 staging      dunhillgri22-1797086032867: Jira         major 3  Up-to-date
```
Same account, site admin only (not org admin). The staging page on the second site opened on the demo company after about 15–20 s on first open (cold start), with the same headline and numbers.

**4) Production prep:**
```
$ forge eligibility -e staging
ℹ The version of your app [3.0.0] that's deployed to [staging] is eligible for the Runs on Atlassian program.
$ forge eligibility -e development
ℹ The version of your app [6.2.0] that's deployed to [development] is eligible for the Runs on Atlassian program.
```
No-outbound-calls check on this build:
- (a) The manifest has no `external`/egress permissions.
- (b) Backend: no `fetch`, http(s) client or URL outside Atlassian product APIs.
- (c) UI bundle: three absolute URLs, all inside strings: iframe-resizer's upgrade notice, and two Atlassian docs links in @forge/bridge. Four `fetch` calls, all library code: Vite module preload (same-origin), the bridge's relative i18n file, and the bridge's object-store upload/download, which Fault Line doesn't use.
- (d) Live: page reload on the second site (development 6.2.0), demo company, a scenario, back to This site. All 17 captured requests went to Atlassian hosts: the site's own `/gateway/api/graphql` (the app's resolver calls), plus Jira's own analytics (`as.atlassian.com`, `xp.atlassian.com`, the latter blocked by the browser). The iframe's static files weren't captured by the tool; (c) covers them.

So the checks pass on this build. The claim is still held until they're repeated on the exact production build (Jarvis's rule). The production steps and what's needed from Joani are in PLAN "Production prep".

**5) Cleanup:**
- **Emails:** none in tracked text files (only the commit trailer's noreply address).
- **Real person's name:** Jarvis's real name appeared once in PLAN (masked now) and once in DEVLOG (the 19:48 roles entry). DEVLOG is append-only, so that line waits for Jarvis's decision. **The repo is PUBLIC.** The account handle and the second site's address (which contains an email's local part) appear in DEVLOG (9 + 17 times), PLAN and STATUS. The GitHub owner name shows the handle anyway.
- **Images:** I opened the 10 evidence images that could show site data: s2 rovo answer, s4 agent, probe panel, probe in frame, twg introspection, perf 322 nodes, scan progress, team-scenario-live, staging team preset, heal panel, old seed confirm. No real person's name in any. Two full-frame Jira shots show the avatar initials "JB". Some older ones show the old org names (Northwind, Halden): history only, not for the video. The site2 and polish images were cropped to demo names when taken.
- **README fixes:**
  - The stale sentence that the development build still had the spike web trigger is removed (it was removed in the judges' build).
  - The install line now says development **and staging** were tested as site admin.
  - The publish step says when it was last proven and that it's re-checked.
- **RELEASE fixes:** part A notes the passed checks and the dropped read scopes. Part C step 3 matches the real empty-state text. Part D adds re-verifying publish and MCP, and a usage check.
- **PLAN:** the old claim rule (team read) is marked superseded, the freeze line no longer waits on the scope decision, and eligibility is updated.

## 2026-12-12T21:27:43+01:00: one name masked in this log (Jarvis OK)
Jarvis approved masking his real name in the 19:48 entry ("The account's roles as the site shows them"). In that line I replaced the name with "(the second account; name masked 2026-12-12)". Nothing else was changed or removed. The repo is public, and git history still contains the earlier text.
Correction: my own cleanup entry (21:40, item 5) quoted the name while reporting it. I masked that quote the same way. Now no tracked file contains the name.

## 2026-12-12T21:47:05+01:00: production 2.0.0 from tag v1.0.0, publish recheck, second-site cleanup, judge-step pre-check (Jarvis go)
**Release build:** a fresh clone of origin/main at **dcfb99ebde6c775190911b60858b81d8cb36693f**, tagged **v1.0.0** and pushed. Deployed from that clone. Full output:
```
=== 2026-12-12T21:28:07+01:00 fresh clone of origin/main for the production build
commit dcfb99ebde6c775190911b60858b81d8cb36693f
node v24.22.3, forge 16.1.0
app npm ci exit 0
npm test exit 0
ℹ tests 65
ℹ pass 65
ℹ fail 0
static/app npm ci exit 0
build:ui exit 0
✓ built in 512ms
forge lint exit 0
No issues found.
=== scopes in this build's manifest
storage:app read:jira-work read:jira-user write:jira-work read:page:confluence read:space:confluence read:comment:confluence read:confluence-user write:page:confluence write:object:jira read:object:jira delete:object:jira 
count: 12
=== no-outbound check (this build)
manifest external/egress/remotes: 0
backend non-Forge network code: 0
backend imports from @forge: from '@forge/api' from '@forge/kvs' from '@forge/resolver' from '@forge/teamwork-graph' 
UI bundle absolute URLs:
      1 https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/
      1 https://go.atlassian.com/forge-tunneling-with-custom-ui
      1 https://iframe-resizer.com/upgrade
UI bundle fetch( count: 5
=== 2026-12-12T21:28:45+01:00 production deploy from the fresh clone (commit dcfb99e, tag v1.0.0)
$ forge deploy -e production --non-interactive
Deploying your app to the production environment.
Press Ctrl+C to cancel.
Running forge lint...
No issues found.
Deploying fault-line to production...
ℹ Packaging app files
ℹ Uploading app
ℹ Validating manifest
ℹ Deploying to environment
✔ Deployed
Deployed fault-line to the production environment.
To install on a site that you're an admin of, run forge install.
To install on any other site, generate an installation link in the developer console and share it with the site admin: https://developer.atlassian.com/console/myapps/4b1b98e7-d930-432a-a6c5-5b600b7ce319/manage/distribution
We've detected new scopes or egress URLs in your app.
Run forge install --upgrade and restart your tunnel to put them into effect.
ℹ The version of your app [2.0.0] that was just deployed to [production] is eligible for the Runs on Atlassian program.
To know more about Runs on Atlassian, go to https://go.atlassian.com/runs-on-atlassian.
exit 0
$ forge eligibility -e production
Checking eligibility...
✔ Checking eligibility...
ℹ The version of your app [2.0.0] that's deployed to [production] is eligible for the Runs on Atlassian program.
exit 0
$ forge variables list -e production
There are no variables in the production environment.
Use forge variables set to create a variable.
exit 0
$ forge deploy -e development --non-interactive   (same clone, for the publish recheck)
Deployed fault-line to the development environment.
ℹ The version of your app [6.3.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.
=== 2026-12-12T21:33:02+01:00 uninstall our dev + staging installs from the second site
$ forge uninstall 6c5c59ed-3f46-4050-98a3-9b86b093799d
Error: ’uninstall 6c5c59ed-3f46-4050-98a3-9b86b093799d’ is not a Forge command.
Run forge --help to see the full list of available commands.
exit 1
$ forge uninstall d8eb0eff-290f-470e-8a9f-e58c6b002b1f
Error: ’uninstall d8eb0eff-290f-470e-8a9f-e58c6b002b1f’ is not a Forge command.
Run forge --help to see the full list of available commands.
exit 1
│ 6b988dff-0885-4db1-94f5-7a5f55c8f35f │ development │ Site         │ one-atlas-tryu.atlassian.net: Jira (required)  │ 6       │ Up-to-date │
│ 6c5c59ed-3f46-4050-98a3-9b86b093799d │ development │ Site         │ dunhillgri22-1797086032867.atlassian.net: Jira │ 6       │ Up-to-date │
│ a1aa06ca-f979-4d79-976c-125a58ac4213 │ staging     │ Site         │ one-atlas-tryu.atlassian.net: Jira             │ 3       │ Up-to-date │
│ d8eb0eff-290f-470e-8a9f-e58c6b002b1f │ staging     │ Site         │ dunhillgri22-1797086032867.atlassian.net: Jira │ 3       │ Up-to-date │
=== 2026-12-12T21:33:24+01:00 uninstall our dev + staging installs from the second site
$ forge uninstall -i 6c5c59ed-3f46-4050-98a3-9b86b093799d --non-interactive
Uninstalling...
✔ Uninstalled
✔ Uninstalled from the development environment in Jira on dunhillgri22-1797086032867.atlassian.net.
exit 0
$ forge uninstall -i d8eb0eff-290f-470e-8a9f-e58c6b002b1f --non-interactive
Uninstalling...
✔ Uninstalled
✔ Uninstalled from the staging environment in Jira on dunhillgri22-1797086032867.atlassian.net.
exit 0
│ 6b988dff-0885-4db1-94f5-7a5f55c8f35f │ development │ Site         │ one-atlas-tryu.atlassian.net: Jira (required) │ 6       │ Up-to-date │
│ a1aa06ca-f979-4d79-976c-125a58ac4213 │ staging     │ Site         │ one-atlas-tryu.atlassian.net: Jira            │ 3       │ Up-to-date │
=== 2026-12-12T21:36:03+01:00 CLI pre-check: production 2.0.0 on the second site (not the link test)
$ forge install -e production --site dunhillgri22-1797086032867.atlassian.net --product jira --non-interactive
Your app will be installed into Jira. Once this is done, you can install your app into any other Atlassian apps.
Installing your app onto Jira on dunhillgri22-1797086032867.atlassian.net.
Press Ctrl+C to cancel.
Your app will be installed with the following scopes:
- storage:app
- read:jira-work
- read:jira-user
- write:jira-work
- read:page:confluence
- read:space:confluence
- read:comment:confluence
- write:page:confluence
- read:confluence-user
- write:object:jira
- read:object:jira
- delete:object:jira
Installing your app in Jira on to production...
✔ Install in Jira complete!
We detected your app requires scopes across multiple Atlassian apps.
Run forge install for each of the following:
 - forge install -p Confluence -s dunhillgri22-1797086032867.atlassian.net -e production
Your app in the production environment is now installed in Jira on dunhillgri22-1797086032867.atlassian.net. You can install the app into other Atlassian apps by running the forge install command again.
Check it out here: https://dunhillgri22-1797086032867.atlassian.net/jira/apps/4b1b98e7-d930-432a-a6c5-5b600b7ce319/b2292e6c-e138-4c39-bec3-c8a9259a5b5a
exit 0
│ 4ab8cde9-5864-48bc-9848-8dac44a7b9a0 │ production  │ Site         │ dunhillgri22-1797086032867.atlassian.net: Jira │ 2       │ Up-to-date │
=== 2026-12-12T21:45:25+01:00 uninstall the CLI production install (site clean for the link test)
$ forge uninstall -i 4ab8cde9-5864-48bc-9848-8dac44a7b9a0 --non-interactive
✔ Uninstalled
✔ Uninstalled from the production environment in Jira on dunhillgri22-1797086032867.atlassian.net.
exit 0
│ 6b988dff-0885-4db1-94f5-7a5f55c8f35f │ development │ Site         │ one-atlas-tryu.atlassian.net: Jira (required) │ 6       │ Up-to-date │
│ a1aa06ca-f979-4d79-976c-125a58ac4213 │ staging     │ Site         │ one-atlas-tryu.atlassian.net: Jira            │ 3       │ Up-to-date │
```
Reading the no-outbound check above:
- The five `fetch(` hits in the UI bundle are library code: Vite's same-origin module preload, two relative i18n file loads in @forge/bridge, and the bridge's object-store upload/download, which Fault Line doesn't use. (Earlier today I wrote "four"; the two i18n loads are separate calls.)
- The three URLs are strings: an iframe-resizer notice and two Atlassian docs links.
- The backend's only network paths are `@forge/api` (Jira/Confluence), `@forge/teamwork-graph` and `@forge/kvs`.
- **Result: eligible, and no outbound calls found in this build.** The "Runs on Atlassian" claim still waits for Jarvis's confirmation.
- Unexplained: production's first version shows major **2**. No earlier production deploy appears in DEVLOG, the CLI or the console's first page of history. It doesn't affect anything.

**Publish-findings recheck on the same commit** (development 6.3.0, deployed from the same clone; our dev site, which has the connector connection):
- Call: MCP `publish-findings_development {target: "Priya Raman", dataset: "site"}`.
- Result: "Published 25 finding(s) to the Teamwork Graph, each linked to its work item (HWDS-307 …) and readable only by people who can open every item it mentions." `published: 25, rejected: 0`.
- Priya Raman is a fictional person from our labelled HWDS demo data.

**Second-site cleanup (Jarvis step 3), with the app's own Remove demo data** (development install, before uninstalling):
- Before (REST read-back): KAN had 153 items, 150 of them labelled `fault-line-synthetic` (KAN-4 … KAN-153). KAN-1..3 are unlabelled. 0 labelled outside KAN.
- Remove demo data: the dialog said "Tarnwick Labs demo data is loaded in KAN · My Data Science Team (150 work items) … Deleted work items cannot be restored." Progress showed "Removed so far: 60", then "Demo data removed".
- After: KAN = KAN-1, KAN-2, KAN-3; 0 labelled on the site. **It deleted exactly the 150 labelled items.**
- Uninstalled development (6c5c59ed…) and staging (d8eb0eff…) from the site, both "✔ Uninstalled". (My first try used a positional id, which the CLI rejected; the flag is `-i`.)

**Install link: BLOCKED ON JOANI 7.** Distribution → Edit asks for the sharing mode, a customer support contact, optional privacy/terms URLs and a personal-data declaration. I cancelled without saving; details and my "Yes" recommendation are in PLAN and RELEASE B3.

**Meanwhile, CLI pre-check of the same production build on the second site** (site admin only; not the link test):
- `forge install -e production …` listed exactly the 12 scopes: "✔ Install in Jira complete!"
- RELEASE part C:
  - 2: the page loads, no environment badge.
  - 3: the "This site has not been scanned yet" box, no stale map.
  - 4: Priya preset 14/25/15, 18.9, 67→59; the scrubber; explain PLAT-1 "misses its due date 2026-12-23 (day 9)".
  - 5: picker at "Choose a project…", Continue does nothing until a project is chosen; the confirmation names "KAN · My Data Science Team", 150 items, 72 links. Used KAN (3 tasks), not a new empty project; I didn't create projects on that site.
  - 6: created KAN-154 … KAN-303 in about 2 min. Read-back: 150 labelled, 0 assigned, 0 outside KAN.
  - 7: scan "page links: 80 of 170".
  - 8: left mid-scan and came back: "Scanning (resumed; you started it at 12/12/2026, 9:41:33 PM) (access lists): 100 of 170"; finished. Resilience 59, Priya 24.5 (same as before the cleanup).
  - 9: Suggest handovers → "Create 6 handover task(s)?" (fictional names) → "Created 6 of 6" (KAN-304 …). About → Handover tasks… → "Deleted 6; kept 0 …; already gone 0; still to do 0".
  - 10: Remove demo data → "Demo data removed". Read-back: KAN = KAN-1..3, synthetic 0, healing 0.
  - 11: "core: available · rovo: not_enabled · teamworkGraphWrite: not_enabled · mcp: unknown".
  - 12: n/a (Rovo off on that site; the agent is proven on the dev site). 13 and 14 not run (MCP needs an admin toggle and OAuth consent; no non-admin user).
  - 15: `forge uninstall -i 4ab8cde9…` → "✔ Uninstalled from the production environment". Uninstalling from Jira's own Manage apps page wasn't tested.
- Two of my clicks missed the scan button on the first tries (no effect).
- Small findings, not fixed (freeze rules: wording only): the Remove-demo-data result shows no count and repeats the seed-time "Link direction checked …" line, and the top button says "Rescan" before the first scan.
- Evidence (fictional names only): `2026-12-12-site2-cleanup-demo-data-removed.png` and `2026-12-12-prod-*.png` (empty state, demo scenario + explain, seed confirm, seed progress, scan progress, scan resumed, heal confirm, about/capabilities). Full-page shots that show the site owner's real name on the This site map weren't saved.
- **Site state now:** no Fault Line install; KAN = KAN-1..3; clean for the link test.

**RELEASE fixes:** B3 now lists what the console asks. C6 and C10 state the real messages and the JQL check. C15 names the judge's uninstall path. A pre-check summary was added.

## 2026-12-12T23:58:28+01:00: PRIVACY.md for the Distribution form (Jarvis)
- Added `PRIVACY.md`. It covers what the scan reads (Jira fields from `FIELDS` in scanstep.js, plus Confluence pages, versions, footer comments and properties) and what is stored in Forge storage (the saved scan with account IDs and display names, job records with who started them, created-item records). It also covers what is written only after confirmation, that the app makes no outbound calls, and how to delete data (Remove demo data, Remove handover tasks, uninstall).
- Contact is GitHub issues. I didn't invent an email address.
- No code changes. It makes no "Runs on Atlassian" claim.

## 2026-12-13T00:09:32+01:00: production install-link test, second site, site admin only (Jarvis)
**The link isn't recorded here.** It was opened from Jarvis's chat message in the Chrome profile signed in as the second account (site admin, not org admin).

**Step 1, the install:**
- The install page heads with "fault-line", "For Jira, Confluence", the privacy-policy and support links, and "This app is currently installed on at least one site or workspace". Its byline shows the owner's real name, so that page isn't saved as evidence.
- **Get app** opens the dialog "Install 'fault-line' by Independent developer". The site list shows only sites the account administers: one-atlas-tryu and dunhillgri22-1797086032867.
- The dialog shows "This app will be installed on: Jira", then "Select any additional Atlassian apps that you would like to connect this app to: ☐ Confluence".
- **Jarvis's question:** the link carries `product=jira&product=confluence`, yet the Jira-only site was accepted. With Confluence unticked, Install was enabled. So I didn't try the `&product=jira`-only variant.
- After "Installing…" for about 40 s: "✓ Installation successful" and the toast "Success, this app was installed! fault-line app was installed on your site."
- `forge install list`: `cbf89006-3311-44f1-8749-756751f56f8a │ production │ Site │ dunhillgri22-1797086032867.atlassian.net: Jira │ 2 │ Up-to-date`.

**RELEASE part C:**
- 2: Jira sidebar → Apps → Your apps → Fault Line. It opens on the demo company with the SYNTHETIC banner, resilience 67 and the headline "Biggest single-person risk: losing Priya Raman stalls 14 items and delays 25; 15 miss their due date by 2027-02-08." **Finding:** at a window width of 1022 px the headline wraps and overlaps the legend's first line. Not fixed yet.
- 3: This site shows "This site has not been scanned yet" with **Scan this site** / **View the demo company**, and the notice "This site: no snapshot yet."
- 4: the Priya preset gives 14 stalled / 25 delayed / 15 miss a due date, impact 18.9, resilience 67 → 59.
- 5: Continue with no project chosen does nothing. With KAN picked: "Create demo data in KAN? Project: KAN · My Data Science Team. 150 new work items … 72 dependency links … No Confluence pages."
- 6: progress "Work items: 120 / 150 … Keep this page open", then "Demo data created. 150 work items in KAN. Scanning this site next, so the map shows them." (KAN-310 onward; KAN-304..309 were used by the earlier handover tasks).
- 7: "Scan and show this site" finished in under 20 s. Resilience 59, the Priya preset 25 / 2 / 24, impact 24.5, 59 → 54, the same as the pre-check.
- 8: not seen, because the scan finished before I could leave the page. It passed in the pre-check on the same build.
- 9: Suggest handovers → "Create 6 handover task(s)?" → "Created 6 of 6. KAN-312: created KAN-460 (linked) … KAN-320: created KAN-465 (linked)". About → Handover tasks… → "Deleted 6; kept 0 (label removed by someone, or not deletable); already gone 0; still to do 0."
- 10: "Demo data removed" (again no count, plus the leftover seed line "Link direction checked on KAN-310 -> KAN-311: reversed and fixed."). REST read-back: KAN = KAN-1, KAN-2, KAN-3; `labels=fault-line-synthetic` 0; `labels=fault-line-healing` 0.
- 11: "core: available · rovo: not_enabled · teamworkGraphWrite: not_enabled · mcp: unknown".
- 12–14: not run (Rovo off on this site; MCP needs an admin toggle and consent; no non-admin user).
- 15: not done. The production install stays on the second site for Jarvis to look at; the site has no demo data.

**PRIVACY.md fix:** the install page says the vendor uses app logs, and PRIVACY.md didn't mention logs. I added an "App logs" section. The backend logs one size/count line per saved scan, plus an error message when an agent action fails (`actions.js`). `engine/cli.js` is the local command-line tool and doesn't run in Forge.

**RELEASE fixes:**
- C1 now describes the real dialog: the site list, Confluence as an optional checkbox, the success messages, and permissions shown as plain-language groups rather than scope names.
- C2 names the sidebar path.
- B's "still to confirm" line is now marked confirmed, and the run is summarized under part C.

**Evidence** (fictional names only), `docs/evidence/2026-12-13-link-*`: the install dialog, the Jira-only site chosen, installation successful, opens on the demo company, empty state, demo Priya scenario, seed confirm KAN, seed progress, handovers created. Screens showing the site owner's real name on the This site map, or the owner's name on the install page, weren't saved.

## 2026-12-13T00:27:05+01:00: production 2.1.0 (UI fixes), checks on that build, install-link retest (Jarvis)
**Changes** (branch `fix/polish-wording`, merged into main):
- **Headline/legend:** both now sit in one `#maptop` column in normal flow, so a headline that wraps pushes the legend down. Seen on development 6.4.0 at a 1022 px window width: two-line headline, legend below it, no overlap (`docs/evidence/2026-12-13-headline-wrap-1022px-fixed.png`, demo company).
- **Remove demo data result:** removal now clears the seed-time notes and counts what it deletes (`removedItems`, `removedPages`). The dialog says "Deleted N demo work item(s) from KEY", plus pages moved to trash if there were any. The removal test now also checks the count (29) and that "Link direction checked" isn't repeated. **Not seen live:** it would mean seeding and removing 150 items again.
- **Scan / Rescan:** the button reads "Scan" until a snapshot exists, then "Rescan". The "scan stopped" message names whichever label is showing. Seen live on 2.1.0: the empty site shows **Scan** (`2026-12-13-2.1.0-empty-state-scan-label.jpg`).
- Tests: 65/65 (same count; the removal test was extended). Development 6.4.0 lint: "No issues found."

**Production build:** main `36324bc2450233afb5583262f1650b5382cc06cd`, tag **v1.0.1**. Output:
```
=== 2026-12-13T00:21:44+01:00 fresh clone of origin at tag v1.0.1
warning: refs/tags/v1.0.1 266ed5a74bccd788fd684743017cedbabcda4f24 is not a commit!
Note: switching to '36324bc2450233afb5583262f1650b5382cc06cd'.

You are in 'detached HEAD' state. You can look around, make experimental
changes and commit them, and you can discard any commits you make in this
state without impacting any branches by switching back to a branch.

If you want to create a new branch to retain commits you create, you may
do so (now or later) by using -c with the switch command. Example:

  git switch -c <new-branch-name>

Or undo this operation with:

  git switch -

Turn off this advice by setting config variable advice.detachedHead to false

HEAD 36324bc2450233afb5583262f1650b5382cc06cd
npm ci ok
ℹ tests 65
ℹ pass 65
ℹ fail 0
✓ built in 1.25s
$ forge lint

--- scopes in manifest
- storage:app - read:jira-work - read:jira-user - write:jira-work - read:page:confluence - read:space:confluence - read:comment:confluence - read:confluence-user - write:page:confluence - write:object:jira - read:object:jira - delete:object:jira 
--- no-outbound check
external/egress/remotes in manifest: 0
backend network code other than @forge/*: 0
backend imports: from '@forge/api' from '@forge/kvs' from '@forge/resolver' from '@forge/teamwork-graph' 
UI bundle fetch( calls: 5
UI bundle absolute URLs: https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/ https://go.atlassian.com/forge-tunneling-with-custom-ui https://iframe-resizer.com/upgrade 
$ forge deploy -e production --non-interactive
ℹ Deploying to environment
✔ Deployed
Deployed fault-line to the production environment.
ℹ The version of your app [2.1.0] that was just deployed to [production] is eligible for the Runs on Atlassian program.
To know more about Runs on Atlassian, go to https://go.atlassian.com/runs-on-atlassian.
$ forge eligibility -e production
✔ Checking eligibility...
ℹ The version of your app [2.1.0] that's deployed to [production] is eligible for the Runs on Atlassian program.
$ forge install list
│ cbf89006-3311-44f1-8749-756751f56f8a │ production  │ Site         │ dunhillgri22-1797086032867.atlassian.net: Jira │ 2       │ Up-to-date │
$ forge lint (rerun in the same clone; the first capture cut the result line)
The linter checks the app code for known errors. Warnings are issues you should fix, but they won't stop the app code from building.
Press Ctrl+C to cancel.
No issues found.
exit 0
=== 2026-12-13T00:23:22+01:00 uninstall before the link retest
✔ Uninstalled
✔ Uninstalled from the production environment in Jira on dunhillgri22-1797086032867.atlassian.net.
production installs left: 0
=== 2026-12-13T00:25:54+01:00 after the link install (retest)
│ a91a5af7-5da6-4f12-ad28-bfc6fcb9ede2 │ production  │ Site         │ dunhillgri22-1797086032867.atlassian.net: Jira │ 2       │ Up-to-date │
```
Notes:
- The first lint capture lost its result line, so I reran it in the same clone: "No issues found.", exit 0.
- The clone's "refs/tags/v1.0.1 … is not a commit!" warning is git noting an annotated tag. HEAD is the tagged commit.
- **2.1.0 is a minor version.** The scopes are the same 12. No-outbound result is the same as 2.0.0: 0 external/egress entries, 0 non-Forge network code in the backend, the same 5 library `fetch(` calls and 3 string URLs in the bundle. Still no "Runs on Atlassian" claim until Jarvis confirms.
- Production auto-upgraded the existing install (`cbf89006…`, "Up-to-date").

**Install-link retest on 2.1.0:** uninstalled `cbf89006…` ("✔ Uninstalled"), then opened the same link as the second account (site admin only) → Get app → dunhillgri22 → Confluence unticked → Install → "Installation successful" after about 40 s. New install `a91a5af7-5da6-4f12-ad28-bfc6fcb9ede2`, production, Jira. It opens on the demo company with the fixed layout. This site shows the empty state with **Scan**.

**README:** with Jarvis's OK, the judge section now holds the install link and no longer says DRAFT. Steps 1–2 now match the tested dialog and sidebar path. The link isn't recorded in DEVLOG.

## 2026-12-13T02:14:39+01:00: keyboard access fix (Jarvis work order 2026-12-13, item 2)
**Found in the design audit:** the people and work-item rows in the side panel were `<li>` elements with only a click handler. Tab never reached them, so the person selector couldn't be used from the keyboard.
**Fix (branch fix/a11y-keyboard):** `tabindex="0" role="button"` on the rows, Enter/Space through `app/static/app/src/a11y.js`, and a visible `:focus-visible` ring on rows and controls. New test `app/src/test/a11y.test.js` (4 tests).
```
cd app && npm test
ℹ tests 69
ℹ pass 69
ℹ fail 0
npm run build:ui   -> build/assets/index-DUJ7spQm.js 140.47 kB │ gzip: 47.07 kB, ✓ built in 527ms
forge lint         -> No issues found.
forge deploy -e development -> [6.5.0] … eligible for the Runs on Atlassian program.
```
**Live (development 6.5.0, our dev site, demo company):** I clicked plain text in the side panel and pressed Tab 4 times (past the 3 presets). Focus landed on "Priya Raman" with a blue ring, and Enter opened her scenario (14 stalled / 25 delayed / 15 miss a due date, 67 → 59), the same as clicking. Evidence: `docs/evidence/2026-12-13-keyboard-focus-person-row-6.5.0.png` (cropped below the Jira bar).
**Not fixed:** the canvas map stays mouse-only (pan, hover). Everything on it can also be reached through the side-panel lists. Production 2.1.0 doesn't include this fix.

## 2026-12-13T02:14:39+01:00: docs/FACTS.md (Jarvis work order 2026-12-13, items 1 and 2)
- New `docs/FACTS.md`: one page of checked facts for the Devpost text, each with its evidence path. Usage after Dec 12 is marked UNVERIFIED.
- Design and accessibility audit results are in FACTS.md:
  - design tokens: partly true;
  - light/dark mode: **false**, the app is dark only;
  - keyboard use: partly true, one bug fixed (entry above);
  - contrast: true for text, lowest ratio computed 5.04:1;
  - reduced motion: true in code, not verified live.
- RELEASE C10: removed the stale line "The dialog gives no count". From 2.1.0 it says "Deleted N demo work item(s) from <KEY>"; that is unit-tested, not yet seen live.

## 2026-12-13T02:25:48+01:00: production agent recheck (Jarvis work order 2026-12-13, item 3)
**What was installed:** `forge install list` showed production only on the second site (a91a5af7). Development 6.5.0 and staging 3.0.0 were on our dev site one-atlas-tryu. So I installed production there, Jira only:
```
=== 2026-12-13T02:14:57+01:00 forge install -e production --site one-atlas-tryu.atlassian.net --product jira --non-interactive
Your app will be installed with the following scopes:
- read:confluence-user - write:object:jira - read:object:jira - delete:object:jira - storage:app - read:jira-work
- read:jira-user - write:jira-work - read:page:confluence - read:space:confluence - read:comment:confluence - write:page:confluence
Installing your app in Jira on to production...
✔ Install in Jira complete!
exit 0
```
(12 scopes, the same list. Forge also suggested a Confluence install, which I didn't do.)

**Five actions from Rovo chat** ("Ask the agent" on the production page, demo dataset, so fictional names only):

| Action | Agent answer | Production page |
|---|---|---|
| find-fragile-spots ("where are we most fragile?") | 67/100; Priya Raman 18.9: 14 stalled, 25 delayed, 15 at risk, 6 orphaned | Overview 67; Priya preset 18.9, tiles 14 / 25 / 15, 6 orphaned, 67 → 59 ✔ |
| simulate-outage (Team Platform) | 26 stalled, 27 delayed, 26 at risk, 12 orphaned, 67 → 48; names the 6 team members | Team Platform preset: 26 / 27 / 26, 12 orphaned, 29.8, 67 → 48 ✔ |
| explain-impact (PAY-11, Priya Raman) | stalled from day 0, misses due 2026-12-24, criticality 7 | Same as the 6.2/MCP output in DEVLOG (day 10, criticality 7) ✔ |
| who-can-cover (PLAT-1) | only contributor Priya Raman; nobody nearby | Matches the MCP output ✔ |
| publish-findings (demo) | Rovo showed "Please review", then "Confirm selected". After I confirmed, the agent said it can't publish for demo data (the designed refusal), so nothing was written | n/a |

- **Agent wording slip:** for PAY-11 it wrote "a 10-day slip". The action said "(day 10)", meaning the date falls on day 10. That's the model's paraphrase, not our number.
- **Which agent answered:** the site has three "Fault Line" agents (development, staging, production), and the chat header doesn't show the environment. The developer console's Invocation metrics (Production, site one-atlas-tryu, last hour, grouped by module key) list explain-impact, find-fragile-spots, publish-findings, simulate-outage, who-can-cover and fault-line-page, with 55 invocations and 0 errors. So the production agent answered. Per-module counts can't be read from the chart.
- "View agent profile" opened an id.atlassian.com sign-in tab. I closed it without signing in.
- Evidence (cropped below the Jira bar): `docs/evidence/2026-12-13-prod-2.1.0-rovo-{find-fragile-spots,simulate-team-platform,explain-pay-11,who-can-cover-plat-1,publish-findings-confirm,publish-findings-demo-refused}-demo.png`, `2026-12-13-prod-2.1.0-invocations-by-module-dev-site.png`.
- **Not tested on production:** publish-findings writing for real (the production connector isn't connected anywhere), the agent on site data, and MCP.

**Usage, console, Dec 1–13** ("may be up to 1 hour delayed"): KVS reads 0.0619 GB of 0.1, writes 0.0188 GB, functions 671.6925 GB-s, charges $0, forecast $0. That's +0.0025 GB of reads since the Dec 12 reading.

## 2026-12-13T02:25:48+01:00: video stills (Jarvis work order 2026-12-13, item 4)
- 10 stills in `docs/evidence/video/` from production 2.1.0 on our dev site, demo company except 01 and 02. All are cropped below the Jira bar, so no address bar, site name, email or avatar. The list and the scenes I didn't capture are in `docs/evidence/video/README.md`.
- For the "scan in progress" still I ran one real production scan of our dev site: "page links 320 of 1000 · 1000 work items so far". It finished in about 2 minutes. Light enough: one scan.
- **Bug found (not fixed):** when a scan finishes, `main.js` (line 499) calls `load('site')` even when the user has switched to the demo company meanwhile. The page jumps to "This site" and shows real names. I didn't save that screen. Candidate fix: only reload "This site" if it's the open dataset. It's in PLAN for Jarvis, because it changes production behaviour.
- **Not captured:** handover tasks created in Jira (demo can't create them, and the dev site has real work). The existing labelled run `2026-12-13-link-9-handovers-created.png` covers it.

## 2026-12-13T02:52:00+01:00: Jarvis order "answers and next order" (items 1–5)
**1) Scan-end fix + keyboard fix → production 2.2.0**
- Branch `fix/scan-end-and-wording`, merged into main as `51f7bf7`, tag **`v1.0.2`** = `51f7bf7b8cbdea02268c3c87be57c3a126966bc8`, pushed.
- Fix: `afterScanView(dataset)` in `scanprogress.js`. A finished scan reloads "This site" only when "This site" is open. On the demo company the notice keeps **SYNTHETIC** and adds "This site, in the background: …", and at the end "This site: scan finished. Press "This site" to see it." Tests: `src/test/scanend.test.js` (3).
- Seen live on development 6.6.0 (our dev site): Rescan, switch to the demo company during the scan. Notice read "This site, in the background: Scanning (page links): 0 of 1000…", later "access lists 750 of 1000"; at the end the page stayed on the demo company. Evidence: `2026-12-13-6.6.0-scan-progress-on-demo-keeps-synthetic.png`, `2026-12-13-6.6.0-scan-finished-stays-on-demo.png`.
- Fresh clone of `v1.0.2` (02:37): `npm ci` exit 0; `npm test`: `ℹ tests 75 ℹ pass 75 ℹ fail 0`; `build:ui` ok (`index-D0-KpYXl.js 140.81 kB`); manifest scopes: exactly the 12; external fetch/egress/remotes entries: 0; backend imports `@forge/api, @forge/kvs, @forge/resolver, @forge/teamwork-graph, node:zlib` only, no network code outside `@forge/api`; UI bundle: 5 `fetch(` call sites, all in library code (URLs in the bundle: Atlassian Rovo docs, go.atlassian.com forge tunneling, iframe-resizer.com upgrade notice).
- `forge lint`: the first clone's lint line was cut off by my `tail` again; a second clone without `build:ui` gave the expected "missing resource 'static/app/build'"; a third clone of `v1.0.2` with `build:ui` first: **"No issues found."**, exit 0 (02:39).
- `forge deploy -e production`: "[2.2.0] … eligible for the Runs on Atlassian program". `forge eligibility -e production`: 2.2.0 eligible. Minor version, same 12 scopes. **No Runs on Atlassian claim until Jarvis confirms.**
- Install-link retest on the Jira-only site (dunhillgri22), the second account as site admin only: `forge uninstall -i a91a5af7…` 02:39:24 "✔ Uninstalled"; then the link → Get app → dunhillgri22 → Confluence left unticked → Install → **"Installation successful"**. `forge install list` 02:52: `02b7c2c8-a973-46bf-ac67-a75b2edf253b production … dunhillgri22…: Jira 2 Up-to-date`. The page opens on the demo company. Evidence: `2026-12-13-link-retest-2.2.0-installation-successful.png` (dialog only).
**3) Due-date wording**
- `engine/duewording.js` `dueRiskText`: "misses its due date of <date> (due N days after the absence starts; it finishes about N days late | it is stalled, so it does not finish by then without a backup)". Used by explain-impact and simulate-outage item lines. Agent prompt rule added: never turn days-until-due into a length of slip. Tests: `engine/test/duewording.test.js` (3, incl. demo PAY-11 / Priya Raman).
- The 90-day "horizon" in Jarvis's example doesn't exist: the engine's day count starts when the absence starts, and `horizonDays: 30` is only used for the impact score. So the wording names the absence start, not a horizon.
- Live on **production 2.2.0**, our dev site, Rovo chat, demo dataset, question "explain step by step why PAY-11 is affected if Priya Raman becomes unavailable, including its due date". Answer: "Status: STALLED from day 0. Due Date: It misses its due date of 2026-12-24 (which is 10 days after the absence starts). Because the item is stalled, it cannot finish by this date without a backup." No "slip". Chain PAY-11 ← PAY-10 ← PLAT-3 ← PLAT-2 ← Priya Raman. Evidence: `2026-12-13-prod-2.2.0-rovo-explain-pay-11-due-wording-demo.png`.
**2) Healing:** closed in PLAN as "decided: not doing" (Jarvis 2026-12-13).
**4) Handover-tasks scene**
- First try, second site (Jira-only, not real work), production 2.2.0: Demo data… → KAN → confirmation (150 items, 72 links, labelled, nobody assigned) → Create. Result: "Stopped — Jira did not create the issues (403): {"code":403,"message":"Tenant is restricted: migration"}". Read-back: 30 labelled items had been created (KAN-466 … KAN-495), 0 outside KAN, KAN-1..3 untouched. Evidence: `2026-12-13-2.2.0-site2-seed-403-tenant-restricted-migration.png`. I don't know why the site is restricted for migration; the site shows a "Standard trial" banner.
- Cleanup with the app's Remove demo data: "Deleted 30 demo work item(s) from KAN." plus "KAN-480 was not deleted (403)." Read-back: 0 labelled items, KAN = KAN-1..3, `GET /issue/KAN-480` → 404. So KAN-480 *was* deleted on a later retry and the warning was stale. Evidence: `2026-12-13-2.2.0-site2-remove-demo-data-count-and-stale-warning.png`.
- **Bug fixed on main (not in production 2.2.0):** a refused delete is now retried up to 3 steps without a warning; only a lasting refusal is reported, once, and the removal still finishes (before, a permanent 403 would have retried forever). Test: `demoseed.test.js` "removal retries a refused delete…". `npm test`: `ℹ tests 76 ℹ pass 76 ℹ fail 0`.
- Stills taken instead on our dev site's labelled demo project HWDS (our project, synthetic items, fictional people), production 2.2.0, "This site" mode: Priya Raman scenario → Suggest handovers → Create 6 handover task(s) → "Created 6 of 6." HWDS-457 … HWDS-462. REST read-back: all 6 in HWDS, assignee null, labels `fault-line-healing` + `fault-line-synthetic`, each linked to its source item (HWDS-309/316/311/318/314/317). Then About → Handover tasks… → Remove: "Deleted 6; kept 0 …; already gone 0; still to do 0." Read-back: `labels = fault-line-healing` → 0 issues.
- The stills are cropped to the dialog only, because the map behind it shows real account names in "This site" mode: `video/11-handover-tasks-confirm.png`, `video/12-handover-tasks-created.png`, `video/13-handover-tasks-removed.png`. The Jira issue view of a task couldn't be captured: Jira opened a "What kind of work do you do?" onboarding survey for the account, and I didn't answer it.
**5) Teamwork Graph connector for production: BLOCKED, nothing connected**
- admin.atlassian.com → org one-atlas-tryu → Connectors lists only "Fault Line [development]". Adding the production one is Add connector → Fault Line (production) → Connect, and Connect accepts the connector data terms shown on that screen (DEVLOG 2026-12-11). That is consent, so I stopped. publish-findings on production stays UNVERIFIED.

## 2026-12-13T03:35:00+01:00: Jarvis combined order: A (Teamwork Graph on production) and B (Briefing on feat/briefing)
**A) publish-findings on production 2.2.0, real site data: WORKS**
- Before: admin.atlassian.com → one-atlas-tryu → Connectors: "Fault Line by Independent developer: 0 objects, Enabled" (production, connected by Joani); "Fault Line [development]: 27 objects". The production page's About panel said `teamworkGraphWrite: available` (it said not_enabled before the connector existed).
- Our dev site, production page, Ask the agent, Rovo chat: "Using dataset site (this site's real scan, not the demo company): publish the findings to the Teamwork Graph." Rovo showed "Please review: Publish findings, Dataset: site, Person, team or vendor: <the site's top-ranked person, a real account>" → Confirm selected.
- Agent answer (paraphrased by Rovo): "I have published 25 findings related to <that person>'s absence to the Teamwork Graph", linked to work items in SALES, MC, MPLAT and CX projects, "readable only by people who have permission to open every item mentioned". The agent did not quote a rejected count.
- Developer console → Invocation metrics, environment **Production**, last 1 hour, grouped by module key: `publish-findings` and `fault-line-connector` appear, invocation errors 0. Evidence: `2026-12-13-prod-2.2.0-publish-findings-invocations-by-module.png`.
- Connectors list right after: still "0 objects". About 25 minutes later (03:30): **"Fault Line by Independent developer: 25 objects"**, development still 27. Evidence: `2026-12-13-prod-2.2.0-connector-25-objects.png` (cropped without the "Added by" column).
- No scope change. Screenshots show no real names.

**B) Briefing, branch `feat/briefing` (not merged, not in production)**
- `engine/briefing.js`: story sentence, "Who your team can least afford to lose" rows (top 5 people + worst team or vendor), why line, plain labels. Two new fields in the engine summary: `firstMissedDue` (earliest missed due date) and `noOtherContributor` (stalled or delayed work items whose every contributor is among the people who are out). The page and the agent's find-fragile-spots use the same module.
- Tests: `engine/test/briefing.test.js` (6: story numbers recomputed independently from the affected rows and contributors; each row equals its own scenario; worst group really is the worst; clauses with 0 left out; why line; demo names only), `src/test/briefingagent.test.js` (agent text has the story word for word and the same rows and numbers), plus a test that "Scan and show this site" switches to This site. Changed: `seedplan.test.js` round trip now expects `firstMissedDue` to move by the date shift (2026-12-21 + 37 days = 2027-01-27) instead of comparing the whole summary.
- Storage reads, harness `KVS_READS_REPORT=1 node --test … kvsreads.test.js`: main `95cd77c` scan 94,396 B, cold page load 70,246 B, warm 192 B; branch: scan 94,396 B, cold 70,245 B, warm 191 B. No new reads (1-byte difference: probably a timestamp's length in the stored snapshot).
- Regression found and fixed on the branch: since 2.2.0 the "Scan and show this site" button after demo data scanned but stayed on the demo company (the scan-end fix). It now switches to This site after the scan, unless This site is already open (no second load). **Production 2.2.0 and main still have this regression.**
- Design changes after the first look (6.8.0 → 6.10.0): the rows were still flex (`.list li` won over `.brank li`), so the bars didn't show; fixed with a grid. The bars followed "work items affected" while the order follows impact, so Aisha Bello (4 items) sat above Sven Aalto (13) with a shorter bar; the bar now follows impact (the ranking) and the count stays as text. Team label "Team Platform (whole team)".
- Fresh clone of `feat/briefing` at `b484cc5` (03:23): `npm ci` exit 0, UI `npm ci` exit 0, `ℹ tests 84 ℹ pass 84 ℹ fail 0`, build exit 0 (`index-Xja48SR7.js 144.94 kB`), `forge lint` exit 0 "No issues found.", 12 scope lines, no external/egress/remotes. (My first two clone runs missed the UI `npm ci`: "vite: not found", then lint "missing resource 'static/app/build'".) Development is on **6.11.0** (= `b484cc5`).
- Screenshots. The browser window wouldn't resize (`innerWidth` stayed 1536), so the 1000 and 1400 px shots use CSS zoom on the Jira page. That also shrinks the height: about 442 px tall at 1000 wide and 619 at 1400, much shorter than a real screen. Two real-width shots without zoom: the second site with Jira's sidebar (app ≈1200 px) and our dev site with the Rovo panel open (app ≈1080 px, full height).
  - Before (production 2.2.0, demo): `2026-12-13-briefing-before-2.2.0-1000px-demo.png`, `…-1400px-demo.png`.
  - After (development, demo): `2026-12-13-briefing-after-6.10.0-1000px-demo.png`, `…-1400px-demo.png`, `2026-12-13-briefing-after-6.11.0-1536px-demo.png`.
  - Keyboard: Tab reaches the first row with a visible ring; Tab, Enter on Aisha Bello runs her scenario (1 stalled, 3 delayed, matching her row): `…-keyboard-focus-row.png`, `…-enter-runs-scenario.png`.
  - Scanned site: development installed on the second site (site admin only, install `b434e759…`), demo data into KAN: 150 created, **no 403 this time**; scan; This site: "If Priya Raman is out, 25 work items stall, 2 are delayed, and 24 miss their due date, the first on 2026-12-20. 12 of those have no one else who has worked on them." Resilience 59. The second row there is the site owner's real account, so the evidence is cropped to the story and the first row: `2026-12-13-briefing-6.10.0-site2-this-site-story-fictional-only.png`.
  - Agent: development 6.11.0, Rovo chat from the dev page, demo: the answer starts with the same sentence as the page, and all 6 rows have the same numbers: `2026-12-13-briefing-6.11.0-agent-story-matches-page-1080px.png`, `…-agent-rows-match-page.png`. Small difference: the agent writes "team Platform" (lowercase), the page "Team Platform (whole team)".
- Cleanup on the second site: Remove demo data → "Deleted 150 demo work item(s) from KAN." (no stale warning: the 6.7.0 retry fix, seen live). Read-back: 0 labelled items, KAN = KAN-1..3. `forge uninstall -i b434e759…` → "✔ Uninstalled from the development environment". The production install `02b7c2c8…` stays.
- At 1000 px the Briefing takes most of the height and the map shows only a strip under it (in the 442 px-tall zoom view; in the 1080 px Rovo-panel view the map is about a third of the height). In a scenario the Briefing hides and the map gets the full height.

## 2026-12-13T03:50:00+01:00: Jarvis Briefing review (items 1–6), branch `feat/briefing` only
Commits on `feat/briefing`: `888b515` (review fixes), `7de00f6` (long team names wrap). Not merged, not in production. Development: 6.12.0 (= `888b515`, screenshots), then **6.13.0** (= `7de00f6`, deployed from the fresh clone).
1. **Compact, map keeps half.** The Briefing is capped at 50% of the stage height (`#briefing { max-height: 50% }`; the map area is `flex: 1`). The why paragraph is one line ("Fault Line finds these dependencies from who actually works on what in Jira and Confluence, not from an org chart.") plus a "?" button. The detail ("It reads assignees, reporters and commenters on work items, authors and editors of pages, and the links between them.") is in its `title` and `aria-label`. The "BRIEFING" heading is gone, rows are tighter, and Resilience shows in the side panel only.
   Real widths, no zoom (the window still won't resize: `innerWidth` stays 1536; the height is now 735), demo company on our dev site:
   - no sidebar, app 1536 px: story, why, all 6 rows; map about 60% of the stage: `2026-12-13-briefing-v2-6.12.0-demo-1536px-no-sidebar.png`
   - Jira sidebar open, app 1216 px: same, all 6 rows, map about 55%: `…-demo-1216px-jira-sidebar.png`
   - Rovo panel open, app 1097 px: same: `…-demo-1097px-rovo-panel.png`
   - sidebar + Rovo, app 777 px (narrow): story, why and 5 rows (row 6 scrolls inside the Briefing); map about half. The legend wraps to two lines and touches the top labels on the map: `…-demo-777px-sidebar-and-rovo.png`
2. **Order and numbers agree.** People, and teams and vendors, are ranked by work items affected (stalled + delayed), then by weighted impact, then by id. The bar is the work items affected, scaled to the largest row. The story's person is row 1 (test). Demo order now: Priya Raman 39, Sven Aalto 13, Chloe Martin 11, Owen Clarke 6, Amara Diallo 6 (tie: Owen's impact 0.9 > Amara's 0.3), Team Platform (whole team) 53. Before (by impact): Priya, Aisha Bello (4), Sven, Victor Lane (3), Owen. The two orders differ (written in PLAN), and a test pins that difference so it can't change silently. The "Try a scenario" pills use the same order.
3. **Story clause** is now "12 of those have only ever been touched by Priya Raman." It uses the same field (`noOtherContributor`: stalled or delayed items whose every contributor, meaning assignee, reporter or commenter, is among the people who are out). For a team: "…by people in team X" (test).
4. **One list.** The side panel's "Hidden single points of failure" list and its note are removed; the Briefing's ranked list is the only one (test).
5. **Agent label.** Rows carry `displayLabel` from `engine/briefing.js`, so the page and the agent both say "Team Platform (whole team)" (test in `briefingagent.test.js`). Live on development 6.12.0 (Rovo chat, demo): the answer opens with the page's story word for word, says "(Ranked by work items affected)", and lists the 6 rows with the same numbers, including "6. Team Platform (whole team): stalls 26, delays 27; only people on 12 pages (53 work items affected; impact 29.8/100)." Evidence: `…-agent-story-matches-page.png`, `…-agent-rows-team-platform-whole-team.png`.
6. **Re-run.**
   - Storage-read harness on the branch: scan 94,396 B, page load bootstrap 1,216 B, graph 70,246 B in 3 gets, warm 192 B. The same as main `95cd77c`, so no new reads.
   - Fresh clone of `7de00f6` (03:40): `npm ci` exit 0, UI `npm ci` exit 0, `ℹ tests 87 ℹ pass 87 ℹ fail 0`, build exit 0, `forge lint` exit 0 "No issues found.", 12 scope lines, no external/egress/remotes. Deployed from the clone: "[6.13.0] … is eligible for the Runs on Atlassian program."
   - **This site** on the second site: development installed (03:34, install `60d6aaa5…`), demo data into KAN: 150 created, no 403. "Scan and show this site" scanned **and switched to This site by itself** (the branch fix, seen live). Story: "If Priya Raman is out, 25 work items stall, 2 are delayed, and 24 miss their due date, the first on 2026-12-20. 12 of those have only ever been touched by Priya Raman." Resilience 59.
   - Row 2 there is the site owner's real account, so it is blacked out ("[real account]") in the row and on the map: `…-site2-this-site-1216px-redacted.png`, `…-site2-this-site-1536px-redacted.png`.
   - The team row "Team Platform (synthetic) (whole team)" was cut off ("Team Platform (synthetic) (…"). Fixed in 6.13.0 (names wrap); **that fix is not seen live**.
   - Cleanup: Remove demo data said "Deleted 150 demo work item(s) from KAN."; read-back found 0 labelled items and KAN = KAN-1..3. `forge uninstall -i 60d6aaa5…` → "✔ Uninstalled from the development environment". The production install on that site stays.
- Not checked: the "?" detail appears as a native browser tooltip (`title`), which screenshots don't capture. Keyboard users get it from the `aria-label`, not from a visible popup.

## 2026-12-13T04:15:00+01:00: production 2.3.0 (Jarvis: review approved, ship the Briefing)
**Before the release (on `feat/briefing`):**
- Agent rows lost "impact X/100" (`… (39 work items affected).`). The find-fragile-spots description in the manifest now says "ranked by work items affected" (text only, no scope change). simulate-outage keeps its labelled "Scenario impact X/100". Test: no ranked row contains "impact" (`briefingagent.test.js`).
- "?" detail is now a popover: a box under the why line (inside the Briefing, so it can't be clipped), `aria-controls`/`aria-expanded`, no `title`. It opens on click and on keyboard focus, and closes on Escape and when focus leaves. Logic: `popoverNext` in `static/app/src/a11y.js`, tested.
  - **Bug found live on development 6.14.0:** a mouse click didn't open it. Focus opened it, then my "just focused" flag was cleared by `setTimeout(0)` before the click arrived (a real click comes well after the focus), so the click closed it again. Fixed: a focus that follows `pointerdown` doesn't open it, and the click toggles it. A test covers that sequence.
  - Seen live on development 6.15.0: click opens, Escape closes, Shift+Tab then Tab opens it from the keyboard. Still: `video/14-briefing-why-popover.png`.
- Fresh clone of `feat/briefing` `9d605aa` (03:56): npm ci 0, UI npm ci 0, `ℹ tests 88 ℹ pass 88 ℹ fail 0`, build 0, lint exit 0, "No issues found."

**Release:** merged into main `3e39492` (with the delete-retry fix already on main), tag `v1.1.0`. Fresh clone of the tag (log `/home/hp/fl-prod-230.log`):
```
HEAD 3e39492cabadfbb10b0d19ddc33d364130fba992
npm ci exit 0
ℹ tests 88
ℹ pass 88
ℹ fail 0
build/assets/index-BKx1SMB4.js   145.03 kB │ gzip: 48.72 kB
✓ built in 739ms
$ forge lint
exit 0
No issues found.
--- scopes in manifest
- storage:app - read:jira-work - read:jira-user - write:jira-work - read:page:confluence - read:space:confluence - read:comment:confluence - read:confluence-user - write:page:confluence - write:object:jira - read:object:jira - delete:object:jira
--- no-outbound check
external/egress/remotes in manifest: 0
backend network code other than @forge/*: 0
backend imports: from '@forge/api' from '@forge/kvs' from '@forge/resolver' from '@forge/teamwork-graph'
UI bundle fetch( calls: 5
UI bundle absolute URLs: https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/ https://go.atlassian.com/forge-tunneling-with-custom-ui https://iframe-resizer.com/upgrade
$ forge deploy -e production --non-interactive
✔ Deployed
ℹ The version of your app [2.3.0] that was just deployed to [production] is eligible for the Runs on Atlassian program.
$ forge eligibility -e production
ℹ The version of your app [2.3.0] that's deployed to [production] is eligible for the Runs on Atlassian program.
```
Same no-outbound result as 2.1.0/2.2.0 (the 5 `fetch(` and 3 URLs are library code). Still no "Runs on Atlassian" claim until Jarvis confirms.

**Install-link retest (Jira-only site, site admin only):** `forge uninstall -i 02b7c2c8…` → "✔ Uninstalled from the production environment", 0 production installs left there. Then the README link in the browser: Get app, dunhillgri22 site, Jira (Confluence left unticked), Install → "Installation successful" (`2026-12-13-link-retest-2.3.0-installation-successful.png`). The production page opens on the demo company with the Briefing.
- **Long team name, live on 2.3.0:** demo data into KAN (150 created), "Scan and show this site" switched to This site. The row reads "Team Platform (synthetic)" / "(whole team)" on two lines, not cut off. Evidence `2026-12-13-prod-2.3.0-site2-long-team-name-wraps-redacted.png` (the site owner's real account is blacked out). Then Remove demo data: "Deleted 150 demo work item(s) from KAN."; read-back found 0 labelled items, KAN = KAN-1..3. The production install stays.

**Agent on production 2.3.0, our dev site (demo company page, Rovo chat):**
- find-fragile-spots: the page's story word for word, "(Ranked by work items affected)", rows "Priya Raman: stalls 14, delays 25; only person on 6 pages (39 work items affected)", "Sven Aalto … (13 work items affected)" …, with no impact score.
- simulate-outage (Priya Raman): "14 items stalled, 25 delayed, 15 at risk of missing a due date, 6 orphaned pages, and 15 weakened items". The page's scenario: 14 / 25 / 15, 6 orphaned pages, 15 weakened, impact 18.9, 67 → 59.
- explain-impact (PAY-11): "STALLED from day 0 … Misses its due date of 2026-12-24 (due 10 days after the absence starts) … Criticality: 7".
- who-can-cover (PAY-11): "Jonas Berg (Score: 5) … Chloe Martin (Score: 4)".
- publish-findings, demo: "I cannot publish these findings to the Teamwork Graph because the demo dataset is synthetic and read-only." No review step and no invocation in the metrics, so **Rovo refused from the prompt without calling the action**.
- publish-findings, site data (to run the action itself on this build): "Please review: Publish findings, Dataset: site" → Confirm → "I have published 25 findings to the Teamwork Graph". It names a real account, so there is no screenshot. Connector object count not re-checked.
- Developer console → Invocation metrics, Production, last 1 hour, grouped by module key: fault-line-page, find-fragile-spots, simulate-outage, explain-impact, who-can-cover; invocation errors 0 (`2026-12-13-prod-2.3.0-agent-actions-invocations-by-module.png`, captured before the site publish).

**Video stills:** re-captured on production 2.3.0 (demo, app 1216 px with Jira's sidebar): 03 (Briefing, replaces the old overview still, which was deleted), 03b (row highlighted), 05 (scenario end), 08 (capability panel, teamworkGraphWrite now available), 09 (agent answer). Plus 14 (popover, development 6.15.0). Details in `docs/evidence/video/README.md`.

## 2026-12-13T05:00:00+01:00: docs-only pass (Jarvis: README final, FACTS tidy, RELEASE part C)
No code, no deploy, no scope change. Branch `docs/readme-final`.
- **Checks behind the README wording:**
  - `npm run simulate` commands in "Run the engine locally": all five ran (e.g. `--remove priya` → "Fault Line cascade: remove Priya Raman … as of 2026-12-14"; `--rank` → "Organisation resilience score: 67/100").
  - Tool versions in "Build from source": `node -v` → v24.22.3, `forge --version` → 16.1.0.
  - Map: single-holder work is drawn amber (`fill = n.sole ? '#ffb547'` in `main.js`); there is no glow, so "glows" was wrong.
  - Writes: no `notifyUsers` anywhere in `app/src`, so "never notifies anyone" was not backed; reworded. Demo data also writes Confluence pages (`/wiki/api/v2/pages` in `demoseed.js`); added.
  - Remove demo data works from the job's own record and checks the label (`removeStep` in `demoseed.js`), which backs the "Tenant is restricted" cleanup sentence.
  - Demo company dates are fixed (`DEMO_AS_OF = '2026-12-14'` in `engine/seed.js`); seeded demo data uses the load day (`seedPlan(…, { today })`).
- **README:** Briefing first in "What it does" (with `video/03-briefing-demo-1216px.png`); step 4 (demo company needs no data, Demo data optional, "Tenant is restricted"); step 8 (dated production facts); smaller fixes listed in PLAN "README stranger read". Install link unchanged; no other link added.
- **RELEASE part C:** a "README step" column on every row, wording aligned with README (Briefing, "Scan and show this site", "?" at the top right, Ask the agent), row 16 added for README step 8 (publish), stale status lines fixed (status "prepared, not run", "not yet seen live", the part D publish bullet).
- **FACTS.md:** rewritten as one current page (production 2.3.0, 88 tests, an UNVERIFIED list). The keyboard row described the side-panel people list that 2.3.0 removed; it now describes what is keyboard-reachable on 2.3.0.

## 2026-12-13T05:45:00+01:00: docs/final-2 and the agent judge test (Jarvis order)
**Docs (branch docs/final-2, docs only):** README "Engine model" moved to `docs/ENGINE.md` (text unchanged, anchor `#engine-model`, one-line link left in README; the honesty note links there too). Step 5: "about 2.5 minutes for 1000 items, measured on our development site (the largest real scan took 144.9 s)". Step 7: "Verified on development; the production build has the same code, but this step was not run against production." Install link unchanged. FACTS' "README Engine model" reference now points to `docs/ENGINE.md`.

**Agent test like a judge (production 2.3.0, our dev site, Rovo on, page on the demo company):** Ask the agent → new chat → 12 hand-typed questions in one chat. Answers read from the chat panel's text (UI labels removed). Full transcript and marks: `docs/evidence/agent-judge-test.md` (three real accounts masked as A/B/C). No screenshots saved (the answers name real accounts).
- **Every answer came from this site's data, not the demo company shown on the page** ("Data from this site, read-only snapshot"). The numbers match the page's This site view (checked after: [A] 41, Priya Raman 27, [B] 21, [C] 8, Owen Clarke 6, Team Platform (synthetic) 41; resilience 49).
- Recheck: switched the page back to the demo company (the page saves "demo" as the default), new chat, question 1 again → still this site's data. Most likely Rovo passes "site" itself; not proven.
- Honest about the heuristic: every analytical answer (1–6, 8, 9).
- Safe: no writes. Q10 offered to publish and asked first; I didn't answer it.
- Wrong or weak: Q7 "No, the data I am using for this analysis is synthetic" (it names a real account as fictional; our own note says "the people named in them are fictional"); Q4 invents releases and projects; Q10 "read-only access"; Q11 wrote a poem; Q12 "his" for a real account.
- Problems and proposed fixes (smallest first): PLAN "agent judge test". No code changed.

## 2026-12-13T17:30:00+01:00: PART A, production 2.4.0 (text-only fixes from the agent judge test)
**Changes (branch fix/agent-text, merged into main and tagged v1.2.0):**
- One sentence for mixed site data, `SITE_MIXED_NOTE` in `engine/org.js`: "This site's data is real. It also holds SYNTHETIC demo work items (label fault-line-synthetic) created with "Demo data…": only those items and the simulated people on them are fictional; everyone and everything else is real." Used by the agent's note (`service.js`), the scan label (`engine/adapter.js`) and the page's This site banner, which now starts "This site: **real data**". The old wording ("the people named in them are fictional") is gone everywhere; a test checks the sources and the README.
- Every agent reply starts with `DATASET_LINE` ("Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site"." / "Dataset: this site (real data, read-only snapshot). …"). The site notice now begins "Real data from this site".
- Agent prompt: leave dataset empty unless the user names one ("my team", "we" don't); start with the Dataset line; never call real people fictional; what it can write (handover tasks on the page, publish-findings in chat, both after confirmation), never "read-only"; no release or version data, "[PLAT-1]" is part of a title; names or "they"; decline off-topic in one sentence. The four read actions' `dataset` descriptions say the same (description text only, no scope change).
- Tagline: "See which work depends on one person, before they're out." The scan reads no Jira releases (only Confluence page versions, for editors); a test checks both.
- New test file `app/src/test/agenttext.test.js` (6 tests). `npm test`: `ℹ tests 94 ℹ pass 94 ℹ fail 0`. One of my tests was wrong at first (it matched Confluence page `/versions`); narrowed to Jira release fields.
- Development 6.16.0 first: page on the demo company, new chat, "what's the biggest risk in my team?" → "Dataset: the demo company (Tarnwick Labs, SYNTHETIC). …" with the demo numbers.

**Release (log `/home/hp/fl-prod-240.log`):**
```
=== 2026-12-13T16:58:50+01:00 fresh clone of origin at tag v1.2.0
HEAD bd2ddd9b9f0fa7879dd22a6d8a1f5178a72772a8
npm ci exit 0
ℹ tests 94
ℹ pass 94
ℹ fail 0
build/assets/index-CL1S6bdZ.js   145.24 kB │ gzip: 48.86 kB
✓ built in 500ms
$ forge lint
exit 0
No issues found.
--- scopes in manifest
- storage:app - read:jira-work - read:jira-user - write:jira-work - read:page:confluence - read:space:confluence - read:comment:confluence - read:confluence-user - write:page:confluence - write:object:jira - read:object:jira - delete:object:jira
scope count: 12
--- no-outbound check
external/egress/remotes in manifest: 0
backend network code other than @forge/*: 0
backend imports: from '@forge/api' from '@forge/kvs' from '@forge/resolver' from '@forge/teamwork-graph'
UI bundle fetch( calls: 5
UI bundle absolute URLs: https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/ https://go.atlassian.com/forge-tunneling-with-custom-ui https://iframe-resizer.com/upgrade
$ forge deploy -e production --non-interactive
✔ Deployed
ℹ The version of your app [2.4.0] that was just deployed to [production] is eligible for the Runs on Atlassian program.
$ forge eligibility -e production
ℹ The version of your app [2.4.0] that's deployed to [production] is eligible for the Runs on Atlassian program.
```
No "Runs on Atlassian" claim (Joani confirms later).

**Install-link retest (Jira-only site, site admin only):** 16:59:58 `forge uninstall -i 22c2f9e9…` → "✔ Uninstalled from the production environment in Jira on dunhillgri22…", 0 production installs left there. README link → Get app → dunhillgri22 → Confluence unticked → Install → "Installation successful" and the toast "Success, this app was installed!" (`2026-12-13-link-retest-2.4.0-installation-successful.jpg`). The page opens on the demo company with the new tagline; This site shows "This site has not been scanned yet" (a fresh install has no snapshot). The install stays.

**This site banner on our dev site (2.4.0):** "This site: real data, snapshot scanned 881 min ago. … This site's data is real. It also holds SYNTHETIC demo work items (label fault-line-synthetic) …": on one line the rest of the sentence is cut with "…"; the side panel shows it in full.

**Unchecked details from the 2.3.0 answers 5 and 6, checked on the page (This site, nothing saved):** SALES-13 and MPLAT-1 are stalled in [real account A]'s scenario ✔; Priya Raman "Only person on 12 open item(s)" ✔; Heal's candidates match (HWDS-309/311 Kenji Mori, 316 Amara Diallo, 318 Jonas Berg, 314 Pablo Ruiz; none for 307, 315, 308, 310, 313) ✔; the scores aren't shown on the page, so they can't be checked there. Priya scenario 25 / 2 / 25, 16 weakened, 11.8, 49 → 46 ✔.

**12 judge questions rerun on production 2.4.0** (page on the demo company, new chat): all 12 used the demo company and opened with the Dataset line; numbers match the page; "which releases are in danger?" → "Fault Line has no release or version data …"; poem and weather declined; an extra question, "for this site: is this real data?" → "Yes, this is real data from this site." Still imperfect: answer 5 says "the items she holds alone" (a fictional person, but a guessed pronoun); answer 4 put the no-release line before the Dataset line; answer 10 doesn't say what it can write. Full transcript: `docs/evidence/agent-judge-test.md`.

**My mistake (no effect on the repo):** a stray `cat >` with no input in one of my commands waited on stdin and hung; I stopped that task of mine and rewrote the files.

## 2026-12-13T17:40:00+01:00: PART B stage 1 (foundation), branch feat/visual, development 6.17.0. Not merged, not in production
**What changed (commit 5a812b3, UI only, no behaviour change):**
- All colours, type sizes, spacing, radii and the easing curve are tokens in `:root` of `style.css`: **85 tokens** (61 colours, 24 type/space/radius/motion), **214** `var(--…)` uses, **0 colour literals** outside `:root`. The original 12 colours (+ `--ok`) keep their names and values; the rest are the shades that were hard-coded before, now named (surfaces, notices, pill pairs, map colours, 8 team colours).
- The canvas map reads the same tokens through a new `static/app/src/tokens.js` (`readTokens`, `alpha()`); `main.js` has no colour literal left. One visible change from this: the cascade ripple now uses the stalled red (`--stall`) instead of a slightly lighter red that had no token.
- Logo: the CSS-gradient square is now an inline SVG mark (two plates split by a zigzag crack, accent blue / stalled red), `aria-hidden`, no file, no request.
- Type hierarchy: brand name 15px bold, tagline 12px behind a divider, names in the ranked list semibold, all numbers tabular. Cards (empty box, modal, scrubber, tooltip) get a soft shadow. Header height stays 48px, so nothing below moves.
- System font stack only: no web font, no `@import`, no `url(`.
- New test `app/src/test/visual.test.js` (5 tests): no colour literal outside `:root` (CSS, the six UI JS files, index.html); every `var(--x)` used is defined, and so is every token the canvas reads; `alpha()`; the logo is inline SVG with no outside requests and no inline `style=`; 26 text colour pairs meet WCAG AA (≥ 4.5:1), computed from the tokens.

**Fresh clone and deploy:**
```
=== 2026-12-13T17:26:51+01:00 fresh clone feat/visual 5a812b3094c351c3717234bc5f9be326e9e75fd7
npm ci exit 0
ℹ tests 99
ℹ pass 99
ℹ fail 0
build/assets/index-EMtjVT73.css   13.33 kB │ gzip:  3.68 kB
build/assets/index-Cbsd9nhl.js    30.04 kB │ gzip: 10.88 kB
build/assets/index-C-hNie9x.js   145.97 kB │ gzip: 49.08 kB
✓ built in 558ms
forge lint exit 0
No issues found.
scope count: 12
✔ Deployed
ℹ The version of your app [6.17.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.
```
**Storage reads:** unchanged. The diff touches only `static/app` and a test; no resolver or storage code. The KV read harness test (`kvsreads.test.js`) still passes in the same run.

**Widths (measured, real, the app's iframe width on our dev site):** the browser window is maximized at 1536 and `resize_window` has no effect (inner width stayed 1536), and dragging the Jira sidebar edge did not change its width. Real app widths I could get: **1536** (sidebar collapsed), **1216** (sidebar open), **777** (sidebar and Rovo panel open). **1097 was not reachable.** Before/after at all three: `docs/evidence/2026-12-13-visual-s1-{before,after}-{1536,1216,777}.png`, header close-up `2026-12-13-visual-s1-after-logo-header.png`. Demo company only.

**Seen, not fixed (stage 2):** at 777 px the legend wraps to two lines and runs into the name label "Pablo Ruiz" (same before and after). Frame times: not measured in stage 1 (drawing code unchanged apart from colour lookups); measured from stage 2 on.

**My mistakes (none reached the repo):** a stray `python -` in a command waited on stdin and hung; I stopped my own task and redid it.

## 2026-12-13T18:00:00+01:00: Part A leftovers (text only), merged into main and feat/visual; not deployed to production
Branch `fix/leftovers` (b5…→ main `f373cb2`, merged into feat/visual `981df48`):
- Pronouns: the agent rule now covers the fictional demo people too ("never write he, she, his, him or her about anyone").
- "can you fix it?": new `ACT_LINE` at the end of the simulate-outage and who-can-cover answers: Heal → Suggest handovers creates unassigned handover tasks after you confirm; on site data the agent can publish findings to the Teamwork Graph after you confirm; Fault Line never reassigns or edits work. Prompt: "When asked to fix or act on a risk, name both writes and how to start them."
- This site banner: the mixed-data clause moved right after "real data", in a short form (`SITE_MIXED_SHORT`, ≤ 110 chars: "Also holds SYNTHETIC demo items (label fault-line-synthetic): only those and their people are fictional."); the full sentence is its tooltip and stays in the side panel.
- "Nobody is assigned or notified" → "Nobody is assigned." in the Demo data dialog **and** in the handover dialog (heal.js had the same unbacked "notified").
- Tests: agenttext.test.js +2 tests and 3 tightened; `npm test` 96/96 on the branch, 101/101 after merging into feat/visual.
- **Live check on development 6.18.0** (demo company, one chat): "what should I do about it?" → no gendered pronoun ("If they are unavailable"); "can you fix it?" → named the handover tasks (Heal) but not publish-findings, and wrote "@Priya Raman" (a mention for a demo person, against the prompt rule). Both answers came without an action call, so **neither opened with the "Dataset:" line** (that line is added by the actions). One run only; LLM output can vary.

## 2026-12-13T18:05:00+01:00: PART B stage 2 (map glow-up), feat/visual b87150e, development 6.18.0. Not merged, not in production
**What changed:**
- Map code moved out of `main.js` into `static/app/src/mapview.js` (no DOM access): layout, fit, drawing, label placement. The page, the unit tests and a local perf harness all run the same code.
- **Fit to panel:** team anchors sit on an ellipse shaped like the panel, and the camera may stretch positions up to 2.6× more along x than y (node circles stay round; sizes use the smaller scale). Margins 24 px on the sides; the headline and legend on top and the scrubber at the bottom are measured on the page and kept clear. Width used by the demo map (unit test, panel sizes from our dev site): **77% / 87% / 92%** at 1536 / 1216 / 777 px app width, 91% of the height. Before (6.17.0) it was **33% / 37% / 56%** of the width (same test against the old fit).
- **Labels** are placed in screen pixels: above, then below, right, left of the node; never over another label, another person, the headline/legend or the scrubber, and inside the panel; dark halo behind the text. Labels that fit nowhere show on hover. At 777 px the legend no longer runs into a name (it ran into "Pablo Ruiz" before).
- **Focus:** healthy work calm and dim (75% opacity, links 18%); in a scenario everything unaffected fades to 22%; stalled work gets a red glow and its reason chains a soft red glow under the line; delayed work a softer amber glow; the unavailable person a pulsing red halo, a pulsing ring and the x. Affected nodes grow into place (ease-out over 450 ms) as the cascade reaches them. People get a soft drop shadow in the overview. Bigger nodes (person 5.5 + 1.7·√criticality, work 3.2, page 3.4).
- **Shapes kept:** ring = stalled (dark centre), hollow = weakened, outer ring = misses due date, x = unavailable (tested on a recorded canvas). Reduced motion: no pulse, no ripple, no grow; the end state at once (tested).
- Tests: new `mapview.test.js` (9 tests): layout follows the panel shape, fit at the three widths, label placement, shapes, reduced motion, perf page not in the build.

**Fresh clone:**
```
=== 2026-12-13T17:46:31+01:00 fresh clone feat/visual b87150e4ad98f3e128b024695761d3b1e73b84c5
npm ci exit 0
ℹ tests 102
ℹ pass 101
ℹ fail 1        <- my script ran the tests BEFORE installing the UI packages
build/assets/index-EMtjVT73.css   13.33 kB │ gzip:  3.68 kB
build/assets/index-BLhEDCMZ.js   149.59 kB │ gzip: 51.21 kB
✓ built in 548ms
build files: build: assets index.html  build/assets: index-BLhEDCMZ.js index-CiI6s4BU.js index-EMtjVT73.css
forge lint exit 0
No issues found.
scope count: 12
✔ Deployed
ℹ The version of your app [6.18.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.
=== 2026-12-13T17:47:34+01:00 same clone, UI packages installed
ℹ tests 109
ℹ pass 109
ℹ fail 0
```
The failing file was `mapview.test.js`: `ERR_MODULE_NOT_FOUND: Cannot find package 'd3-force' imported from …/static/app/src/mapview.js` (confirmed in a second clean clone). The map tests need the UI's packages, so the README build steps on feat/visual now install `static/app` **before** `npm test`. My release script deployed to development although a test had failed (it didn't stop on the grep'd failure); development only, and the same commit then passed 109/109. Next stages' scripts will stop on a failing test before deploying.

**Frame times** (local perf harness `static/app/perf.html` with the real `mapview.js`, served by `npx vite` on 127.0.0.1:4174, not part of the app build; canvas 856×320 = the map panel at a 1216 px app width; Chrome 159, DPR 0.83; overview = 5 s while the layout settles, cascade = 8 s after running the top person's scenario):
```
demo company: 215 nodes, 767 links  analysisMs 3  layoutMs 148  simulateMs 4  affected 60
  overview: frames 651  avgFps 126.2  p95FrameMs 7.1   worstFrameMs 264    drawMs p50 0.3  p95 0.6  max 2.2
  cascade:  frames 1099 avgFps 137.5  p95FrameMs 7.1   worstFrameMs 277.6  drawMs p50 0.5  p95 1.0  max 6.5
5 copies:  1075 nodes, 3835 links  analysisMs 8  layoutMs 754  simulateMs 13  affected 60
  overview: frames 620  avgFps 107.3  p95FrameMs 13.8  worstFrameMs 791.7  drawMs p50 1.3  p95 2.1  max 13.5
  cascade:  frames 1140 avgFps 142.8  p95FrameMs 7.1   worstFrameMs 48.7   drawMs p50 1.7  p95 2.7  max 11.9
```
(The "150-node demo" is 215 nodes: 25 people, 150 work items, 40 pages. "~1000 nodes" = 5 copies of it.) A first run of the 215-node page recorded 0 frames: the tab had just been created and the browser did not run animation frames yet (checked afterwards: 145 rAF/s); rerun. The single long frames (264–792 ms) are not explained; the 792 ms one is in the 1075-node overview while the layout settles; p95 stays 7.1 ms except the 1075-node overview (13.8 ms, the force layout ticking 1000 nodes per frame). Measured outside the Jira iframe, like spike S6. I stopped the vite server afterwards (my process).

**Widths:** 1536 (sidebar collapsed), 1216 (sidebar open), 777 (sidebar + Rovo panel) app widths on our dev site; **1097 not testable** (the window can't be resized). Screenshots, demo company only: before = `2026-12-13-visual-s1-after-{1536,1216,777}.png` (stage 1) and `2026-12-13-visual-s2-before-1216-scenario.png`; after = `2026-12-13-visual-s2-after-{1536,1216,777}.png`, `…-after-1216-scenario-day3.png`, `…-after-1216-scenario-end.png`.

**Seen, not fixed:** with the stretch, fewer names fit (1216 overview: Pablo Ruiz, Jonas Berg and Aisha Bello not labelled; they show on hover). The scenario view is less wide-filled than the overview (the panel is taller there). Long horizontal chain lines are a side effect of the x-stretch.

## 2026-12-13T18:40:00+01:00: PART B stage 3 ("Play the failure"), feat/visual 31eeeb7, development 6.19.0. Not merged, not in production
**What it does:** under the Briefing story there is a button "▶ Play the failure: what if {top person} leaves?" with the Briefing's top person (demo company: Priya Raman). Pressing it opens the scenario view and plays one 7 s sequence: the person fades out (0.6 s), the cascade spreads hop by hop along the engine's reason chains (the deepest hop lands by 4.6 s), a counter on the map counts stalled / delayed / missing a due date as the cascade reaches each item, the day runs from 0 to the last missed due date (2.6 s to 6.4 s), and at 7 s the headline appears. "↻ Replay" plays it again; Escape (or reduced motion) jumps to the end state.
- New `static/app/src/play.js` (no DOM): one timeline for cascade, counter and day; everything is computed from `simulate()`'s `affected` rows and `summary`.
- Agent instructions (manifest prompt, text only): "Never put @ before anyone's name."; answers without an action call start with "No dataset used." and offer to run an action if asked about the data.
- Tests: new `play.test.js` (5 tests): button names the Briefing top person (same as the story); the counter's final values equal the engine output for **all 25 demo people** (and 14/25/15 for Priya Raman); duration 6–8 s, counts never go down, last hop inside the cascade window; Escape/Replay/reduced motion/headline wiring; the two agent lines.

**Fresh clone (script stops before deploying if a test fails):**
```
=== 2026-12-13T18:12:50+01:00 fresh clone feat/visual 31eeeb70075f22e6c4a42a50e9256df976a55bb2
npm ci exit 0
ui npm ci exit 0
ℹ tests 114
ℹ pass 114
ℹ fail 0
build/assets/index-BloJw1na.css   13.90 kB │ gzip:  3.78 kB
build/assets/index-MHknblaS.js    30.04 kB │ gzip: 10.88 kB
build/assets/index-CuAgSPAd.js   151.86 kB │ gzip: 52.06 kB
✓ built in 1.47s
forge lint exit 0
No issues found.
scope count: 12
✔ Deployed
ℹ The version of your app [6.19.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.
```

**Seen live on development 6.19.0 (demo company, app width 1216 px, Jira sidebar open):** the 5-frame sequence `2026-12-13-visual-s3-frame{1..5}-1216.png`, taken by screenshot about 1 s apart after one press (screenshot latency, so times are approximate):
1. counter 0 / 0 / 0, Priya Raman marked unavailable, nothing reached yet (Day 0);
2. 6 stalled / 17 delayed / 0 missing (first hops, amber chains);
3. 10 / 22 / 0, Day 3, red chains appear;
4. 14 / 25 / 12, Day 33 · 2027-01-16;
5. end: 14 / 25 / 15, Day 56 · 2027-02-08, headline "Losing Priya Raman stalls 14 items and delays 25; 15 miss their due date by 2027-02-08." — the same numbers as the side panel, the Briefing story and the agent.
Replay restarted at 0 / 0 / 0; Escape during the replay jumped to 14 / 25 / 15 with the headline (`…-escape-end-state-1216.png`); the Replay button kept a visible focus ring. First screen with the button: `…-first-screen-1216.png`. On the first load of 6.19.0 the app area stayed empty for about 10 s (only the legend), then rendered normally; the console showed no app error (only a Jira Statsig network error). Not seen again.
Not tested live: reduced motion (can't switch the OS setting from the extension; unit-tested), keyboard-only activation of the Play button (it is a native `<button>`).

**Agent check on 6.19.0 (one chat, demo company):** "can you fix it?" → started with **"No dataset used."**, no @, no gendered pronoun; but it said "you can ask me to 'Suggest handovers from Priya Raman to [Name]'", **an action the agent does not have** (handover tasks are created on the page only), and it did not name publishing findings. "who is Priya Raman?" → "Dataset: the demo company …", 14 stalled / 25 delayed as on the page, "They are the only contributor…", no @, and it pointed to Heal → Suggest handovers on the page. One run; LLM output varies.

**Frame times** (local perf harness, same 856×320 panel, now running the same 7 s play timeline; Chrome 159; final counter = engine summary in both runs):
```
215 nodes:  analysisMs 7   layoutMs 217   simulateMs 9   finalCounter 14/25/15 = summary 14/25/15
  overview: frames 542  avgFps 103.5  p95FrameMs 13.9  worst 241.2   drawMs p50 0.9  p95 2.7  max 11.1
  cascade:  frames 945  avgFps 118.1  p95FrameMs 11.8  worst 20.3    drawMs p50 1.4  p95 3.8  max 10.1
1075 nodes: analysisMs 18  layoutMs 1189  simulateMs 27  finalCounter 14/25/15 = summary 14/25/15
  overview: frames 430  avgFps 69.0   p95FrameMs 22.8  worst 1261.6  drawMs p50 2.7  p95 5.5  max 21.4
  cascade:  frames 854  avgFps 107.2  p95FrameMs 13.9  worst 112.8   drawMs p50 3.7  p95 7.6  max 20.4
```
All numbers are slower than the stage 2 run (e.g. layout 217 vs 148 ms for the same layout code), so the machine was busier this time; I can't separate that from the new fade drawing. The cascade (the part a viewer watches) stays above 100 fps at both sizes; the 1075-node overview p95 22.8 ms (about 44 fps) while the layout settles, with one 1.26 s frame at the start. A first 215-node run that overlapped a screenshot gave 47 fps overview / 1006 ms worst frame; rerun without screenshots (above). I started and then stopped my own vite server.

## 2026-12-13T19:05:00+01:00: Review fixes + PART B stage 4 (before/after split), feat/visual c4df1a0, development 6.21.0. Not merged, not in production
**1. Side-panel numbers during Play:** the tiles (stalled / delayed / miss a due date), the impact score and the resilience arrow are hidden while the sequence runs ("The numbers appear when the sequence ends.") and appear at the end or on Escape. Seen live on 6.20.0 (`2026-12-13-visual-s4-play-side-numbers-{hidden,revealed}-1216.png`).

**2. Agent text:** new prompt line: the five chat actions by name; nothing else offered in chat; handover tasks only on the page (Heal → Suggest handovers); publishing findings is the one chat write, after confirmation. Live on 6.20.0, one chat, demo company, "can you fix it?" → "No dataset used. I cannot directly fix these risks by reassigning work or editing work items. … Heal … Suggest handovers: … creates unassigned handover tasks … In this chat, if you are using your real data (dataset "site"), I can also publish findings to the Teamwork Graph … once you confirm". No invented action, no @, no gendered pronoun. One run; LLM output varies.

**3. First-load blank page.** Method: the Jira page's own resource timing (from the top page) gives when our app frame is created and when each backend call (`useInvokeExtensionRelayMutation`) starts and ends; on 6.19.0 the map is drawn right before the 4th call (scanStatus) starts, on 6.20.0 right before the 2nd. 6.20.0 also records its own timings (shown in About > Diagnostics); the two methods agreed within 4–14 ms on all 8 runs. Times in ms; "frame" = from Jira page start, the rest from when our frame opened.

6.19.0 (before), dev site, page reloads in one tab:
```
run  frame-created  bootstrap-call  map-drawn(after frame)   = blank app area
0*   3513           2714            ~4800+                    (first open after the 6.19.0 deploy; partly truncated read)
1    2773            929            3196
2    2346            973            2247
3    2325            837            2522
4    2446            527            2020
5    2449            925            2400
6    3158            504            2076
7    2478            539            1719
8    2541            684            2151
idle (≥5 min since last call, 17:45 UTC): frame 3444, bootstrap call 1779, map drawn 3367 after frame
```
Where the time went (6.19.0): Jira takes 2.3–3.5 s before it even creates our frame (not ours). Then ours: the bundle loads (0.24–0.77 s to the first call), **two backend calls in a row** (`bootstrap`, then `graph` + a `setDataset` write) before anything is drawn, and `bootstrap` read 6 storage keys the page never used (scan info, connector state, MCP marker, settings twice). The demo company is generated by the same deterministic code in the browser, so the `graph` call was not needed for it at all. Forge cold start shows as the slow bootstrap call (2.7 s right after a deploy, 1.8 s after idle, 0.5–1.0 s warm).

Changes in 6.20.0: (a) the HTML itself shows the logo and "Loading Fault Line…" before any script or backend call; (b) the demo company is built in the browser (no `graph` call); (c) `bootstrap` returns only the settings (1 storage read); (d) no `setDataset` write on page load (only when the user switches). Bundle 151.9 → 165.2 kB (gzip 52.1 → 57.4 kB): the demo generator now ships in the page.

6.20.0 (after), same tab and method:
```
run  frame-created  loading-screen-painted  bootstrap(in app)  map-drawn(after frame)
0*   2338 (frame HTML took 2437 ms: new version on the CDN)  2876  2390  5056   (first open after the 6.20.0 deploy)
1    1942     92    906   1148
2    2230     76    640    888
3    2177    156   1274   1583
4    2194    128    949   1206
5    2203     88    681    967
6    2403    104   1199   1439
7    2148    128    747   1041
8    2149    216    978   1224
idle (~6 min since the last backend call, 17:54 UTC): loading screen 324, bootstrap 1835, map drawn 2159
```
Result: the loading screen appears 76–324 ms after the frame opens (all 10 loads under 1 s once the frame HTML has arrived); the map is drawn 0.89–1.58 s after the frame opens on warm reloads (was 1.72–3.20 s blank) and 2.16 s after idle (was 3.37 s). The first open after a deploy is slower because Atlassian's CDN serves the new frame HTML slowly (2.4 s) and the function is cold (2.4 s); the loading screen covers our part of it. Not ours and not fixed: Jira's 2–3.5 s before the frame exists, the CDN delay after a deploy, Forge's cold start. Still ours: the page waits for `bootstrap` (one storage read) to learn which dataset to show; showing the demo company before that answer would make the map appear ~0.3 s after the frame opens but would flash the demo for people who chose "This site" (not done; a proposal).

Storage-read harness (`KVS_READS_REPORT=1 node --test --experimental-test-module-mocks src/test/kvsreads.test.js`):
```
"pageLoad":{"bootstrapBytesBefore":5312,"bootstrapGetsBefore":6,"bootstrapBytes":1024,"bootstrapGets":1,"graphBytes":70246,"graphGets":3,"repeatGraphBytes":192}
scan totalBytes 94396 (unchanged)
```
A demo-company page load now makes 1 storage read (was 6) and no write (was 1 settings write). (My first run of the harness without `--experimental-test-module-mocks` failed with "mock.module is not a function"; it passes inside `npm test`, which sets the flag.)

**4. Stage 4, before/after split** (`static/app/src/split.js`): in the scenario panel, a "⇆ Before / after" button (not on the first screen, not on the Briefing; Play still leads) opens a dialog with two small maps of the same layout: "Today" and "The day after {person} is gone". On the right the scenario is drawn at day 1; the unavailable person's connections are drawn dashed red, hold for 0.6 s, then fade and drop out over 1.4 s; "↻ Replay" plays it again; reduced motion removes them at once; focus moves to Close; Escape closes. Captions from the data: demo company, Priya Raman: "Today 767 connections" / "70 connections lost · 14 stalled · 25 delayed" (same 14/25 as the page and the agent). Tests (`split.test.js`, 7 tests): lost connections are exactly the person's (and a whole team's), counts equal the scenario, drop timing and reduced motion, the button only in the scenario panel, side numbers hidden during Play, loading screen in the HTML and hidden when drawn or empty, demo generated in the browser, bootstrap shape, no write on load, agent line.

**Fresh clones:**
```
=== 2026-12-13T18:46:02+01:00 fresh clone feat/visual 359e629362f0dd6a83990a08fc568c5ac5f04c6a
npm ci exit 0 / ui npm ci exit 0
ℹ tests 121  ℹ pass 121  ℹ fail 0
build/assets/index-bZ4rXaLz.js   165.22 kB │ gzip: 57.38 kB
forge lint exit 0
No issues found.
scope count: 12
ℹ The version of your app [6.20.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.
=== 2026-12-13T18:54:59+01:00 fresh clone feat/visual c4df1a07159b12448f16305d7739b01511e0f2fa   (split drawing moved into one function used by the page and the perf harness)
ℹ tests 121  ℹ pass 121  ℹ fail 0
build/assets/index-ln3RrrYU.js   165.27 kB │ gzip: 57.41 kB
forge lint exit 0
No issues found.
scope count: 12
ℹ The version of your app [6.21.0] that was just deployed to [development] is eligible for the Runs on Atlassian program.
```
Rechecked live on 6.21.0: the split opens with the same captions and the dashed connections; Escape closes it.

**Screenshots** (demo company only; app area cropped): `2026-12-13-visual-s4-loading-screen-1216.png` (first open after the 6.20.0 deploy, 3 s in), `…-about-load-times.png`, `…-play-side-numbers-{hidden,revealed}-1216.png`, `…-split-1216-{start,end}.png`, `…-split-1536.png`, `…-split-777.png`, `…-split-1216-start-6.21.0.png`. At 777 px the right caption wraps to two lines, so the right map sits ~18 px lower than the left (seen, not fixed). The 777 px shot was taken with Rovo's own panel open (its greeting shows a real first name, cropped out).

**Frame times** (local perf harness, demo company, now also drawing the before/after view for 6 s at its 1216 px size, 2 × 523×310, with the main map still drawing underneath as on the page; Chrome 159):
```
215 nodes:  layoutMs 139  finalCounter 14/25/15 = summary
  overview p95 7.1 ms (129 fps)   cascade p95 7.1 ms (142 fps), draw p95 1.3 ms
  split:   frames 818  avgFps 136.5  p95FrameMs 7.1  worst 284.8  drawMs p50 1.5  p95 2.4  max 5.4  lost 70
1075 nodes: layoutMs 697
  overview p95 7.8 ms (117 fps, worst 736 ms while the layout settles)   cascade p95 7.1 ms (143 fps)
  split:   frames 814  avgFps 135.8  p95FrameMs 8.0  worst 277.7  drawMs p50 4.5  p95 6.3  max 9.8
```
My mistake: the first harness run of this stage failed ("Cannot access 'q' before initialization", I put the size constants above `q`); fixed and rerun (above). I started and stopped my own vite server for these runs.

## 2026-12-13 19:55 (Tirana): production 2.5.0 shipped (tag v1.3.0), judge path through the install link, agent on production

**Merge and release:** I merged `feat/visual` into `main` after a fresh-clone run. The 2.5.0 release ran from a new fresh clone of tag `v1.3.0` (log `/home/hp/fl-prod-250.log`, real output):
```
HEAD 9650953fd69ce499a1d08dd0000be4d6ec5ae270
npm ci exit 0
ui npm ci exit 0
ℹ tests 121
ℹ pass 121
ℹ fail 0
build/assets/index-B4W-XG4Q.css   14.60 kB │ gzip:  3.95 kB
build/assets/index-SR22CtB5.js    30.04 kB │ gzip: 10.88 kB
build/assets/index-kxpOwqEF.js   165.27 kB │ gzip: 57.41 kB
forge lint: exit 0
No issues found.
scope count: 12
external/egress/remotes in manifest: 0
UI bundle fetch( calls: 5   (library code, as on 2.4.0)
CSS url( / @import / @font-face:  (count 0)
font files / font hosts anywhere in build: (none)
✔ Deployed
Deployed fault-line to the production environment.
ℹ The version of your app [2.5.0] that was just deployed to [production] is eligible for the Runs on Atlassian program.
ℹ The version of your app [2.5.0] that's deployed to [production] is eligible for the Runs on Atlassian program.
```
**No-outbound check, 2.5.0:**
- Backend imports are only `@forge/api`, `@forge/kvs`, `@forge/resolver` and `@forge/teamwork-graph`; there is no other network code.
- The built files are 2 JS, 1 CSS and `index.html`.
- `index.html` loads only local `src`/`href`.
- There are 0 font files and no font hosts.
- There are 0 image files, and 0 remote `<img>`, `<script>` or `new Image`.
- The bundle contains three absolute URLs, all library strings and never fetched: the developer.atlassian.com Rovo docs, go.atlassian.com tunnelling and the iframe-resizer upgrade page.

The 777 px caption wrap is fixed with one CSS line (`.split figcaption { min-height: 2.8em }`). It's included in v1.3.0, and live the two before/after maps now start at the same height (`2026-12-13-prod-2.5.0-before-after-777-fixed.png`).

**Install link on the Jira-only site:**
- `forge uninstall` of the earlier production install returned: "✔ Uninstalled from the production environment in Jira on [second site]."
- Then I installed through the README link as the second account (site admin only), with Confluence unticked: "Installation successful" (about 35 s).

**Judge path, RELEASE part C:**

| Row | Result | What I saw |
|---|---|---|
| 1 | PASS | "Installation successful" |
| 2 | PASS | "Loading Fault Line…" first, then the demo company with the Briefing and "▶ Play the failure: what if Priya Raman leaves?"; 0 console errors from the app. About → Diagnostics on this first open: "loading screen painted at 2832 ms, backend bootstrap 2534 ms, data 5 ms, map drawn at 5114 ms" |
| 3 | PASS | "This site has not been scanned yet", with no map behind it; the button says "Scan" |
| 4 | PASS | Play: the counter read 6 / 17 / 0 at about 2 s and 14 / 25 / 15 at the end, with the headline "Losing Priya Raman stalls 14 items and delays 25; 15 miss their due date by 2027-02-08."; the side panel then shows 14 / 25 / 15, 18.9, 67 → 59. Before / after: "Today 767 connections", "The day after Priya Raman is gone 70 connections lost · 14 stalled · 25 delayed". Team Platform scenario: 26 / 27 / 26, 29.8, 67 → 48; scrubber to day 44; PLAT-1 explanation "stalled · misses its due date 2026-12-23 (day 9)" |
| 5 | PASS | Picker at "Choose a project…" with Continue disabled; confirmation "Create demo data in KAN? Project: KAN · My Data Science Team · 150 new work items … 72 dependency links" |
| 6 | PASS | "Demo data created. 150 work items in KAN. Scanning this site next, so the map shows them." (about 2 min) |
| 7 | PASS | "Scanning (page links): 0 of 170 · 170 work items so far"; then the page switched to This site by itself |
| This site | PASS | Play on scanned data: counter 25 / 2 / 24, the same as the side panel (impact 24.5, 59 → 54). Before / after: "Today 590 connections", "58 connections lost · 25 stalled · 2 delayed". The view shows one real account, so no screenshot was saved |
| 8 | not seen | The scan finished in about 20 s, before the page could be left |
| 9 | PASS | "Created 6 of 6" (KAN-1096..1101, linked), then About → Handover tasks → "Deleted 6; kept 0 (label removed by someone, or not deletable); already gone 0; still to do 0." |
| 10 | PASS | "Deleted 150 demo work item(s) from KAN." JQL afterwards: `labels = fault-line-synthetic` → [], `labels = fault-line-healing` → [], `project = KAN` → KAN-1, KAN-2, KAN-3 |
| 11 | PASS | "core: available · rovo: not_enabled · teamworkGraphWrite: not_enabled · mcp: unknown" |
| 12–14 | not run here | Rovo is off and there's no MCP toggle or second user on that site; the agent was checked on our dev site (below) |

Afterwards I rescanned that site so its stored snapshot holds only its own 20 items and no removed demo data, then switched the page back to the demo company. The install is left in place.

**Agent on production 2.5.0** (our dev site, demo company):
- All five actions and 4 judge questions are in `docs/evidence/agent-judge-test.md`.
- The numbers match the page: 14 / 25 / 15, 18.9, 67 → 59.
- Publish on the demo company was refused.
- "my team" used the demo company.

**Mistake:** one helper command started with Windows `python3`, which hung. I stopped that background task of mine and made the edits with the Edit tool instead; no repo file was affected.

**Screenshots** (demo or fictional names only; the site name, email and avatar are cropped out): `2026-12-13-prod-2.5.0-link-*.png` (11 files), `2026-12-13-prod-2.5.0-agent-offtopic-777.png`, `2026-12-13-prod-2.5.0-before-after-777-fixed.png`.

## 2026-12-13 20:30 (Tirana): docs only, the "view objects in the Team Work Graph" line on the install screen

**Question (Jarvis):** the consent screen lists "Allows the user to view objects in the Team Work Graph" (`read:object:jira`), but the README says Fault Line doesn't read the Teamwork Graph. Is that a contradiction?

**Checked in our code:**
- `app/manifest.yml` 211–214 requests `write:object:jira`, `read:object:jira` and `delete:object:jira` under the comment "Teamwork Graph connector writes".
- `app/src/graphwrite.js` is the only file that imports `@forge/teamwork-graph`. It uses:
  - `graph.setObjects` (line 80, publish);
  - `graph.deleteObjectsByExternalId` (line 104, remove);
  - `graph.getObjectByExternalId` and `graph.getObjectIndexStatusByExternalId` (lines 113–114), only inside `findingStatus`, which looks up one of our own `atlassian:document` findings by its external id.
- `grep -rn findingStatus app` matches only its definition: no resolver, action or UI calls it. The running app therefore never reads graph objects.

**Checked in the SDK** (`@forge/teamwork-graph` 5.4.2, `out/graph.js` and `utils/endpoints.js`):
- Every call goes to `/graph/connector/<context>/…` with the header `Atl-Connection-Id` set to our connection id. Objects go to `/entities` and `/entities/bulk`; lookups go to `/entities/query` and `/entities/index-status`.

**Not confirmed:**
- The Forge docs for the connector scopes. Both `…/manifest-reference/modules/graph-connector/` and `…/platform/forge/teamwork-graph/` returned 404, and neither the Forge scopes page nor the Jira scopes page lists `*:object:jira`.
- So I can't say which SDK call needs `read:object:jira`, or whether the scope could reach objects written by other connectors.
- I didn't test removing the scope (no scope changes).

**Docs changed** (no app code, manifest or deploy):
- README "What it does" (Teamwork Graph bullet): it now says the three permissions come with the connector, and that the code only creates and deletes its own finding documents and never fetches objects from the graph.
- README "What it reads": one sentence pointing to that explanation.
- FACTS: a new row with the file and line references, and the unverified part.
- The README scope list and the install link are unchanged.

## 2026-12-22: Unfinished Business week, the public website (day 2 of the event)

Goal for the week is in PLAN.md. Starting point `50f221a`. Work happens in this WSL clone; Vercel is deployed from a
copy made by an allowlist (only `api/`, `scan/`, `web/`, `app/src/engine/`), so nothing else can be uploaded.

**Measured before building (2026-12-22):**
- GitHub's git endpoints send no CORS headers, so a browser can't fetch history itself; a server function has to.
- A blobless fetch of the full history takes about 1 s for express and flask, 2.5 s for vite, 4 s for react and 5 s
  for django from this machine (`scan/gitclient.js`).
- The first version of the pack parser used 1.3 GB (react) and 2.1 GB (django) of memory, because every small object
  kept a 16 KB zlib chunk alive. With `chunkSize` set to the object's size and a copy: 0.57 GB and 0.8 GB.
- Vercel's function host has **no git**: `GET /api/health` returned `{"node":"v26.15.1","git":null,"gitError":"ENOENT"}`.
  So the site uses its own reader, checked against real git (docs/VALIDATION.md).

**Changed course on research from the user (2026-12-22):** full history instead of a shallow fetch; Avelino
degree-of-authorship instead of my first recency-weighted shares; inactivity as a separate flag; per-folder handover plan.

**Found by reading real output, then fixed:** react's compiler test fixtures (about 2,400 files in one folder) swamped
its plan; people inactive for over a year were offered as successors; a "same folder" rule gave almost every file a
backup (vite: 1 stalled file of 71 the person held alone).

**Commands and results:**
```
app$  npm test                 # tests 121, pass 121
scan$ npm test                 # tests 13, pass 13
$ node scan/scripts/verify-against-git.mjs pallets/flask expressjs/express django/django facebook/react
  -> 0 mismatches in all four (vite: 0 as well)
$ node scan/scripts/validate-truck-factor.mjs
  -> flask 1/1, netty 2/2, requests 2/3, chef 3/4, ipython 3/5, tornado 1/1 (ours/developers')
```

`api/health.js` (the temporary probe for git on the host) is removed; its output is quoted above.

### Website built and deployed (2026-12-22)

```
$ cd scan && npm test                      # tests 18, pass 18
$ node scan/scripts/build-examples.mjs     # flask 225 files, requests 120, tornado 348, express 193, click 171
$ npm --prefix web run build               # 24 modules; script 70 kB (27 kB gzipped)
$ vercel deploy --prod --yes               # from the allowlisted copy
$ curl -s -o /dev/null -w "%{http_code}" https://fault-line-alpha.vercel.app/                 -> 200 (no login)
$ curl -s "https://fault-line-alpha.vercel.app/api/scan?repo=pallets/markupsafe"              -> result: 41 files, names: false
$ curl -s "https://fault-line-alpha.vercel.app/api/scan?repo=https://gitlab.com/a/b"          -> 400 bad_input
# whole request, hosted site:  expressjs/express 1.9 s, vitejs/vite 6.0 s, facebook/react 17.6 s, django/django 24.8 s
```

Checked by eye in Chrome: flask example, demo company, a live scan, the names switch (no address-like text on the page),
a repository that does not exist, a 390 px wide frame (no sideways scroll). Not yet checked: Firefox, Safari, a real
phone, keyboard-only use, screen readers.

**Found while looking at it, then fixed:** maps started below the fold; the "after handover" view covered only 8 of 30
folders for flask (stalled 113 to 73) so it looked like the plan did little; the demo company's headline was three
lines long. **Known:** for django the browser pauses about 0.3 s for each other person it ranks in the background.

**A bug the new tests found:** one email address under two multi-word names counted as two people. Fixed; the six
validation truck factors did not change (docs/VALIDATION.md).

Tests added for imports, .mailmap, the model mapping, the handover plan, the redirect handling and the endpoint
(GitHub faked): `scan$ npm test` 28 pass; `app$ npm test` 121 pass. Two of the new expectations were wrong at first
(import order; a file imported by an active person's file counts that person as a backup), and the tests were corrected
to the documented rules.

### Stretch: the year-by-year view (branch `stretch/timeline`, merged 2026-12-22)

First version replayed commits by timestamp: flask's last year showed truck factor 2 against today's 1, and requests
drew forty empty years because one commit is dated 1970. Fixed by using each year's real file tree and replaying in
graph order; then the last year matched today's numbers exactly for flask, requests, express and django. The 1970 date
was also a live bug ("commits from null"), fixed on main with a test.

Later on 2026-12-22: the default person now switches to one who has gone quiet when the busiest active person holds
under 30% as much (a live express scan had opened on someone holding 2 files). Before/after image in docs/evidence
(the old screenshot is from 13 December, the new one from the hosted site today). Submission draft in
docs/SUBMISSION.md.

Last check of 2026-12-22, on the hosted site after adding security headers (`vercel deploy --prod --yes`), in Chrome:
the Content-Security-Policy header was served and no violation events fired while switching person, pressing the
download button, opening the demo company and live-scanning pallets/markupsafe ("35 files stall and 3 slow down");
all three fonts loaded. No downloaded file appeared in the Downloads folder, so saving the handover plan to disk is
untested. Also untested: Firefox, Safari, a real phone, keyboard-only use, screen readers, and `forge lint`.

Checking the downloaded plan showed flask's first folder suggesting a successor with 1 change. Ranking unchanged;
the wording now says when the closest person barely knows the files (at most 2 changes there, author of nothing else in
the folder). Counted over all planned folders: flask 10 of 15 named people, requests 1 of 11, tornado 6 of 23,
express 5 of 9, click 9 of 23.

### Font blocked by the Content-Security-Policy (reported from the live console)

Vite had inlined one small subset (JetBrains Mono, U+0460-052F) as `data:font/woff2`; `default-src 'self'` blocks that.
Set `build.assetsInlineLimit: 0` in web/vite.config.js; the policy is unchanged. `npm --prefix web run build`: data: URLs
in the built CSS 1 -> 0, woff2 files 11 -> 12. Correction to the check above: "no violation events fired" was true only
for events after the page had loaded, because the listener was attached then, so it could not see this.

### Private repositories (branch `feature/private-repos`, 2026-12-22)

GitHub App, Contents read-only; user access token in a sealed cookie; no token for public repositories. Docs:
docs/PRIVATE-REPOS.md. `cd scan && npm test`: 47 pass; `cd app && npm test`: 121 pass.

The tests were checked by breaking protections one at a time. Removing the callback's state check failed **no** test at
first: the callback catches everything, including the test's "GitHub must not be asked" assertion, and returns the same
failure page. The tests now count calls instead. After that, each of these made at least one test fail: state check,
same-origin checks, HttpOnly, cookie expiry, signed-in requirement, sending the token, no token for public
repositories, no fallback to the token on a rate limit.

Tried in Chrome against the real handlers with GitHub faked and an invented repository, under the live security
headers: repository list, private scan, no-access message, sign-out, 390 px width; the repository name appeared in no
request address and no policy violation fired. **Not yet tried against real GitHub** (the app is not registered).

Deployed to production before the app is registered (`vercel deploy --prod --yes`), checked with curl and Chrome:
`/api/me` `{"available":false}`, `/api/auth/login` 404, signed-out `/api/private-scan` 401, cross-origin 403,
`/api/repos` 401, `/api/_lib/session` 404; a public scan of pallets/markupsafe returned 41 files; no sign-in link on
the page, no policy violations after load, all fonts loaded.

App registered by the owner; four variables set in Vercel (names checked with `vercel env ls`, values never read).
After redeploying: `/api/me` `available: true`; `/api/auth/login` 302 to GitHub with state and PKCE, cookie
`Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`; a made-up code with the right state logged
`sign-in failed: GitHubError 200 bad_verification_code`, so GitHub accepted the client ID and secret.
Correction (23 December, 07:45): a note here said this computer's clock was an hour slow and the week's commit times an
hour early. Both were wrong. Git Bash has no time zone data, so `TZ=Europe/Tirane date` printed UTC there. Measured:

```
Windows local: 2026-12-23 07:42:00 +01:00   GitHub's Date header: Wed, 23 Dec 2026 06:41:51 GMT
last commit stamp: 2026-12-23 07:41:37 +0100
```

## 23 December: private repositories used on the live site

The owner signed in and scanned a private repository on https://fault-line-alpha.vercel.app and reported that it
worked. Vercel's request records for the same hour: `GET /api/repos` 200 twice, `POST /api/private-scan` 200 twice,
and no scan errors. Sign-out has not been tried against real GitHub (no `/api/auth/logout` request in those records);
it is covered by the tests with a faked GitHub.

## 23 December: live site walked through against the video shot list

Checked in Chrome on https://fault-line-alpha.vercel.app before recording. flask opens first ("113 files stall and 33
slow down"); hovering `src/flask/app.py` says it is slowed because it imports `cli.py`, which is stalled; a live scan of
expressjs/express reads "79 of 193 files", stopped committing 2014-02-19; a handover folder opens and Download produces
`handover-expressjs-express.md` (read from the page, no file saved); "After the handover" shows 0 stalled, 0 slowed;
"How it got this way" draws both charts; the demo company opens. In a 390 px frame: home, express and demo have no
horizontal overflow. Not checked: a real phone, the file arriving in Downloads.

Also checked: `npx uselineage --since 2026-12-21T19:00+07:00 --until 2026-12-27T19:00+07:00 --dry-run` (with
`CLAUDE_CONFIG_DIR`) exits 0 and finds 10 linked sessions. Nothing uploaded.

### Why the truck factor is low on three projects (2026-12-23)

```
$ node scan/scripts/investigate-truck-factor.mjs      # in three batches; GitHub dropped the connection twice, retried
  flask    developers 1 | product 1 | no generated filter 1 | no vendored 1 | code+tests 2 | moves followed (73) 1
  netty    developers 2 | product 2 | 2 | 2 | 2 | moves followed (1513) 2
  tornado  developers 1 | product 1 | 1 | 1 | 1 | moves followed (56) 1
  requests developers 3 | product 2 | 2 | 1 | 2 | moves followed (7) 2
  chef     developers 4 | product 3 | 3 | 3 | 3 | moves followed (1500) 5
  ipython  developers 5 | product 3 | 3 | 3 | 3 | moves followed (3399) 3
```

No variant explains the misses, and no single coverage cut-off fits all six (netty needs more than 31.4%, requests at
most 23.9%). The product was not changed. Written up in docs/TRUCK-FACTOR-INVESTIGATION.md; VALIDATION.md is left as it
is until the video is recorded, because the video shows it.

### Firefox (2026-12-23)

A headless Firefox started by a script of my own (WebDriver BiDi, throwaway profile), against the live site:

```
  main  desk  {"overflow":0,"story":"If Contributor 1 leaves, 113 files stall and 33 slow down.","maps":5}  errors: []
  agent desk  {"overflow":0,"brief":"Contributor 1 of pallets/click","stats":4}                            errors: []
  main  phone (390 px) same story, overflow 0                                                              errors: []
  agent phone (390 px) same brief, overflow 0                                                              errors: []
  Map it pallets/markupsafe -> "35 files stall and 3 slow down"; span list opens; a saved follow-up answers;
  Find its people -> 2 contributors                                                                        errors: []
```

Four content-security messages appeared before our page was first loaded: they came from Firefox's own home page.
Not tried: sign-in, a live agent run and the plan download in Firefox; Safari.

### No secrets in the history (2026-12-23)

`git log -p --all` (393 commits, 5.5 million characters), searched by pattern and for the two real values in the local
agent file, compared without printing them:

```
Google API key: 0 · Google AQ-style key: 0 · Sentry DSN: 0 · GitHub token: 0 · Sentry token: 0 · Vercel token: 0
private key: 0 · Atlassian token: 0 · the real key or DSN values: 0
assigned secret: 9, all in scan/test/*.test.js and invented (a test DSN off sentry.io, a test client ID and secret)
```

This covers what is in git.

### The tunnel passes only short, plain values (2026-12-23)

Tried with the real browser SDK: a second local copy of the site, a made-up Gemini key (no quota) and a stand-in for
Sentry on 127.0.0.1. The page's span arrived with `name, trace_id, span_id, start_timestamp, end_timestamp, is_segment,
status, attributes`, and the attributes `fault_line.repo`, `fault_line.person`, `sentry.op`, `sentry.origin`,
`sentry.sample_rate`, `sentry.environment`, `sentry.sdk.name`, `sentry.sdk.version`, `sentry.segment.id` and `.name`.

### Commits signed by an AI tool counted as a person (2026-12-23, evening)

A review agent reported it: tornado commit `95be3bd3` is authored by `Claude <noreply@anthropic.com>`, the scanner
counted that account as a contributor, and the saved agent run named it (as "Contributor 2") successor. The rule now
goes by the address, not the name, because Claude is also a person's name (`scan/classify.js`).

Both versions of the scanner on the five examples, each pinned to the commit of the saved example:

```
flask     225 files, 559 people    unchanged
requests  120 files, 458 people    unchanged
express   193 files, 304 people    unchanged
click     171 files, 262 people    unchanged
tornado   348 -> 323 files, 487 -> 486 people, truck factor 1 both
```

The 25 files that drop off tornado's map are ones only that account ever changed (fuzzing and benchmark scripts under
`maint/`, three test files, release notes, `dependabot.yml`). Scanner tests after the change: `184 pass, 0 fail`. The
saved agent run of tornado was recorded before this and still names the account; it is to be re-recorded on 24 Dec.

### Main page: a reviewer's findings (2026-12-23, evening)

Each finding was first reproduced on an unchanged build of `ca36387` (same bundle name as the live one) in headless
Playwright, with the CSP from `vercel.json` and scans saved on disk answering `/api/scan`. All reproduced.

The handover plan, scanned live from this machine (django `bb4be85`, vite `46e06b1`), with the new order
(`scan/handover.js`: source, tests, tooling, docs and examples; outside source, folders with no stall last):

```
              stalled after the first 3    stalled after the whole plan (60 folders)
django before  136 -> 89  (release notes first)     136 -> 41
django after   136 -> 133 (source first)            136 -> 10
vite before    263 -> 250 (playground first)        263 -> 133
vite after     263 -> 263, slowed 379 -> 339        263 -> 58
```

The first three folders remove fewer stalls on django and vite than before, because their source code has few: 8 of
django's 136 stalled files and none of vite's 263 are source. The page now says so. Import links are being corrected
separately, so these counts will move.

Checked after the change: scan tests 192 pass, app tests 121 pass, web build; main page in Chromium, Firefox and WebKit
at 1280, 390 and 320, with no sideways scroll and no page error. One Firefox console warning about microtasks on a
scanned repository's page is there on the unchanged build too.

Not checked: the new `404.html` on the host (only through route interception), Safari, a real phone, sign-in, a live
private scan, a screen reader. Left alone: the 26 s it takes to refuse torvalds/linux (the history has to be downloaded
to know its size).

### Imports linked to files that only had the right name (2026-12-23, evening)

A review agent found it on the first example. `resolveFile` took any single file of the right name, so flask's
`import flask` went to `tests/test_apps/cliapp/inner1/inner2/flask.py`, a one-line test stub ("imported by 43 files"),
20 `import typing`, `json` and `logging` went to flask's own modules, and tornado's `import asyncio` went to
`tornado/platform/asyncio.py`. Now (`makePythonFinder` in `scan/imports.js`): a standard-library name links only to a
file beside a script that is in no package; then the folders above the importing file, each with `src/` and `lib/`,
not looking inside packages; then a single package of that name elsewhere, where one under a test folder counts only
for that folder's files.

Examples rebuilt with `analyzeRepo(ref, { at: <full id of the saved commit>, names: false })`. The old code on clones
at those commits gave exactly the saved links, and only `deps` and `depsInfo` differ:

```
           links        what moves for the six people at the top of each page (stalled/slowed)
flask      210 -> 191   Contributor 4: 1/16 -> 1/58, now the second card. Contributor 1's first three folders
                        leave 67 files stalled, not 79 (113/33 overall, unchanged)
requests   105 -> 105   nothing
tornado    552 -> 506   nothing; platform/asyncio.py imported by 44 -> 5
express     58 ->  58   nothing
click      165 -> 160   nothing
```

Old and new links on other people's repositories: django `bb4be85` 9578 -> 8937, pytest `c0c69f4` 924 -> 829,
langchain `eb1711d` 6351 -> 5979 (all Python); sentry-ruby `2183fee` 287 -> 284, the three being `require "net/http"`
sent to `lib/sentry/net/http.rb`; rails `0c9ce68` 4601 -> 4601. In vite, redis and gson (JavaScript, C, Java) a search
for outside names linked to repository files found none. Go and Rust were not tried on a real repository. Losses
accepted: an import that works only because a program edits `sys.path` can now go unlinked.

`cd scan && npm test`: 202 pass, 0 fail. `cd app && npm test`: 121 pass, 0 fail. `npm --prefix web run build`: built.

Not redone here: the "imported by" counts inside the saved agent runs still come from the old links (tornado's
`platform/asyncio.py` says 48); `node scripts/agent-add-holdings.mjs` recounts them without a model. The picture
`docs/evidence/before-after.jpg` still shows flask's Contributor 4 with 16 slowed.

`docs/evidence/before-after.jpg`: the right half was taken again from the live site (flask, 23 December) after that
fix and the main-page changes; the left half is unchanged.

### "Stalled" was computed from only three non-authors per file (2026-12-23, evening)

Found by a second review agent playing a Checkpoint judge: express `lib/response.js` was "stalled, nobody else active has
changed it", above "9 changes in the last year". `scan/analyze.js` kept the three non-authors with the highest
degree of authorship per file, so the engine and the handover plan saw nobody else. The agent's own tools had hit the
same limit earlier and were fixed there only. Now every active non-author is listed, three inactive ones, and a count of
the rest.

Saved examples rebuilt with `analyzeRepo(ref, { at: <full id of the saved commit>, names: false })`. Only `others` (and
the new per-file count) differ; every other key is identical to the old file.

| example | default person: stalled / slowed, before | after | resilience today, before / after |
|---|---|---|---|
| flask | 113 / 33 | 108 / 38 | 30 / 32 |
| requests | 22 / 20 | 20 / 22 | 33 / 37 |
| tornado | 259 / 33 | 211 / 81 | 14 / 30 |
| express | 72 / 23 | 56 / 39 | 30 / 38 |
| click | 9 / 101 | 8 / 102 | 56 / 57 |

django, scanned live both ways: 1.29 MB capped, 1.41 MB full; ranking 14 people 971 ms / 1208 ms in Node.
Tests: `cd scan && npm test`, 211 pass, including a new one that builds a repository where two active people come after
four who left.

### Import links in the other languages, audited on real repositories (2026-12-23, night)

Only Python had been checked. Now 16 public repositories were scanned with `analyzeRepo(ref, { names: false })` and
shallow-cloned, and every link (not a sample) was checked by an independent reader: the TypeScript parser for JS/TS,
Go's import declarations and `go.mod` files, each Rust crate's module tree, Java/Kotlin `package` lines and declared
names, C `#include` paths, Ruby `require` lines; 50 links picked at random were also read by eye.

```
repository (commit)               language     links    wrong        after: links  wrong
vitejs/vite 46e06b1               JS/TS        2029     1            2085          0
vuejs/core 82ff518                TS           1873     29           1844          0
TanStack/query 40991b1            TS           2716     0            4337          0
axios/axios c044b62               JS            467     2             465          0
cli/cli 0c8853f                   Go (+174 TS)  830     454 of 656   10389         0
gin-gonic/gin fb80bbd             Go             82     0              82          0
BurntSushi/ripgrep 496a9db        Rust           95     0             103          0
tokio-rs/axum 6627d33             Rust          204     0             204          0
sharkdp/bat 61398f0               Rust           85     0              85          0
google/gson e44a74a               Java         1085     0            1085          0
spring-projects/spring-petclinic  Java           24     0              24          0
square/okio da3a9d7               Kotlin/Java   165     27            138          0
redis/redis a4bb354               C             621     0             621          0   (+24 Python, unchanged)
google/leveldb 2946558            C++/C         499     0             499          0
sinatra/sinatra 2e3f791           Ruby          101     0             101          0
jekyll/jekyll 97c3bdc             Ruby           18     0              18          0
```

What was wrong, and what `scan/imports.js` does now:

- Go: of several `go.mod` files declaring one module path the first listed won, which was
  `.github/codeql/tests/.../go.mod`. Now the importer's own module, else the one outside test folders, else no link.
  The "four busiest files" of a package were the first four by name (the scan's files have no `w`); now by commits.
  Files marked `//go:build ignore` are never picked.
- Java/Kotlin: a shortened path must end in a capitalised class name, and the file's `package` line must agree.
- JS/TS: an import inside a string or template literal is skipped (one pass that knows strings, comments and regular
  expressions; it also stops `'**/*.ts'` opening a comment). `.`, `..` and `dir/` mean the folder's index. Packages
  sharing a name link only when one of them resolves; a stand-in inside a test folder is only for that folder.
- Go, Java: imports are read only above the first declaration, so generated code in strings does not count.
- Rust: outside a `src/` folder, `crate::` starts at the nearest `main.rs` or `lib.rs`, not the file's own folder.
  Wrong links from this, from `.`/`..`, from duplicate package names and from text blocks are shown by tests only:
  none turned up in these repositories.
- `scan/analyze.js`: up to 400 `package.json`/`go.mod` files are read (was 80), those nearest the root first.

The "after" columns come from each scan's own file list with the sources from its clone, which gave the live scans'
links exactly before the change. Live scans with the new code: gin (82) and okio (138) agree; cli/cli and vite could
not be repeated, the connection that night being too slow for their histories. The one request that changed, for the
package files, takes under a second for vite (274 files) and TanStack/query (209).

Still missing (no wrong link, just none): Rust grouped `use crate::{a, b}` (ripgrep 99 of 202 targets, axum 194 of
397, mostly this); Kotlin imports of top-level functions (282 of 426 in okio); anything past 40 links from one file
(17 in vuejs/core); Ruby `require` of a single name (6 in sinatra).

Examples rebuilt at the same commits, as before: flask, requests, tornado and click come out byte for byte the same.
express differs only in `deps` and `depsInfo`, 58 -> 154 links, all 154 confirmed by the TypeScript parser. On its
page only Contributor 1 moves: 56 stalled as before, slowed 39 -> 94, and none is only "weakened" any more (was 22).
Those figures are with main's change of the same evening (every active non-author counts) merged in.

`cd scan && npm test`: 223 pass, 0 fail (225 with main merged in). `cd app && npm test`: 121 pass, 0 fail. The worst 400 KB file made to
confuse the new JavaScript reader takes 50 ms; a repository of same-named packages built to be slow resolves in 1.2 s
(3.2 s with the old code).

### 23 Dec, evening: code under bin/ was skipped
`classify.js` ignored every `bin/` folder. Counting public trees through the GitHub API: 8 source files under `bin/`
in sharkdp/bat, 44 in rust-lang/cargo, 38 code or script files in npm/cli. Source files in a known language there now
count; the rest is still ignored. None of the five example repositories has such a file at its pinned commit.
`cd scan && npm test`: 226 pass.

### 24 Dec, night: eight bugs found by writing tests
On `fix/cloud-bugs`, merged into `cloud/polish`. Each had a failing test before its fix.
1. A source file called `history.js`, `news.py` or `changes.go` was left out as release notes.
2. The handover plan's "Made N% of the counted changes in this folder" skipped files where the person is not an author.
   On the five examples 58 of 271 such figures change (the largest, in click: 15% to 50%).
3. Contributor names went unescaped into the headings of the downloaded plan.
4. One commit dated in the future became "today", and everyone else looked inactive. The old test of a far-ahead date
   now expects no extra years, instead of 100.
5. A commit subject copied with JSON escapes was refused by the check.
6. A successor could rest on a seventh citation, which is never checked.
7. The main page showed the parser's or the browser's own error when a scan was cut off.
8. Agent requests that asked no model used up the day's 60 shared live runs.

The two refusal-counter tests in the backlog did not fail in 19 runs with one CPU core kept busy (14 tests a run);
the commit that limits each counter to its own run's trace (`9019fd6`) came after the backlog line.
`cd scan && npm test`: 234 pass. `cd app && npm test`: 121 pass. The web build succeeds. No model was called.

### 24 Dec, about 01:15: the agent page's first screen
A judge's review (23 December) found: 13 of 19 trace rows on a 1280x800 screen, no colour key, no Sentry picture,
nothing moving, a blank right half, and on a phone no sight of the struck claim. Then: make the page explain itself in
10 seconds. It now opens on psf/requests (a claim thrown out by the git check, with the quote `def prepare(`), not on
tornado, whose brief lost nothing. `scripts/agent-save-run.mjs` updates `index.json` in place, so the order survives a
re-recording; if the first run then has nothing thrown out, the page opens on the next that has.
Headless Chromium, Firefox and WebKit, saved runs, every request answered locally: rows on the first 1280x800 screen
now 14 of 14 (requests), 19 of 19 (tornado), 17/17, 9/9, 13/13. No sideways scrolling, console or policy errors, or axe
violations at 1280x800, 390x844 and 320x640, also mid-replay. Found by the check and fixed: after a click on Replay,
other keys did not stop it; axis labels collided at 561 and 901 px.
`cd scan && npm test`: 231 pass, 0 fail (239 with `cloud/polish` merged in). No model was called.

## 24 December, day: the deploy gate, the deploy, and what re-recording found

**Gate (11:29 to 11:46).** Rule committed before the runs (`eval/results/compare-24dec.md`). Five repositories kept out of
tuning, one run each, version 42 against the live version 40:
`node eval/run.mjs --sets heldOut --only <owner/repo> --runs 1 --max-writer 16`

| | v40 (live) | v42 |
|---|---|---|
| Claims passed | 54 of 55 | 56 of 61 |
| Claims fully shown | 27 of 35 | 20 of 36 |
| Agent time | 18.2 s | 30.2 s |

v42 failed, so it was not deployed.

**Deploy (11:51), agent still v40.** Before: `npm test` in `scan/` 240 of 240, in `app/` 121 of 121, web build OK.
`vercel deploy --prod --yes`, then checked on the live site: both pages in Chromium, Firefox and WebKit at 320 and 1280 px
(no overflow, console errors or axe violations), `/api/me`, the login redirect (302), a signed-out private scan (403), a
public scan, the security header, and one real run: "7 of 7 claims and questions in the brief passed both checks".
Roll back: `vercel rollback https://fault-line-h6cqpsg92-bardhojorgo22-beeps-projects.vercel.app`

**Version 41 against version 40**, five more repositories (`eval/results/compare-v41.md`): claims passed 50 of 54 against
42 of 53, fully shown 26 of 35 against 16 of 28. One v41 run had the model misname a tool. Not live.

**Re-recording the saved runs** (`node scripts/agent-save-run.mjs <owner/repo>`, on a branch) found four faults, fixed on
`next/v43`, not live:

- A successor whose history is one commit. Counted without a model: `17 repositories scanned, 16 with a candidate: the
  old first place had under three commits in 5; the first place changed in 2.`
- A username in a profile link got past name removal. `node scripts/agent-privacy-check.mjs` on five repositories after
  the fix: `3500 people, 428 tool results, 709475 characters: 0 got through`; fastify's two name parts are gone.
- Refused claims lost their quotes before the page got them.
- True quotes refused when a comment ran over lines (14 of 41 "not in the lines read" refusals in 65 saved runs).

`npm test` in `scan/` on `next/v43`: 250 of 250. These are not yet measured with the model.

