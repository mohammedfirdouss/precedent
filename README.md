# Precedent

**Decision memory for Jira teams: check precedent before you build.**

Teams keep re-arguing decisions they already made. The reasons sit in old comments and in people's heads, so new teammates and AI agents can't see them. Precedent keeps a decision log inside Jira and checks every work item against it. It shows what was already decided, flags work that contradicts an earlier decision, and names the people to loop in before anyone writes code.

Built on Atlassian Forge for Codegeist 2026, in the **Apps for Software Teams** category.

## What it does

| Surface | What you get |
|---|---|
| **Issue panel** (every work item) | A verdict of Clear, Check or Conflict, conflicting decisions with the reason, ranked related decisions, people to loop in, related work and goals from the Teamwork Graph, plus **Record decision** and **Ask Precedent** |
| **Decision Log** (Jira app page) | Search and filters, an Insights view (status mix, decisions per month, conflicts caught), an **Inbox** of decisions found automatically in Jira comments, and Settings |
| **Rovo agent "Precedent"** | Ask "has anything been decided about this?" in Rovo Chat. It answers with cited decisions (`DEC-7`), conflicts first |
| **Rovo skill `precedent-check`** | A reusable "check before you build" procedure that any Rovo agent can use |
| **MCP server** (`rovo:mcp`) | The same tools in Claude Code, Cursor or Rovo Studio: `check-precedent`, `search-decisions`, `get-decision`, `who-knows`, `record-decision` |
| **Assign to Precedent** | A Jira automation rule that posts a context brief as a comment when work is assigned or starts. See [docs/automation.md](docs/automation.md) |
| **Teamwork Graph** | **Reads** blockers, links, parents and children, goals, and people and their teams. **Writes** every decision into the graph as a document linked to its work items, so Rovo Search and Chat can find it |

## How it works

- **Ledger.** Forge SQL holds decisions (Decided, Rejected, Superseded, Proposed), suggestions and an audit of checks.
- **Ranking.** BM25 with field weights, tag and linked-issue boosts and recency decay. Superseded decisions are down-weighted.
- **Conflict detection.** Explainable rules: a rejected approach being proposed again, a rival choice to a decided standard, a prohibition, or undoing a requirement. Each conflict says *why* it fired.
- **Harvesting.** A comment trigger spots decision language ("we decided…", "rejected because…") and queues a suggestion for a human to confirm. It is built for precision: questions and proposals don't fire.
- **No paid LLM calls.** Rovo does the reasoning; Precedent supplies the context. The app is eligible for **Runs on Atlassian**.

## Try it

1. Install the app with the installation link, then open **Apps → Decision Log → Load demo data**. This loads 19 decisions for a fictional billing team, "Northwind Pay".
2. Create a work item such as *"Add SAML SSO for enterprise customers"* and open the **Precedent** panel. It flags the conflict with the decision to use OIDC, not SAML.
3. Click **Ask Precedent** to get the same check in Rovo Chat.
4. Optional, needs an admin:
   - **Teamwork Graph sync:** admin.atlassian.com → Connectors → Add connector → "Precedent decisions" → name it → **Connect**.
   - **MCP for external clients:** Apps → Connected apps → Precedent → View app details → Tools → **Enable tools**. See [docs/mcp.md](docs/mcp.md).

## Develop

```bash
npm install
npm test               # 105 tests: ranking, extractor precision/recall, services, actions, TWG mappers
npm run typecheck
forge deploy -e development && forge install --site <site>.atlassian.net --product jira
```

Docs: [design](docs/design.md) · [Teamwork Graph](docs/teamwork-graph.md) · [MCP](docs/mcp.md) · [automation](docs/automation.md) · [open-source agent skill](agent-skills/precedent/SKILL.md)

## License

MIT
