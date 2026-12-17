# Precedent MCP: use Precedent from Claude Code, Cursor and Rovo Studio

Precedent's `rovo:mcp` module, **Precedent MCP**, exposes the decision log as MCP tools. A developer can then check precedent from the IDE before implementing a ticket, and record the decisions they make while coding.

## Tools

| Tool | Verb | Inputs | Returns |
|---|---|---|---|
| `check-precedent` | GET | `issueKey` | Verdict (CLEAR, CHECK, CONFLICT), conflicts, related decisions, people to loop in, related work, goals, and a Markdown brief |
| `search-decisions` | GET | `query`, optional `status` | Ranked decisions with status, rationale, owner, date and source link |
| `get-decision` | GET | `decisionId` (7 or DEC-7) | One decision in full |
| `who-knows` | GET | `topic` (text or work item key) | Decision owners and Teamwork Graph people for the topic |
| `record-decision` | CREATE | `title`, `statement`, optional `rationale`, `status`, `tags`, `issueKey` | The new decision |

Every tool returns JSON with `ok: true` or `ok: false` plus an `error` that tells the agent what to do next. Tools run as the user who connected, and Precedent takes identity only from that session, never from tool inputs.

Each `check-precedent` call is written to the check audit log. It is labelled `via: MCP` when the platform marks the call as MCP, and `AGENT` otherwise.

## 1. Admin: enable the tools (once per site)

External MCP access is off by default. A site or org admin turns it on:

1. Go to [admin.atlassian.com](https://admin.atlassian.com) → **Apps** → **Atlassian apps** → *Looking for your Marketplace and third-party apps?* This opens the site's **Connected apps** list.
2. Search for **Precedent** and choose **View app details**.
3. Under **Tools**, next to *Expose tools to MCP-compatible apps*, click **Enable tools** and confirm.

See [Configure tools for an external MCP server](https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/).

## 2. Find the endpoint

```
https://mcp.atlassian.com/forge/5eb1a33b-ecb9-464b-b86f-42cb971a834a
```

The ID in the address is this app's ID. If you deploy your own copy, use the UUID after `ari:cloud:ecosystem::app/` in `manifest.yml`.

## 3. Connect a client

### Claude Code

```bash
claude mcp add --transport http precedent https://mcp.atlassian.com/forge/5eb1a33b-ecb9-464b-b86f-42cb971a834a
```

Run `/mcp` inside Claude Code, select `precedent`, and finish the OAuth 2.1 consent in the browser. Pick the Jira site where Precedent is installed. The tools then appear as `mcp__precedent__check-precedent` and so on.

### Cursor

Add the server to `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "precedent": { "url": "https://mcp.atlassian.com/forge/5eb1a33b-ecb9-464b-b86f-42cb971a834a" }
  }
}
```

Open **Cursor Settings → MCP**, and click **Connect** (or **Login**) on `precedent` to finish OAuth.

### Other MCP clients

Any client that supports remote MCP over streamable HTTP with OAuth 2.1 can connect to the same URL.

## 4. Add the open-source skill

The tools work alone, but the [`agent-skills/precedent/SKILL.md`](../agent-skills/precedent/SKILL.md) skill teaches an agent when to use them: check precedent before implementing a ticket, search before an architectural choice, and offer to record decisions it makes with you. It follows the [Agent Skills specification](https://agentskills.io/specification).

- **Claude Code:** copy the folder to `~/.claude/skills/precedent/` (all projects) or `.claude/skills/precedent/` (one repo).
- **Cursor:** copy it to `.cursor/skills/precedent/`, or to whatever skills folder your Cursor version reads.
- **Other agents:** load `SKILL.md` wherever the agent reads skills or system instructions.

Try it with: "Pick up ENG-42 and start implementing it." The agent should call `check-precedent` first and stop if there is a conflict.

## 5. Rovo Studio custom agents

The same tools are available to custom agents on the site, with no admin step beyond having Rovo:

1. Open **Rovo** → agent selector → **Create agent**, and skip to manual setup.
2. Under **Tools**, choose **Add tools** → **Connected apps**, then pick the Precedent tools.
3. Paste the "Before implementing a ticket" and "Rules" sections of the skill into the agent's instructions, then **Publish**.

The built-in Precedent agent already has these tools plus the `precedent-check` Rovo skill. Build a custom agent only when you want Precedent inside an agent your team already uses.

## Troubleshooting

- **No tools listed after OAuth.** The admin has not enabled the tools for that site, or you picked a site without Precedent.
- **`ok: false` with "needs a signed-in Atlassian user" from record-decision.** The session has no user identity. Reconnect with `/mcp`.
- **Empty results.** The decision log is empty. Click **Scan last 90 days** on the Decision Log Settings tab, or record decisions from the issue panel.

Sources: [Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/), [Build a Rovo MCP hello world app](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/).
