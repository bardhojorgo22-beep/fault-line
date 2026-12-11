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
