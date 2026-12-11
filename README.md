# Fault Line

Chaos engineering for teams. Fault Line reads who works on what in Jira and Confluence, finds fragile spots (work and knowledge held by a single person), and simulates "what if this person, team or vendor disappears?" as a cascade through the work graph. Every affected item comes with a chain of reasons you can follow.

Built on [Atlassian Forge](https://developer.atlassian.com/platform/forge/) for Codegeist 2026.

> **Status: setup and spikes.** The app in `app/` is a stage-1 *spike* build that probes platform capabilities (see SPIKES.md). It is not the product yet. This README only lists steps that have been verified, and it is updated whenever they change.

> **Honesty note:** The cascade model is a heuristic, not a measurement. All demo data ("Northwind") is synthetic and labeled that way in the app.

## Prerequisites (verified on WSL Ubuntu 26.04)

- Node.js 22.x or 24.x (we use 24.22.3 through nvm)
- Forge CLI: `npm install -g @forge/cli` (no sudo; verified with 16.1.0)
- An Atlassian account and an API token for `forge login`. Keep the token in an environment variable, never in this repo.

## Build and install (developers; verified 2026-12-11 on the stage-1 spike build)

> Judges will get a sharing link and their own short instructions in stage 9. The steps below are for building from source.

1. Log the Forge CLI in. Keep credentials **outside** the repo, for example in `~/.config/fault-line/forge.env` (chmod 600), loaded by your shell:
   ```
   export FORGE_EMAIL="you@example.com"
   export FORGE_API_TOKEN="<Atlassian API token with Forge scope>"
   ```
   Check with `forge whoami`. On WSL, `forge login` can hang because there is no OS keychain; the environment variables avoid that.
2. Forge apps must belong to a **Developer Space**: `forge developer-spaces list`, or `forge developer-spaces create "<name>"` (this makes you its billing admin; usage inside the free allowance costs $0).
3. The `app.id` in `app/manifest.yml` belongs to the original author. To deploy your own copy, run `forge register` inside `app/` to give it a new app id in your Developer Space.
4. Install dependencies and build the Custom UI:
   ```
   cd app
   npm install
   npm --prefix static/spike install
   npm --prefix static/spike run build
   ```
5. Lint, deploy and install (a demo site is the simplest target: `forge site provision`):
   ```
   forge lint
   forge deploy --non-interactive -e development
   forge install --non-interactive --demo-site -p Jira -e development --confirm-scopes
   forge install --non-interactive --demo-site -p Confluence -e development --confirm-scopes
   ```
   If you changed scopes, `forge deploy` asks for `--approve MAJOR_VERSION_RULE`, and then `forge install --upgrade …`.
6. Open Jira → **Apps** → **Fault Line (spike)**.

The spike build also contains a secret-guarded web trigger used for backend probes. Set its secret with `forge variables set --encrypt --read-secret-value -e development SPIKE_KEY < your-secret-file`. It will be removed before the judges' build.

## License

MIT, see [LICENSE](LICENSE).
