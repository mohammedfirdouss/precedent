<p align="center"><img src="docs/images/banner.png" alt="Precedent: see what your team already decided, before you start building" width="100%"></p>

# Precedent

**A Jira app that tells you what your team already decided before you start building.**

[Watch the 2-minute demo](https://youtu.be/0XRcFLCb6YU) · [Install it on your Jira site](https://developer.atlassian.com/console/install/5eb1a33b-ecb9-464b-b86f-42cb971a834a?signature=AYABeEWPGqtDjS3CqGZDUmmqaJsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB8kXsAYx5VLAEzKS1Zp4zIQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLNU5IQ0z1ViNtkpRgIBEIA7sMmJyrL1nUSarmqXJdyuP8tka%2Fdyq5W1lE7dF1aBlsGKQg%2FtF2KF%2B%2BV8OBkC%2F3qyAtL9M9pGj0W5%2Bj4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE4J2EYGksMdVzlOURItXNDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMlkMKrIj9nl3%2FWPNZAgEQgDtD2po5mIcIOGBr6db4nlUsAywmgUKG1r84OmU573A0YS8mYO0LoYEXeIO6SYR9jUf4bCnjcZ41KiaRdgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEATg2hLW2CK4%2BDH%2FUUxv2oAkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwLQB4i2E8nUjlDbNgCARCAO6ntoAL19CGVvAMY56n05HIu%2B8%2B%2Fa3B%2BIqvP228Df3rpmODASQ%2Fzkau8vscJuMpOnc6dd2u1T25Cl3W5AgAAAAAMAAAQAAAAAAAAAAAAAAAAANjunPi6tqF2nfbWknsq5vj%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ1xmKIkmVCzui%2BxQ9TqMn7KrgDTWnhaV0lFuRCUYjZn0ZUcexdjtmHvMUQkC3au5BTWKld0zQfBTLnBWkPBqFtE%2FQ%3D&product=jira)

<p align="center"><img src="docs/images/panel-conflicts.png" alt="Precedent panel on a Jira work item, flagging conflicts with two earlier decisions" width="640"></p>

## The problem

Teams make decisions all the time, such as "we use OIDC for single sign-on, not SAML" or "we won't offer GraphQL". Those decisions end up in old comments and in people's heads. Months later, someone opens a ticket that goes against one of them, and nobody notices until the work is half done. New team members and AI coding tools have no way to find the decision either.

## What Precedent does

Precedent keeps a list of your team's decisions inside Jira. Each decision records what was decided, why, who owns it and which ticket it came from. When you open a Jira work item, Precedent compares it with that list and tells you:

- whether the work **goes against** an earlier decision, and which rule it breaks
- which earlier decisions are **related**, best match first
- **who to talk to**: the owners of those decisions and the people working on linked tickets

<p align="center"><img src="docs/images/panel-related.png" alt="Related decisions with the words they matched on, and the people to talk to" width="640"></p>

Precedent is built on Atlassian Forge for Codegeist 2026, in the **Apps for Software Teams** category.

## Where you see it

| Where | What it shows |
|---|---|
| **Panel on each work item** | A result at the top: no related decisions found, related decisions worth reading, or a conflict with an earlier decision. Then the conflicts with the reason for each, related decisions, people to talk to, and linked tickets and goals. Buttons let you record a new decision or ask the Precedent agent. |
| **Decision Log page** (Jira → Apps) | Every decision, with search and filters. A charts tab (decisions by status and by month, conflicts found). An **Inbox** of decisions Precedent spotted in Jira comments, waiting for someone to confirm or dismiss them. Settings. |
| **Precedent agent in Rovo Chat** | Rovo is Atlassian's built-in AI assistant. Ask the Precedent agent "has anything been decided about this?" and it answers with the matching decisions, citing each one by number (for example `DEC-7`), conflicts first. |
| **Automatic comment** | A Jira automation rule: when a work item moves to **In Progress**, the Precedent agent checks it and posts the result as a comment. Setup: [docs/automation.md](docs/automation.md). |
| **AI coding tools** (Claude Code, Cursor) | Precedent works as an MCP server. MCP is a standard way for AI tools to call outside services. A developer's AI assistant can check a ticket, search decisions, look up one decision, find who knows about a topic, or record a new decision. Setup: [docs/mcp.md](docs/mcp.md). |
| **Atlassian search** | Each decision is also copied into the Teamwork Graph, Atlassian's shared index of work across its products. Rovo Search and Chat can then find decisions even outside Precedent. Precedent also reads from the Teamwork Graph to find blockers, parent and child tickets, linked tickets, goals and people's teams. Details: [docs/teamwork-graph.md](docs/teamwork-graph.md). |

### The Decision Log

![Decision Log page in Jira, listing the team's decisions with status, tags, owner and source](docs/images/decision-log.png)

### The automatic comment

A work item asking for a GraphQL endpoint was moved to In Progress. Seconds later, the Precedent agent posted this comment:

<p align="center"><img src="docs/images/automation-comment.png" alt="Comment posted by the Precedent agent: conflict with DEC-10, related decisions, who to talk to and a next step" width="640"></p>

## How it works

- **Storage.** Decisions are stored in Forge SQL, a database inside Atlassian's own cloud. Each decision has a status: Decided, Rejected, Superseded (replaced by a newer decision) or Proposed. Every check is logged, so the charts can count conflicts found.
- **Finding related decisions.** Precedent scores each decision by how many words it shares with the ticket, counting rare words more than common ones (the BM25 method search engines use). A match in a decision's title counts more than a match in its rationale. Decisions with matching tags or a link to the ticket rank higher, older decisions rank a little lower, and replaced decisions rank much lower.
- **Spotting conflicts.** Four fixed rules, each with a stated reason:
  1. the ticket asks for something the team rejected
  2. it picks an alternative to something the team chose
  3. it does something a decision forbids
  4. it removes something a decision requires

  Because these are rules and not a model's guess, the panel can say exactly why it flagged a conflict.
- **Finding decisions in comments.** When someone comments on a ticket, Precedent looks for phrases like "we decided" or "rejected because". If it finds one, it adds a suggestion to the Inbox, and a person confirms it before it becomes a decision. Questions and proposals ("should we…?", "I suggest…") are ignored so the Inbox doesn't fill with noise.
- **No paid AI calls.** Precedent's own code does the matching. Rovo writes the chat and comment answers. No data is sent outside Atlassian, so the app qualifies for Atlassian's **Runs on Atlassian** badge.

## Try it

1. Install the app from the [installation link](https://developer.atlassian.com/console/install/5eb1a33b-ecb9-464b-b86f-42cb971a834a?signature=AYABeEWPGqtDjS3CqGZDUmmqaJsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB8kXsAYx5VLAEzKS1Zp4zIQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLNU5IQ0z1ViNtkpRgIBEIA7sMmJyrL1nUSarmqXJdyuP8tka%2Fdyq5W1lE7dF1aBlsGKQg%2FtF2KF%2B%2BV8OBkC%2F3qyAtL9M9pGj0W5%2Bj4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE4J2EYGksMdVzlOURItXNDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMlkMKrIj9nl3%2FWPNZAgEQgDtD2po5mIcIOGBr6db4nlUsAywmgUKG1r84OmU573A0YS8mYO0LoYEXeIO6SYR9jUf4bCnjcZ41KiaRdgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEATg2hLW2CK4%2BDH%2FUUxv2oAkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwLQB4i2E8nUjlDbNgCARCAO6ntoAL19CGVvAMY56n05HIu%2B8%2B%2Fa3B%2BIqvP228Df3rpmODASQ%2Fzkau8vscJuMpOnc6dd2u1T25Cl3W5AgAAAAAMAAAQAAAAAAAAAAAAAAAAANjunPi6tqF2nfbWknsq5vj%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ1xmKIkmVCzui%2BxQ9TqMn7KrgDTWnhaV0lFuRCUYjZn0ZUcexdjtmHvMUQkC3au5BTWKld0zQfBTLnBWkPBqFtE%2FQ%3D&product=jira). In Jira, open **Apps → Decision Log** and click **Load demo data**. This adds 19 sample decisions from a made-up payments team called Northwind Pay.
2. Create a work item called *"Add SAML SSO for enterprise customers"*. On the work item, click the **Apps** button next to the title and choose **Precedent** to show the panel. It reports a conflict: the team already rejected SAML and chose OIDC.
3. Click **Ask Precedent** to run the same check in Rovo Chat.
4. Optional steps for a site admin, in admin.atlassian.com:
   - **Copy decisions into Atlassian search:** Connectors → Add connector → search "Precedent decisions" → give it a name → **Connect**.
   - **Allow AI coding tools to connect:** Apps → Atlassian apps → *Looking for your Marketplace and third-party apps?* → Precedent → View app details → Tools → **Enable tools**.

## Develop

```bash
npm install
npm test           # 131 tests: matching, conflict rules, Jira permissions, comment detection, actions, Teamwork Graph mapping
npm run typecheck
forge deploy -e development && forge install --site <site>.atlassian.net --product jira
```

More detail: [design](docs/design.md) · [Teamwork Graph](docs/teamwork-graph.md) · [MCP](docs/mcp.md) · [automation](docs/automation.md) · [agent skill](agent-skills/precedent/SKILL.md)

## License

MIT · [Privacy policy](PRIVACY.md) · [Terms of service](TERMS.md)
