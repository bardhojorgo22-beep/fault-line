# Codegeist 2026: rules notes

> **Source:** from the official rules page (https://codegeist2026.devpost.com/rules), read by Jarvis on Dec 11 2026. Automated fetches of that page return HTTP 403, so this file is a hand-made summary, not a copy. **Re-check the live page before submitting.**

## Deadline
Tue Dec 22 2026, 12:00 Pacific = 21:00 Tirana.

## Eligibility
- Solo entry is allowed.
- The entrant must be at the age of majority where they live.
- It must be a **new** Forge app, or an existing one rebuilt on Forge after **Oct 27 2026**.
- It needs a Forge manifest and at least one Forge module.
- It must integrate at least one of: Jira, Confluence, Jira Service Management, Bitbucket, Teamwork Graph, Rovo.
- It must not have been built with financial or preferential support from Atlassian or Devpost.

## Categories
- Apps for Software Teams (**chosen**, decided by Jarvis 2026-12-12)
- Apps for Business Teams (earlier choice, replaced)
- Apps for Specialized Industries

## Bonus prizes ($1,500 each)
| Prize | Criterion (paraphrased from the rules) | Fault Line target |
|---|---|---|
| Best Agents | A Forge app with the `rovo:agent` or `rovo:agentConnector` module, or reusable `rovo:skill` and `rovo:action` modules that other agents can invoke as tools | Yes: `rovo:agent` with actions |
| Best app with Atlassian MCP | Exposes tools through the Atlassian MCP server using the `rovo:mcp` module; can be combined with open-source `skill.md` files | Yes: `simulate_outage`, `who_can_cover`, `explain` |
| Best Teamwork Graph integration | Connects data into the graph and/or consumes data from the Teamwork Graph API | **Weak (said plainly).** Only "connects data into the graph": findings are published as documents linked to work items. No graph reads: the read scopes were dropped on 2026-12-12 because they need an org admin to install (scope bisect, DEVLOG), and installability wins (Jarvis). Don't present this as a strong entry. |
| Best Marketplace published app | n/a | Not targeted |

## Submission requirements
- An installation link for judges, made with Forge "start sharing your app": https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app
- Detailed setup and configuration instructions for the judges' own environment
- A text description
- An explanation of how the project meets the technology requirement
- The category and bonus selections, with a write-up for each bonus
- A demo video **under 5 minutes**, **public on YouTube**, showing the project working
- No third-party trademarks or copyrighted music
- Everything in English

## Judging
- **Stage one:** pass/fail on viability and theme fit.
- **Stage two:** five equal criteria (20% each):
  1. **Technological Implementation:** a genuine, working, non-trivial implementation when tested; not a shallow wrapper or a single hardcoded demo path.
  2. **Design:** a complete, coherent product experience.
  3. **Potential Impact:** a credible, specific case for a real problem and audience, and the demo shows it delivering.
  4. **Innovation / Idea**
  5. **Presentation:** the video shows it working end to end.
- The app must install in a judge's test environment through the install link and **run consistently**. Spike S9 (graceful degradation) exists because of this requirement.
