# Engine model (formulas)

Moved here from the README on 2026-12-13 (text unchanged). Back to the [README](../README.md).

<a id="engine-model"></a>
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

**Healing (heuristic).** An approved handover is modelled as the backup gaining `handoverWeight` (3) of contribution on the item; the before/after scores re-run the same cascade.

**Live data.** `app/src/engine/adapter.js` builds the same graph from Jira REST v3 and Confluence REST v2 responses: issues, issue links, comments, remote links to pages, and page authors, versions and comments. It is a pure transform, tested with fixtures.
