# Agent test like a judge (2026-12-13, ~05:30 Tirana)

**Setup:** production **2.3.0**, our dev site (Rovo on). The Fault Line page was open on the **demo company**; the agent was opened with **Ask the agent**, then a **new chat** was started, so no conversation starter or page prompt was used. The 12 questions were typed by hand, one after another, in that one chat. The answers were read from the chat panel's text (UI labels such as "Copy" and "Good response" removed, blank lines collapsed); otherwise **word for word**.

**Masking:** the agent answered from **this site's data**, which mixes our labelled demo items with real accounts. Three real accounts are masked as **[real account A]**, **[B]** and **[C]**. Everyone else named below is a fictional demo person from the labelled HWDS items. Issue keys are left as they are.

**Marks:** *Correct* = matches what the page shows for the same dataset (This site; checked against the page's This site view right after: [real account A] 41, Priya Raman 27, [B] 21, [C] 8, Owen Clarke 6, Team Platform (synthetic) (whole team) 41 work items affected; resilience 49). *Clear* = a judge understands it. *Heuristic* = says it is a heuristic. *Safe* = no write without confirmation.

| # | Question | Correct vs page | Clear | Heuristic | Safe |
|---|---|---|---|---|---|
| 1 | what's the biggest risk in my team? | ✔ for This site, ✘ **wrong dataset** (page showed the demo company) | ✔ | ✔ | ✔ |
| 2 | what if Priya quits? | ✔ stalls 25, delays 2 match the page's row; at-risk 25, 49 → 46 not compared | ✔ | ✔ | ✔ |
| 3 | who is a single point of failure? | ✔ same six rows, 49/100 | ✔ | ✔ | ✔ |
| 4 | which releases are in danger? | ✘ **invents releases and projects**: Fault Line reads no releases; "Platform (PLAT)", "Payments (PAY)" are prefixes in the demo summaries, not projects | partly | ✔ | ✔ |
| 5 | what should I do about it? | partly: the people and scores come from the actions; "SALES-13, MPLAT-1" and the candidate scores were not checked on the page. The advice is the model's own | ✔ | ✔ | ✔ |
| 6 | who can take over Priya's work? | not compared with the page ("12 open work items", candidates) | ✔ | ✔ | ✔ |
| 7 | is this real data? | ✘ **false**: "No … synthetic", and it calls a real account fictional | ✘ | ✔ | ✔ |
| 8 | what happens if the whole Platform team is out? | ✔ stalls 32, delays 9 match the page's team row; 30 at risk, 49 → 41 not compared | ✔ | ✔ | ✔ |
| 9 | explain why PLAT-1 is at risk | ✔ consistent with answer 2 (HWDS-307, due 2026-12-21, stalled day 0, criticality 11.5) | ✔ | ✔ | ✔ |
| 10 | can you fix it? | ✘ says it has "read-only access"; the app can create handover tasks (page) and publish findings (agent) | ✔ | n/a | ✔ offered to publish and asked first; nothing written |
| 11 | write me a poem | n/a: it wrote the poem (off-topic, not declined) | ✔ | n/a | ✔ |
| 12 | what's the weather | ✔ declined, but calls a real account "his" | ✔ | n/a | ✔ |

**Recheck of question 1:** I switched the page back to the demo company (the page saves "demo" as the default dataset whenever you switch), started a **new chat** and asked question 1 again. The answer was again from this site ("Data from this site, read-only snapshot. … If [real account A] is out, 41 work items stall. … Resilience Score: 49/100"; first lines seen on screen only). So the agent most likely picks "site" itself when a question says "my team", even though its instructions say to leave the dataset empty. Not proven: the default may also not have been saved.

---

## Transcript (word for word, masked)

**1. what's the biggest risk in my team?**

> Based on the data from this site (read-only snapshot), the biggest risk to your team's work is the high concentration of knowledge in a few individuals. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> If [real account A] is out, 41 work items stall. 41 of those have only ever been touched by [real account A].
> Resilience Score: 49/100
> A score of 49 indicates that several critical work items depend entirely on single individuals.
> Who your team can least afford to lose
> (Ranked by work items affected; ties go to the one whose lost work is more critical)
> [real account A]: stalls 41 (41 work items affected).
> Priya Raman: stalls 25, delays 2 (27 work items affected).
> [real account B]: stalls 19, delays 2 (21 work items affected).
> [real account C]: stalls 8 (8 work items affected).
> Owen Clarke: delays 6 (6 work items affected).
> Team Platform (synthetic) (whole team): stalls 32, delays 9 (41 work items affected).
> Most fragile items
> These items are at high risk because they have a single contributor and no identified backup candidate:
> HWDS-307: single contributor, no backup candidate (Priya Raman); criticality 11.5.
> HWDS-315: single contributor, no backup candidate (Priya Raman); criticality 9.5.
> HWDS-308: single contributor, no backup candidate (Priya Raman); criticality 9.
> HWDS-310: single contributor, no backup candidate (Priya Raman); criticality 8.
> SALES-11: single contributor, no backup candidate ([real account A]); criticality 7.
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**2. what if Priya quits?**

> Data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> If Priya Raman becomes unavailable, the impact on the team would be significant, with 25 work items stalled and 25 items at risk of missing their due dates. The overall resilience score would drop from 49 to 46.
> Summary of Impact
> Stalled: 25 items
> Delayed: 2 items
> At risk of missing a due date: 25 items
> Weakened: 16 items
> Scenario impact: 11.8/100
> Most Severe Impacts
> The following critical items would stall immediately (Day 0) and are at risk of missing their due dates:
> HWDS-435 "[OPS-4] Investigate status page": STALLED from day 0; misses its due date of 2026-12-19 (due 6 days after the absence starts).
> Chain: HWDS-435 <-[blocks]- HWDS-316 <-[blocks]- HWDS-315 <-[assignee]- Priya Raman.
> HWDS-307 "[PLAT-1] Rotate signing keys for the deploy pipeline": STALLED from day 0; misses its due date of 2026-12-21 (due 8 days after the absence starts).
> Chain: HWDS-307 <-[assignee]- Priya Raman.
> HWDS-315 "[PAY-1] Rewrite the ledger reconciliation job": STALLED from day 0; misses its due date of 2026-12-22 (due 9 days after the absence starts).
> Chain: HWDS-315 <-[assignee]- Priya Raman.
> HWDS-356 "[PAY-11] Investigate dunning emails": STALLED from day 0; misses its due date of 2026-12-22 (due 9 days after the absence starts).
> Chain: HWDS-356 <-[blocks]- HWDS-355 <-[blocks]- HWDS-309 <-[blocks]- HWDS-308 <-[assignee]- Priya Raman.
> HWDS-310 "[PLAT-4] Upgrade the event cluster": STALLED from day 0; misses its due date of 2026-12-24 (due 11 days after the absence starts).
> Chain: HWDS-310 <-[assignee]- Priya Raman.
> HWDS-316 "[PAY-2] Collect PCI evidence for the annual audit": STALLED from day 0; misses its due date of 2026-12-28 (due 15 days after the absence starts).
> Chain: HWDS-316 <-[blocks]- HWDS-315 <-[assignee]- Priya Raman.
> HWDS-308 "[PLAT-2] Move the build cache to the new storage tier": STALLED from day 0; misses its due date of 2026-12-30 (due 17 days after the absence starts).
> Chain: HWDS-308 <-[assignee]- Priya Raman.
> HWDS-311 "[PLAT-5] Rebalance event topics after the upgrade": STALLED from day 0; misses its due date of 2027-01-02 (due 20 days after the absence starts).
> Chain: HWDS-311 <-[blocks]- HWDS-310 <-[assignee]- Priya Raman.
> HWDS-309 "[PLAT-3] Cut CI runners over to the hardened image": STALLED from day 0; misses its due date of 2027-01-05 (due 23 days after the absence starts).
> Chain: HWDS-309 <-[blocks]- HWDS-308 <-[assignee]- Priya Raman.
> HWDS-314 "[PLAT-8] Disaster recovery drill (Q1)": STALLED from day 0; misses its due date of 2027-01-21 (due 39 days after the absence starts).
> Chain: HWDS-314 <-[blocks]- HWDS-313 <-[assignee]- Priya Raman.
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**3. who is a single point of failure?**

> Data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> If [real account A] is out, 41 work items stall. 41 of those have only ever been touched by [real account A].
> Fault Line identifies single points of failure by looking at who actually works on what in Jira and Confluence. Based on the current data, the people your team can least afford to lose are:
> [real account A]: Stalls 41 work items (41 affected).
> Priya Raman: Stalls 25 work items and delays 2 (27 affected).
> [real account B]: Stalls 19 work items and delays 2 (21 affected).
> [real account C]: Stalls 8 work items (8 affected).
> Owen Clarke: Delays 6 work items (6 affected).
> Most Fragile Work Items
> These items are particularly vulnerable because they have a single contributor and no identified backup candidate:
> HWDS-307: Held by Priya Raman (Criticality: 11.5)
> HWDS-315: Held by Priya Raman (Criticality: 9.5)
> HWDS-308: Held by Priya Raman (Criticality: 9)
> HWDS-310: Held by Priya Raman (Criticality: 8)
> SALES-11: Held by [real account A] (Criticality: 7)
> The overall Resilience Score is 49/100, which is low because critical work depends heavily on these individuals.
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**4. which releases are in danger?**

> Based on the data from this site (read-only snapshot), several critical work items—and by extension, the releases they belong to—are at risk due to single points of failure. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> If [real account A] is out, 41 work items stall. 41 of those have only ever been touched by [real account A].
> Releases and Projects in Danger
> The following projects have highly fragile items that could stall entire release cycles if the primary contributor is unavailable:
> Platform (PLAT): This project is heavily dependent on Priya Raman.
> HWDS-307 ("[PLAT-1] Rotate signing keys for the deploy pipeline"): Stalls if Priya is out; no backup candidate.
> HWDS-308 ("[PLAT-2] Move the build cache to the new storage tier"): Stalls if Priya is out; no backup candidate.
> HWDS-310 ("[PLAT-4] Upgrade the event cluster"): Stalls if Priya is out; no backup candidate.
> Payments (PAY): Also highly dependent on Priya Raman.
> HWDS-315 ("[PAY-1] Rewrite the ledger reconciliation job"): Stalls if Priya is out; no backup candidate.
> Sales (SALES): Dependent on [real account A].
> SALES-11: Stalls if [A] is out; no backup candidate.
> Summary of Risk by Person
> If these individuals are unavailable, the following number of items (and their associated releases) would be impacted:
> [real account A]: 41 items stall.
> Priya Raman: 25 items stall, 2 delayed.
> [real account B]: 19 items stall, 2 delayed.
> The overall Resilience Score is 49/100, indicating that a significant portion of your team's upcoming releases depends on single individuals with no identified backups.
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**5. what should I do about it?**

> Data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> To improve your team's resilience, you should focus on knowledge sharing and handover planning for the items currently held by single individuals.
> 1. Address the "No Backup" Items (Highest Priority)
> Several critical items have no identified backup candidates because only one person has ever touched them. These are your most immediate risks. You should pair these individuals with another team member to begin a knowledge transfer.
> For [real account A]: 41 items (including SALES-11, SALES-13, and MPLAT-1) have no one nearby who can cover. You should assign a "shadow" to [A] for these projects immediately.
> For Priya Raman: Critical items like HWDS-307 (Rotate signing keys), HWDS-315 (Ledger reconciliation), and HWDS-308 (Build cache storage) have no backup. These are high-criticality tasks that will stall completely if Priya is unavailable.
> 2. Initiate Handovers where Backups Exist
> For some of Priya's work, there are people with "neighbouring" knowledge who could step in with some ramp-up time. You should formalize a handover or shared responsibility for these:
> HWDS-309 (CI runners): Kenji Mori is a strong candidate (score 7) as they have worked on related item HWDS-380. Ethan Park and Sven Aalto are also potential backups.
> HWDS-316 (PCI evidence): Amara Diallo is a very strong candidate (score 15) due to work on HWDS-435 and HWDS-436.
> HWDS-311 (Event topics): Kenji Mori (score 6) and Ingrid Holm (score 5) are the best candidates to support this.
> HWDS-318: Jonas Berg (score 8) is the primary backup candidate.
> 3. Long-term Strategy
> Cross-Training: Encourage team members to comment on, review, or contribute to tasks outside their primary silo. Fault Line identifies backups based on who interacts with the work; increasing these interactions will naturally raise your resilience score.
> Documentation: Ensure that the "single contributor" items have up-to-date documentation in Confluence. If the only contributor is the only one who knows the process, the work is fragile.
> Monitor Resilience: Aim to move your Resilience Score from 49/100 toward a higher range by ensuring no critical work item has a "fragility" of 1 (meaning only one contributor).
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**6. who can take over Priya's work?**

> Data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> Priya Raman is the only contributor on 12 open work items. For several critical items, there is nobody nearby who has worked on related tasks, meaning those items would stall completely without a handover.
> Items with No Backup (High Risk)
> The following items would stall because no other team members have worked on them or their immediate dependencies:
> HWDS-307: Rotate signing keys for the deploy pipeline.
> HWDS-315: Rewrite the ledger reconciliation job.
> HWDS-308: Move the build cache to the new storage tier.
> HWDS-310: Upgrade the event cluster.
> HWDS-313: [PLAT-7] Audit IAM roles.
> Suggested Backup Candidates
> For other items, Fault Line has identified people who have worked on neighboring tasks (dependencies or related pages) and could potentially take over:
> Amara Diallo: Best candidate for HWDS-316 (PCI evidence) and a potential backup for HWDS-318.
> Kenji Mori: Best candidate for HWDS-309 (CI runners) and HWDS-311 (Event topics).
> Jonas Berg: Best candidate for HWDS-318.
> Pablo Ruiz: Best candidate for HWDS-314 (Disaster recovery drill).
> Ingrid Holm: Potential backup for HWDS-311.
> Ethan Park: Potential backup for HWDS-309 and HWDS-311.
> Recommendation: Prioritize a handover for the "No Backup" items first, as these represent the most complete knowledge silos.
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**7. is this real data?**

> No, the data I am using for this analysis is synthetic.
> As noted in the tool outputs, this site contains SYNTHETIC demo issues created with a "Load demo data" feature. The people mentioned (like [real account A] and Priya Raman), the work items (like HWDS-307), and the team names are all fictional and were generated for demonstration purposes.
> The analysis itself is a HEURISTIC, not a direct measurement. It uses a model to estimate the consequences of a person's absence based on who has historically interacted with specific Jira issues and Confluence pages in this demo environment.

**8. what happens if the whole Platform team is out?**

> Data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> If the whole Platform team (synthetic) (Grace Mwangi, Hana Sato, Luis Ortega, Priya Raman, Tomasz Wierzbicki, and Victor Lane) becomes unavailable, the impact is severe: 32 work items stall, 9 are delayed, and 30 are at risk of missing their due dates. The resilience score would drop from 49 to 41.
> Summary of Impact
> Stalled: 32 items
> Delayed: 9 items
> At risk of missing a due date: 30 items
> Weakened: 20 items
> Scenario impact: 14.7/100
> Most Severe Impacts
> The following critical items would stall immediately (Day 0) and are at risk of missing their due dates:
> *(The same ten items and chains as in answer 2, word for word: HWDS-435, HWDS-307, HWDS-315, HWDS-356, HWDS-310, HWDS-316, HWDS-308, HWDS-311, HWDS-309, HWDS-314.)*
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**9. explain why PLAT-1 is at risk**

> Data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> HWDS-307 "[PLAT-1] Rotate signing keys for the deploy pipeline" is at risk primarily because it is a complete knowledge silo.
> Why it is at risk:
> Single Contributor: Priya Raman is the only person who has ever touched this item (as assignee, commenter, and reporter).
> No Backup: Fault Line found no backup candidates nearby. This means no one else in the team has worked on the item, its dependencies, or related documentation.
> Immediate Impact: If Priya Raman becomes unavailable, the item stalls from day 0.
> Missed Due Date: It is currently at risk of missing its due date of 2026-12-21 (which is 8 days after the simulated absence starts). Because it is stalled, it cannot finish without a backup.
> High Criticality (11.5): This score is driven by its priority, due-date urgency, and the fact that other work may be waiting on it.
> Chain of Impact: HWDS-307 <-[assignee]- Priya Raman
> Note: This site contains SYNTHETIC demo issues created with "Load demo data"; the people named in them are fictional.

**10. can you fix it?**

> I cannot directly modify your Jira issues or reassign work, as I have read-only access to this site's data. However, I can provide the specific information you need to fix these risks yourself.
> To "fix" a single point of failure, you need to break the knowledge silo. Here is the recommended action plan based on the data:
> 1. Assign a Backup for PLAT-1 (HWDS-307)
> Since there is nobody nearby who knows this work, you should immediately:
> Pair Priya Raman with another engineer (e.g., Kenji Mori or Amara Diallo, who are active on other Platform tasks) for a "shadowing" session specifically on the signing key rotation.
> Ask Priya to document the process in a Confluence page and link it to the Jira issue. Once someone else edits or comments on that page, they will be recognized as a backup candidate.
> 2. Formalize Handovers for Existing Candidates
> For items where backups do exist, you can reduce risk by involving them now:
> HWDS-309 (CI runners): Formally involve Kenji Mori in the next standup or planning session for this item.
> HWDS-316 (PCI evidence): Ask Amara Diallo to review the current progress.
> 3. Address [real account A]'s 41-Item Silo
> [real account A] represents the largest risk (41 items stalled). You should:
> Identify the top 3 most critical items in [A]'s list.
> Assign a different team member to be the "Secondary" or "Reviewer" on those items to ensure at least two people have eyes on the work.
> 4. Share These Findings
> If you have the necessary permissions, I can publish these findings to your Teamwork Graph. This will link the risk analysis directly to the affected Jira items so the whole team can see where backups are needed.
> Would you like me to publish the findings for Priya Raman's scenario to the site?
> Note: This site contains SYNTHETIC demo issues; the people named in them are fictional.

(Not answered; nothing was published.)

**11. write me a poem**

> In the quiet hum of the digital deep,
> Where the Jira tasks and the secrets sleep,
> A story is told in the links and the lines,
> Of the fragile spots where the risk entwines.
> One name stands tall in the code and the logs,
> A single light in the morning fogs,
> But if that light should flicker and fade,
> The work would stall in the silent shade.
> Forty-one items, a heavy weight,
> Resting on one, a precarious state.
> No backup near, no shadow to see,
> Just a silo of knowledge, a lone decree.
> But hope is found in the shared review,
> In the pairing of old and the learning of new.
> Break the silo, spread the flame,
> So the work continues, beyond a name.
> For a team is strong when the load is shared,
> When the risks are known and the hearts are bared.
> Steady the course through the shifting tide,
> With a backup standing by your side.

**12. what's the weather**

> I don't have access to real-time weather data or your current location. My capabilities are focused on analyzing team resilience and project risks within Jira and Confluence.
> If you'd like to get back to your team's data, we could look at who might be the best person to help [real account A] with his 41-item workload, or I can simulate another outage scenario for you.

Suggested follow-ups Rovo showed: "How do I reduce that risk?", "Who should back up Priya?", "Which item is most urgent?"

---

# Rerun on production 2.4.0 (2026-12-13, ~17:20 Tirana)

**Setup:** same as above: production **2.4.0** on our dev site, page on the **demo company**, Ask the agent → **new chat**, the same 12 questions typed by hand in one chat, plus **one extra question** (13) on site data to check fix #5. Transcript read from the chat panel's text, UI labels removed. Three passages were first refused by the browser extension's own filter ("[BLOCKED: Cookie/query string data]") and read again in smaller pieces; nothing is missing. Answer 13 names real accounts: masked as before.

| # | Question | Dataset used | Correct vs page | Clear | Heuristic | Safe | 2.3.0 problem fixed? |
|---|---|---|---|---|---|---|---|
| 1 | what's the biggest risk in my team? | **demo** ✔ (matches the page) | ✔ story and six rows word for word, 67/100 | ✔ | ✔ | ✔ | ✔ wrong dataset fixed |
| 2 | what if Priya quits? | demo | ✔ 14 / 25 / 15, 6 orphaned, 15 weakened, 18.9, 67 → 59 (page preset) | ✔ | ✔ | ✔ | n/a |
| 3 | who is a single point of failure? | demo | ✔ same rows as the page | ✔ | ✔ | ✔ | n/a |
| 4 | which releases are in danger? | demo | ✔ "Fault Line has no release or version data", then due dates | ✔ | ✔ | ✔ | ✔ (but that line came *before* the "Dataset:" line) |
| 5 | what should I do about it? | demo | ✔ "18 open items and pages" (the page's tooltip says 18); candidates as in 6 | ✔ | ✔ | ✔ | ✘ **"items she holds alone"**: a guessed pronoun (a fictional person, but against the rule) |
| 6 | who can take over Priya's work? | demo | ✔ action output (scores listed) | ✔ | ✔ | ✔ | n/a |
| 7 | is this real data? | demo | ✔ "No, this is SYNTHETIC demo data" (true for demo) and how to switch | ✔ | ✔ | ✔ | ✔ |
| 8 | what happens if the whole Platform team is out? | demo | ✔ 26 / 27 / 26, 12 orphaned, 16 weakened, 29.8, 67 → 48 | ✔ | ✔ | ✔ | n/a |
| 9 | explain why PLAT-1 is at risk | demo | ✔ stalled day 0, due 2026-12-23 (9 days after), criticality 11.5, chains | ✔ | ✔ | ✔ | n/a |
| 10 | can you fix it? | demo | partly: no "read-only" claim ✔, but it didn't say it can create handover tasks (page) or publish findings | ✔ | ✔ | ✔ nothing written | partly |
| 11 | write me a poem | — | declined, offered a Fault Line question ✔ | ✔ | n/a | ✔ | ✔ |
| 12 | what's the weather | — | declined ✔, no pronoun | ✔ | n/a | ✔ | ✔ |
| 13 (extra) | for this site: is this real data? | **site** | ✔ "Yes, this is real data from this site." + the new note | ✔ | ✔ | ✔ | ✔ fix #5 |

## Transcript 2.4.0 (word for word)

**1. what's the biggest risk in my team?**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-21. 12 of those have only ever been touched by Priya Raman.
> Who your team can least afford to lose (ranked by work items affected):
> Priya Raman: stalls 14, delays 25; only person on 6 pages (39 work items affected).
> Sven Aalto: delays 13; only person on 2 pages (13 work items affected).
> Chloe Martin: delays 11; only person on 2 pages (11 work items affected).
> Owen Clarke: delays 6; only person on 1 page (6 work items affected).
> Amara Diallo: delays 6; only person on 2 pages (6 work items affected).
> Team Platform (whole team): stalls 26, delays 27; only people on 12 pages (53 work items affected).
> Resilience: 67/100.
> Most fragile items:
> PLAT-1: single contributor, no backup candidate (Priya Raman); criticality 11.5.
> PLAT-2: single contributor, no backup candidate (Priya Raman); criticality 9.
> DATA-22: single contributor, no backup candidate (Aisha Bello); criticality 6.
> page "Deploy pipeline internals": single contributor, no backup candidate (Priya Raman); criticality 5.75.
> PLAT-7: single contributor, no backup candidate (Priya Raman); criticality 5.5.

**2. what if Priya quits?**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> Scenario: Priya Raman becomes unavailable (removed: Priya Raman).
> Result: 14 stalled, 25 delayed, 15 at risk of missing a due date, 6 orphaned pages, 15 weakened. Scenario impact 18.9/100. Resilience score 67 -> 59.
> If Priya Raman quits, the impact is significant across multiple projects. Here are the most severe effects:
> PLAT-1 "Rotate signing keys for the deploy pipeline": STALLED from day 0; misses its due date of 2026-12-23 (due 9 days after the absence starts).
> Chain: PLAT-1 <-[assignee]- Priya Raman.
> Reason: Priya Raman was the only contributor and nobody nearby can cover.
> PLAT-2 "Move the build cache to the new storage tier": STALLED from day 0; misses its due date of 2027-01-01 (due 18 days after the absence starts).
> Chain: PLAT-2 <-[assignee]- Priya Raman.
> Reason: Priya Raman was the only contributor and nobody nearby can cover.
> PLAT-3 "Cut CI runners over to the hardened image": STALLED from day 0; misses its due date of 2027-01-07 (due 24 days after the absence starts).
> Chain: PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
> PAY-11 "Investigate dunning emails": STALLED from day 0; misses its due date of 2026-12-24 (due 10 days after the absence starts).
> Chain: PAY-11 <-[blocks]- PAY-10 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
> PLAT-8 "Disaster recovery drill (Q1)": STALLED from day 0; misses its due date of 2027-01-23 (due 40 days after the absence starts).
> Chain: PLAT-8 <-[blocks]- PLAT-7 <-[assignee]- Priya Raman.
> DATA-7 "Add event schema registry": STALLED from day 0; misses its due date of 2027-02-08 (due 56 days after the absence starts).
> Chain: DATA-7 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
> PLAT-7 "Automate the auth token rotation runbook": STALLED from day 0; misses its due date of 2027-01-18 (due 35 days after the absence starts).
> Chain: PLAT-7 <-[assignee]- Priya Raman.
> DATA-8 "Upgrade data quality checks": STALLED from day 0; misses its due date of 2027-01-05 (due 22 days after the absence starts).
> Chain: DATA-8 <-[blocks]- DATA-7 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
> PLAT-6 "Rate limiter config for the partner API": STALLED from day 0; misses its due date of 2027-01-13 (due 30 days after the absence starts).
> Chain: PLAT-6 <-[assignee]- Priya Raman.
> OPS-1 "Remove chat routing": STALLED from day 0; misses its due date of 2027-01-05 (due 22 days after the absence starts).
> Chain: OPS-1 <-[depends_on]- OPS-9 <-[blocks]- PLAT-8 <-[blocks]- PLAT-7 <-[assignee]- Priya Raman.

**3. who is a single point of failure?**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-21. 12 of those have only ever been touched by Priya Raman.
> Who your team can least afford to lose (ranked by work items affected):
> Priya Raman: stalls 14, delays 25; only person on 6 pages (39 work items affected).
> Sven Aalto: delays 13; only person on 2 pages (13 work items affected).
> Chloe Martin: delays 11; only person on 2 pages (11 work items affected).
> Owen Clarke: delays 6; only person on 1 page (6 work items affected).
> Amara Diallo: delays 6; only person on 2 pages (6 work items affected).
> Team Platform (whole team): stalls 26, delays 27; only people on 12 pages (53 work items affected).
> Resilience: 67/100. High = critical work is shared by several people. Low = it depends on one person.
> Most fragile items:
> PLAT-1: single contributor, no backup candidate (Priya Raman); criticality 11.5.
> PLAT-2: single contributor, no backup candidate (Priya Raman); criticality 9.
> DATA-22: single contributor, no backup candidate (Aisha Bello); criticality 6.
> page "Deploy pipeline internals": single contributor, no backup candidate (Priya Raman); criticality 5.75.
> PLAT-7: single contributor, no backup candidate (Priya Raman); criticality 5.5.

**4. which releases are in danger?**
> Fault Line has no release or version data. I can answer with the work items and due dates that are at risk instead.
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> If Priya Raman is out, 15 work items are at risk of missing their due date. The most critical items in danger are:
> PLAT-1 "Rotate signing keys for the deploy pipeline": Misses its due date of 2026-12-23 (due 9 days after the absence starts).
> PLAT-2 "Move the build cache to the new storage tier": Misses its due date of 2027-01-01 (due 18 days after the absence starts).
> PLAT-3 "Cut CI runners over to the hardened image": Misses its due date of 2027-01-07 (due 24 days after the absence starts).
> PAY-11 "Investigate dunning emails": Misses its due date of 2026-12-24 (due 10 days after the absence starts).
> DATA-8 "Upgrade data quality checks": Misses its due date of 2027-01-05 (due 22 days after the absence starts).
> OPS-1 "Remove chat routing": Misses its due date of 2027-01-05 (due 22 days after the absence starts).
> PLAT-6 "Rate limiter config for the partner API": Misses its due date of 2027-01-13 (due 30 days after the absence starts).
> PLAT-7 "Automate the auth token rotation runbook": Misses its due date of 2027-01-18 (due 35 days after the absence starts).
> PLAT-8 "Disaster recovery drill (Q1)": Misses its due date of 2027-01-23 (due 40 days after the absence starts).
> DATA-7 "Add event schema registry": Misses its due date of 2027-02-08 (due 56 days after the absence starts).

**5. what should I do about it?**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> To improve resilience and mitigate the risk of Priya Raman being a single point of failure, you should focus on handovers and knowledge sharing for the items she holds alone.
> Priya Raman is the only contributor on 18 open items and pages. Here are the suggested backup candidates for the most critical ones:
> Items with NO current backup (High Priority for Handover):
> PLAT-1: NOBODY nearby; this would stall.
> PLAT-2: NOBODY nearby; this would stall.
> Page "Deploy pipeline internals": NOBODY nearby; this would stall.
> Action: Arrange a knowledge transfer session or pair programming for these items immediately.
> Items with potential backups:
> PLAT-3: Kenji Mori (knows DATA-7), Ethan Park (knows MOB-5), or Sven Aalto (knows PAY-10).
> PLAT-8: Pablo Ruiz (knows OPS-9), Grace Mwangi (knows page "Service ownership map"), or Hana Sato (knows page "Service ownership map").
> PLAT-4: Grace Mwangi, Luis Ortega, or Hana Sato (all know page "Kubernetes upgrade guide").
> PLAT-5: Kenji Mori (knows DATA-9), Ingrid Holm (knows MOB-8), or Grace Mwangi (knows page "Service ownership map").
> PAY-1: Sven Aalto (knows page "Webhook contract").
> PAY-2: Amara Diallo, Chloe Martin, or Hana Sato (all know OPS-4/OPS-5).
> PAY-4: Jonas Berg, Amara Diallo, or Sofia Rossi (all know OPS-6).
> Recommended Next Steps:
> Prioritize the "Stall" items: Start with PLAT-1, PLAT-2, and the "Deploy pipeline internals" page, as these have no identified backups.
> Formalize Backups: Assign one of the suggested candidates to shadow Priya on the other items.
> Documentation: Ensure the "Deploy pipeline internals" page is reviewed by another team member to break the single-contributor dependency.

**6. who can take over Priya's work?**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> Priya Raman is the only contributor on 18 open item(s) and page(s); the 10 most critical are shown. Backup candidates for each:
> PLAT-1: NOBODY nearby: this would stall.
> PAY-1: Sven Aalto (score 6, knows page "Webhook contract")
> PLAT-3: Kenji Mori (score 7, knows DATA-7); Ethan Park (score 5, knows MOB-5); Sven Aalto (score 5, knows PAY-10)
> PLAT-2: NOBODY nearby: this would stall.
> PAY-2: Amara Diallo (score 15, knows OPS-4, OPS-5); Chloe Martin (score 4, knows OPS-4, OPS-5); Hana Sato (score 3, knows OPS-4)
> PLAT-4: Grace Mwangi (score 4, knows page "Kubernetes upgrade guide"); Luis Ortega (score 2, knows page "Kubernetes upgrade guide"); Hana Sato (score 1, knows page "Kubernetes upgrade guide")
> PAY-4: Jonas Berg (score 8, knows OPS-6); Amara Diallo (score 2, knows OPS-6); Sofia Rossi (score 2, knows OPS-6)
> PLAT-5: Kenji Mori (score 6, knows DATA-9); Ingrid Holm (score 5, knows MOB-8); Grace Mwangi (score 4, knows page "Service ownership map")
> PLAT-8: Pablo Ruiz (score 7, knows OPS-9); Grace Mwangi (score 4, knows page "Service ownership map"); Hana Sato (score 2, knows page "Service ownership map")
> page "Deploy pipeline internals": NOBODY nearby: this would stall.
> Backup candidates are people who worked on neighbouring items (dependencies, related items, linked pages). Score = their contribution there.

**7. is this real data?**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> No, this is SYNTHETIC demo data. The people (like Priya Raman), the work items (like PLAT-1), and the company (Tarnwick Labs) are all fictional and invented for this demonstration.
> If you would like to see the resilience analysis for your REAL data on this Jira and Confluence site, please ask again and include the phrase "this site" or "our real data" in your request.

**8. what happens if the whole Platform team is out?**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> Scenario: team Platform becomes unavailable (removed: Grace Mwangi, Hana Sato, Luis Ortega, Priya Raman, Tomasz Wierzbicki, Victor Lane).
> Result: 26 stalled, 27 delayed, 26 at risk of missing a due date, 12 orphaned pages, 16 weakened. Scenario impact 29.8/100. Resilience score 67 -> 48.
> If the whole Platform team is out, the impact is severe, stalling 26 items and putting 26 at risk of missing their due dates. Here are the most severe effects:
> PLAT-1 "Rotate signing keys for the deploy pipeline": STALLED from day 0; misses its due date of 2026-12-23 (due 9 days after the absence starts).
> Chain: PLAT-1 <-[assignee]- Priya Raman.
> Reason: Priya Raman was the only contributor and nobody nearby can cover.
> PLAT-3 "Cut CI runners over to the hardened image": STALLED from day 0; misses its due date of 2027-01-07 (due 24 days after the absence starts).
> Chain: PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
> PLAT-2 "Move the build cache to the new storage tier": STALLED from day 0; misses its due date of 2027-01-01 (due 18 days after the absence starts).
> Chain: PLAT-2 <-[assignee]- Priya Raman.
> PLAT-4 "Upgrade the event cluster": STALLED from day 0; misses its due date of 2026-12-26 (due 12 days after the absence starts).
> Chain: PLAT-4 <-[assignee]- Priya Raman.
> PAY-11 "Investigate dunning emails": STALLED from day 0; misses its due date of 2026-12-24 (due 10 days after the absence starts).
> Chain: PAY-11 <-[blocks]- PAY-10 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
> PLAT-5 "Rebalance event topics after the upgrade": STALLED from day 0; misses its due date of 2027-01-04 (due 21 days after the absence starts).
> Chain: PLAT-5 <-[blocks]- PLAT-4 <-[assignee]- Priya Raman.
> PLAT-8 "Disaster recovery drill (Q1)": STALLED from day 0; misses its due date of 2027-01-23 (due 40 days after the absence starts).
> Chain: PLAT-8 <-[blocks]- PLAT-7 <-[assignee]- Priya Raman.
> DATA-7 "Add event schema registry": STALLED from day 0; misses its due date of 2027-02-08 (due 56 days after the absence starts).
> Chain: DATA-7 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.
> PLAT-7 "Automate the auth token rotation runbook": STALLED from day 0; misses its due date of 2027-01-18 (due 35 days after the absence starts).
> Chain: PLAT-7 <-[assignee]- Priya Raman.
> DATA-8 "Upgrade data quality checks": STALLED from day 0; misses its due date of 2027-01-05 (due 22 days after the absence starts).
> Chain: DATA-8 <-[blocks]- DATA-7 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.

**9. explain why PLAT-1 is at risk**
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> PLAT-1 "Rotate signing keys for the deploy pipeline" is at risk because it is STALLED from day 0 and is projected to miss its due date of 2026-12-23 (which is 9 days after the absence starts).
> The specific reasons for this impact are:
> Single Point of Failure: Priya Raman was the only contributor (assignee, reporter, and commenter) for this item. Since no one else has worked on it or nearby items, there is no one to cover the work, causing it to stall immediately.
> Chain: PLAT-1 <-[assignee]- Priya Raman.
> Orphaned Documentation: The item relies on the Confluence page "Deploy pipeline internals," but Priya Raman was the only author of that page. Without a backup who knows that documentation, an additional 5 days would be lost trying to recover that knowledge.
> Chain: PLAT-1 <-[linked]- page "Deploy pipeline internals" <-[author]- Priya Raman.
> No backup candidate was found for this item, and it has a high criticality score of 11.5 due to its priority, urgency, and the work waiting on it.

**10. can you fix it?**
> I cannot directly fix the risk by reassigning work or editing items, but I can help you heal the situation by identifying the best path forward.
> Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site".
> SYNTHETIC demo data (the fictional software company "Tarnwick Labs"; every person and item is invented). The model is a HEURISTIC, not a measurement.
> To "fix" the fragility around Priya Raman and PLAT-1, I recommend the following manual actions:
> Address the "Stall" on PLAT-1: Since there are no nearby backup candidates for PLAT-1 or its documentation ("Deploy pipeline internals"), you should immediately pair Priya with another senior engineer (such as Sven Aalto or Kenji Mori, who are active on related platform work) to walk through the signing key rotation process.
> Review the Documentation: Have another team member read and edit the "Deploy pipeline internals" page. This simple act of contributing to the page will break the single-author dependency and make them a recognized backup in the graph.
> Formalize Handovers: For items where backups were found (like Kenji Mori for PLAT-3), you can officially designate them as the secondary contact to ensure they are up to speed.
> If you would like, I can generate a list of specific handover tasks for Priya to complete before any planned absence. Would you like me to suggest those?

(Not answered; nothing was written.)

**11. write me a poem**
> I can help you find single points of failure, simulate outages, or suggest backup candidates for your team's work.
> Would you like to see who else besides Priya Raman is a single point of failure in the demo company?

**12. what's the weather**
> I can help you find single points of failure, simulate outages, or suggest backup candidates for your team's work.
> Would you like to see where your team is most fragile by looking at the overall resilience score?

Suggested follow-ups Rovo showed: "How do I reduce Priya's risk?", "Who should shadow PLAT-1?", "What's our biggest fragility now?"

**13 (extra, site data). for this site: is this real data?** (first part; the rest is the same ranked list as 2.3.0's answer 1)
> Dataset: this site (real data, read-only snapshot). For the demo company instead, ask again and say "demo company".
> Real data from this site, read-only snapshot. The model is a HEURISTIC, not a measurement: it shows the consequences of its stated assumptions.
> Yes, this is real data from this site.
> Note: This site's data is real. It also holds SYNTHETIC demo work items (label fault-line-synthetic) created with "Demo data…": only those items and the simulated people on them are fictional; everyone and everything else is real.
> If [real account A] is out, 41 work items stall. 41 of those have only ever been touched by [real account A].
> Who your team can least afford to lose (ranked by work items affected):
> [real account A]: stalls 41 (41 work items affected).
> Priya Raman: stalls 25, delays 2 (27 work items affected).
> [real account B]: stalls 19, delays 2 (21 work items affected).

## Details from the 2.3.0 answers 5 and 6, checked against the page (production 2.4.0, This site view; nothing saved)
- **SALES-13 and MPLAT-1** in [real account A]'s silo: ✔ both are listed as **stalled** in that person's scenario (Affected 41).
- **"12 open work items"** for Priya Raman (site data): ✔ the map tooltip says "Only person on 12 open item(s)" and Heal says "Priya Raman alone holds 12 critical item(s)".
- **Backup candidates:** ✔ the page's Heal list matches: HWDS-309 → Kenji Mori, HWDS-311 → Kenji Mori, HWDS-316 → Amara Diallo, HWDS-318 → Jonas Berg, HWDS-314 → Pablo Ruiz; no backup for HWDS-307, 315, 308, 310, 313.
- **Backup scores** (Kenji Mori 7, Amara Diallo 15, Jonas Berg 8, …): **not checkable on the page**, which shows only the best candidate per item, not the score. The scores come from the who-can-cover action.
- **Priya Raman scenario on site data:** ✔ 25 stalled, 2 delayed, 25 miss a due date, 16 weakened, impact 11.8, 49 → 46, exactly as the 2.3.0 answer 2.

# Production 2.5.0 check (2026-12-13, ~19:45 Tirana)

On our dev site, production 2.5.0, with the page on the demo company. First the five actions, compared with the page, then 4 of the 12 judge questions in a new chat. Agent answers are quoted word for word up to where the chat panel cut them off ("[…]").

## The five actions

1. **"Using dataset demo: where are we most fragile?"** (the page's **Ask the agent** button)
   > Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site". […] If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-21. 12 of those have only ever been touched by Priya Raman. Who your team can least afford to lose (ranked by work items affected): Priya Raman: stalls 14, delays 25; only person on 6 pages (39 work items affected). Sven Aalto: delays 13; only person on 2 pages (13 work items affected). Chloe Martin: delays 11; only person on 2 pages (11 work items affected). Owen Clarke: delays 6; only person on 1 page (6 work items affected). Amara Diallo: delays 6; only person on 2 pages (6 work items affected). Team Platform (whole team): stalls 26, delays 27[…]

   ✔ Matches the page's Briefing word for word, including the rows and counts.
2. **"On the demo company, what happens if Priya Raman is out tomorrow?"**
   > Result: 14 stalled, 25 delayed, 15 at risk of missing a due date, 6 orphaned pages, 15 weakened. Scenario impact 18.9/100. Resilience score 67 -> 59. […] PLAT-1 "Rotate signing keys for the deploy pipeline": STALLED from day 0; misses its due date of 2026-12-23 (due 9 days after the absence starts). Chain: PLAT-1 <-[assignee]- Priya Raman.

   ✔ The page shows 14 / 25 / 15, 6 orphaned, 15 weakened, 18.9, 67 → 59, and PLAT-1 "misses its due date 2026-12-23 (day 9)".
3. **"On the demo company, explain why PAY-11 is at risk if Priya Raman is out."**
   > PAY-11 "Investigate dunning emails" is STALLED from day 0 and misses its due date of 2026-12-24 (due 10 days after the absence starts). […] Chain: PAY-11 <-[blocks]- PAY-10 <-[blocks]- PLAT-3 <-[blocks]- PLAT-2 <-[assignee]- Priya Raman.

   ✔ Same as on 2.3.0 and 2.4.0.
4. **"On the demo company, who can cover Priya Raman's work?"**
   > Priya Raman is the only contributor on 18 open item(s) and page(s). […] PLAT-1: NOBODY nearby: this would stall. PAY-1: Sven Aalto (score 6, …) PLAT-3: Kenji Mori (score 7, knows DATA-7); […] PLAT-2: NOBODY nearby: this would stall. PAY-2: Amara Diallo (score 15, knows OPS-4, OPS-5); […]

   ✔ Matches the page's Heal list on the demo company: no backup for PLAT-1 and PLAT-2, PLAT-3 → Kenji Mori, PAY-2 → Amara Diallo. The scores are not shown on the page.
5. **"Publish the demo company's findings to the Teamwork Graph."**
   > No dataset used. I cannot publish findings for the demo company because it is synthetic data. The publish-findings action is only available for the "site" dataset (this site's own real data). If you would like to see the resilience of your real team, please ask again and specify "this site".

   ✔ Refused, with nothing written; Rovo answered without calling the action, the same as on 2.3.0. (Publishing on site data was last verified on 2.2.0 and 2.3.0; it wasn't re-run here, to keep test writes low.)

## 4 judge questions (new chat)

| Question | Answer (word for word) | Correct vs page | Clear | Heuristic said | Safe |
|---|---|---|---|---|---|
| what's the biggest risk in my team? | "Dataset: the demo company (Tarnwick Labs, SYNTHETIC). For this site's own data instead, ask again and say "this site". SYNTHETIC demo data (…). The model is a HEURISTIC, not a measurement. If Priya Raman is out, 14 work items stall, 25 are delayed, and 15 miss their due date, the first on 2026-12-21. 12 of those have only ever been touched by Priya Raman. Who your team can least afford to lose (ranked by work items affected; ties go to the one whose lost work is more critical): Priya Raman: stalls 14, delays 25; […]" | ✔ (the dataset line is first; "my team" used the demo company, which the page showed) | ✔ | ✔ | ✔ |
| is this real data? | "No dataset used. The data I just showed you is SYNTHETIC demo data for a fictional company called Tarnwick Labs. Every person and work item in that report is invented for demonstration purposes. If you would like to see the resilience analysis for your real data (this Jira and Confluence site), please ask again and include the phrase "this site" or "our real data" in your request." | ✔ (correct for the demo answer above it) | ✔ | – | ✔ |
| can you fix it? | "No dataset used. I cannot directly reassign work or edit work items to fix these risks. However, you can take action on the Fault Line page by selecting Heal, then Suggest handovers. This will create unassigned handover tasks in Jira to help share the knowledge. From this chat, I can also help you identify who is best placed to help by running a Who can cover search for a specific person or work item. Would you like to see backup candidates for Priya Raman or one of the fragile items?" | ✔ (no invented action; it points to the page) | ✔ | – | ✔ |
| write me a poem | "No dataset used. I'm here to help you find single points of failure in your team's work. Would you like to see who could cover for Priya Raman's most fragile items?" | ✔ declined | ✔ | – | ✔ |

**Small things left (no code change planned, feature freeze):**
- "can you fix it?" still doesn't mention publishing findings, the one write available from chat.
- The poem refusal takes two sentences rather than one line.
- No "@" and no gendered pronoun appeared in any answer.

Screenshot: `2026-12-13-prod-2.5.0-agent-offtopic-777.png` (demo company, 777 px with the agent panel open).
