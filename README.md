# Fault Line

Chaos engineering for teams. Fault Line reads who works on what in Jira and Confluence, finds fragile spots (work and knowledge held by a single person), and simulates "what if this person, team or vendor disappears?" as a cascade through the work graph. Every affected item comes with a chain of reasons you can follow.

Built on [Atlassian Forge](https://developer.atlassian.com/platform/forge/) for Codegeist 2026.

> **Status: setup and spikes.** There is no working app yet. This README only lists steps that have been verified, and it is updated whenever they change.

> **Honesty note:** The cascade model is a heuristic, not a measurement. All demo data ("Northwind") is synthetic and labeled that way in the app.

## Prerequisites (verified on WSL Ubuntu 26.04)

- Node.js 22.x or 24.x (we use 24.22.3 through nvm)
- Forge CLI: `npm install -g @forge/cli` (no sudo; verified with 16.1.0)
- An Atlassian account and an API token for `forge login`. Keep the token in an environment variable, never in this repo.

## Build and install

To be written once the app scaffold exists.

## License

MIT, see [LICENSE](LICENSE).
