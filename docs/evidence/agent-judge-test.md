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
