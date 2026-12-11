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
