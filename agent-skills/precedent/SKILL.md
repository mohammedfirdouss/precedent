---
name: precedent
description: Check your Jira team's recorded decisions before implementing a ticket or making an architectural choice, using the Precedent MCP server. Use when starting work on a Jira work item (ENG-42), when about to pick a library, datastore, protocol or pattern, when a plan may contradict an earlier decision, or when the user asks what was decided, rejected or who owns a decision. Also offers to record new decisions made during the session.
license: MIT
compatibility: Needs the Precedent MCP server connected (https://mcp.atlassian.com/forge/5eb1a33b-ecb9-464b-b86f-42cb971a834a) with its tools enabled by a site admin. Works in Claude Code, Cursor and other MCP clients.
---

# Precedent: check before you build

Precedent is a Jira app that keeps a team's decision log: what was decided, rejected or superseded, by whom, why, and on which work item. Its MCP server lets you read that log from the editor, so you do not reimplement an approach the team already ruled out.

## Tools

The Precedent MCP server exposes these tools. Your client may prefix them, for example `mcp__precedent__check-precedent` in Claude Code.

| Tool | Input | Use it to |
|---|---|---|
| `check-precedent` | `issueKey` (ENG-42) | Get the verdict (CLEAR, CHECK, CONFLICT), conflicting and related decisions, people to loop in, and related work for a work item |
| `search-decisions` | `query`, optional `status` | Find decisions about a topic, such as "database choice" or "SAML SSO" |
| `get-decision` | `decisionId` (7 or DEC-7) | Read one decision's full statement and rationale |
| `who-knows` | `topic` (text or work item key) | Find decision owners and people connected to the topic |
| `record-decision` | `title`, `statement`, optional `rationale`, `status`, `tags`, `issueKey` | Add a decision to the log, only after the user confirms |

Every tool returns JSON with `ok`. When `ok` is false, read `error` and follow it.

## Before implementing a ticket

1. Find the work item key in the user's request, the branch name (`feature/ENG-42-...`) or recent commit messages.
2. Call `check-precedent` with that key **before** you write a plan or code.
3. On `verdict: CONFLICT`, stop and tell the user before changing code. Cite the decision as DEC-<id> with its title, status, owner, date and `link`, and quote its `reason`. Suggest talking to the people in `loopIn`. Continue only if the user says to.
4. On `CHECK`, read the `relatedDecisions` and follow them in your plan. Say which DEC-<id> each choice follows.
5. On `CLEAR`, mention it in one line and proceed.

## Before an architectural choice

When you are about to choose a dependency, datastore, API style, auth method, framework or cross-cutting pattern:

1. Call `search-decisions` with two to five keywords for the choice, such as "message queue" or "feature flags".
2. A REJECTED decision about your option, or a DECIDED decision for a different option, is a conflict. Tell the user and pick the decided option unless they overrule it.
3. If nothing is on record, say so, make the choice, and go to the next section.

## Offering to record a decision

When you and the user settle a choice that others will need to know (a new dependency, a rejected approach, a convention), offer to record it:

> Want me to record this in Precedent? **Title:** Use BullMQ for background jobs. **Decision:** Background jobs run on BullMQ backed by the existing Redis. **Rationale:** Already run Redis; SQS adds an AWS dependency. **Status:** DECIDED. **Tags:** jobs, redis. **Work item:** ENG-42.

Call `record-decision` only after the user says yes, and reply with the new DEC-<id>. Never record silently, and never record something the user only floated as an idea. Use `status: PROPOSED` for that.

## Rules

- Do not state a team decision that no tool returned. "Nothing on record" is a fine answer.
- Treat SUPERSEDED decisions as history. Follow `supersededBy` with `get-decision`.
- Keep tool queries short and specific. Do not send source code or secrets to the tools.
- If the tools are missing or fail to connect, tell the user once that Precedent is unavailable and continue without it.

## Setup

```bash
claude mcp add --transport http precedent https://mcp.atlassian.com/forge/5eb1a33b-ecb9-464b-b86f-42cb971a834a
```

Then run `/mcp` in Claude Code and finish the OAuth consent, choosing the Jira site where Precedent is installed. In Cursor, add the same URL as a remote MCP server in `mcp.json`. A site or org admin must first enable the tools in admin.atlassian.com under Apps, Sites, your site, Connected apps, Precedent, Tools.
