# Fault Line

Chaos engineering for teams. Fault Line reads who works on what in Jira and Confluence, finds fragile spots (work and knowledge held by a single person), and simulates "what if this person, team or vendor disappears?" as a cascade through the work graph. Every affected item comes with a chain of reasons you can follow.

Built on [Atlassian Forge](https://developer.atlassian.com/platform/forge/) for Codegeist 2026.

> **Status: setup and spikes.** The app in `app/` is a stage-1 *spike* build that probes platform capabilities (see SPIKES.md). It is not the product yet. This README only lists steps that have been verified, and it is updated whenever they change.

> **Honesty note:** The cascade model is a heuristic, not a measurement. All demo data (the fictional software company "Tarnwick Labs", name set in `app/src/engine/org.js`) is synthetic and labeled that way in the app.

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

## Run the engine locally (no Atlassian account needed)

The cascade engine in `app/src/engine/` is plain JavaScript with no Forge dependency.

```bash
cd app
npm test                                   # engine tests: hand-computed graphs, properties, adapter fixtures
npm run simulate -- --remove priya         # remove one person from the SYNTHETIC demo company
npm run simulate -- --team payments        # remove a whole team
npm run simulate -- --vendor lumen         # remove a vendor's contractors
npm run simulate -- --rank                 # simulate everyone, rank by impact
npm run simulate -- --remove priya --json --config '{"rampUpDays":10}'
```

All demo data is **synthetic** (fictional people, issues and documents generated from a fixed seed).
The simulation is a **heuristic**: it shows the consequences of the assumptions below, not a measurement.

## Engine model (formulas)

Every assumption lives in one object: `DEFAULT_CONFIG` in `app/src/engine/config.js`. Overrides are validated, so unknown keys are rejected.

**Graph.** People, work items (Jira issues) and docs (Confluence pages). Edges:
- person→work: `assignee`, `reporter`, `commenter`
- person→doc: `author`, `editor`
- work→work: `blocks`, `depends_on`, `relates`
- work→doc: `linked`

**Contribution score** of a person on an item = Σ `contributionWeights[type]` × edge weight. Default weights:
- assignee 5
- author 4
- reporter 1
- commenter 1 (per comment)
- editor 1 (per version)

**Knowledge concentration** of an item = the top contributor's score ÷ the total score. The **sole-contributor flag** is set when the item has exactly one contributor.

**Backup candidates** for an item are people who weren't removed and who contributed to the item's neighbours, ranked by their summed score on those neighbours. Each candidate records the edges that make them a candidate. Neighbours are:
- for work: dependency neighbours in both directions, `relates` items, and linked docs;
- for a doc: sibling docs linked from the same work item.

**Criticality.**
- Open work = priority weight + urgency + 0.5 × min(10, transitive open dependents).
  - Priority weight runs from Highest = 5 down to Lowest = 1.
  - Urgency is +2 if the item is due within 14 days (or overdue), +1 if due within 30.
- Done work = 0.
- Doc = 0.5 × the highest criticality among the open work that links to it.

**Cascade (remove a person, a team or a vendor).**
1. An item whose contributors were **all** removed:
   - Work **stalls on day 0** if it has no backup candidate. With a candidate, it is delayed by `rampUpDays` (5).
   - A doc becomes **orphaned**. Open work linking to it loses `docLossDays` (5), or `docRampUpDays` (2) if the doc has a backup candidate.
2. An item with **some** contributors removed is *weakened*. Its delay = round(`knowledgeLossDays` × lost share). The default `knowledgeLossDays` is 0, so the remaining contributors absorb the loss.
3. Delay flows **downstream** along `blocks` / `depends_on`:
   - downstream delay = max(own delay, upstream delay − `dependencySlackDays`);
   - work downstream of a stalled item is also stalled;
   - finished work never slips.
4. An item is **at risk** when all of these hold:
   - it has a due date and a delay;
   - remaining days + delay > days to the due date;
   - it was not already late before the scenario.

   It records the date it misses (`slipDate`, `slipsOnDay`) and by how many days.
5. Every affected item stores `reasons[]`. Each reason has:
   - a `path` that starts at the item and ends at a removed person;
   - the exact `edges` that link each step;
   - a one-sentence explanation.

**Scenario impact (0–100)** = 100 × Σ(criticality × min(1, delay ÷ 30)) ÷ Σ criticality, over open work. A stall counts as 1.

**Resilience score (0–100)** = 100 × (1 − Σ(criticality × fragility) ÷ Σ criticality), over open work and docs. An item's fragility is:
- 1 if it has no contributors, or one contributor and no backup;
- 0.5 if it has one contributor and a backup;
- otherwise 0.5 × (concentration − 0.5) ÷ 0.5 when concentration is above 0.5, and 0 when it isn't.

The CLI reports the score before and after the removal.

**Live data.** `app/src/engine/adapter.js` builds the same graph from Jira REST v3 and Confluence REST v2 responses: issues, issue links, comments, remote links to pages, and page authors, versions and comments. It is a pure transform, tested with fixtures.

## License

MIT, see [LICENSE](LICENSE).
