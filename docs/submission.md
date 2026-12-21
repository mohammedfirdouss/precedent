# Devpost submission draft

Paste each section into the matching Devpost field.

- **Category:** Apps for Software Teams
- **Bonus categories:** Rovo agents · Forge MCP server · Teamwork Graph
- **Installation link:** https://developer.atlassian.com/console/install/5eb1a33b-ecb9-464b-b86f-42cb971a834a?signature=AYABeEWPGqtDjS3CqGZDUmmqaJsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB8kXsAYx5VLAEzKS1Zp4zIQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLNU5IQ0z1ViNtkpRgIBEIA7sMmJyrL1nUSarmqXJdyuP8tka%2Fdyq5W1lE7dF1aBlsGKQg%2FtF2KF%2B%2BV8OBkC%2F3qyAtL9M9pGj0W5%2Bj4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE4J2EYGksMdVzlOURItXNDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMlkMKrIj9nl3%2FWPNZAgEQgDtD2po5mIcIOGBr6db4nlUsAywmgUKG1r84OmU573A0YS8mYO0LoYEXeIO6SYR9jUf4bCnjcZ41KiaRdgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEATg2hLW2CK4%2BDH%2FUUxv2oAkAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwLQB4i2E8nUjlDbNgCARCAO6ntoAL19CGVvAMY56n05HIu%2B8%2B%2Fa3B%2BIqvP228Df3rpmODASQ%2Fzkau8vscJuMpOnc6dd2u1T25Cl3W5AgAAAAAMAAAQAAAAAAAAAAAAAAAAANjunPi6tqF2nfbWknsq5vj%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ1xmKIkmVCzui%2BxQ9TqMn7KrgDTWnhaV0lFuRCUYjZn0ZUcexdjtmHvMUQkC3au5BTWKld0zQfBTLnBWkPBqFtE%2FQ%3D&product=jira
- **Demo video:** https://youtu.be/0XRcFLCb6YU (2:06, public)
- **Repository:** https://github.com/mohammedfirdouss/precedent (public)

## Tagline

A Jira app that tells you what your team already decided before you start building.

## Inspiration

On many software teams, the same arguments keep coming back. Someone opens a ticket to add SAML, and nobody remembers that the team rejected SAML six months ago and why. The answer is in a comment thread nobody can find. AI coding tools make this worse, because they build exactly what the ticket says, with no idea of the team's history.

## What it does

Precedent keeps a list of your team's decisions inside Jira: what was decided, why, who owns it, and which ticket it came from. Every work item has a panel that compares the ticket with that list. It shows:

- whether the work goes against an earlier decision, and the reason
- related decisions, best match first
- who to talk to before starting

You can reach the same check in four other places:

- **Rovo Chat**, through the Precedent agent
- **a Jira automation rule** that comments on a ticket when it moves to In Progress
- **AI coding tools** such as Claude Code and Cursor, through Precedent's MCP server
- **Atlassian search**, because decisions are copied into the Teamwork Graph

Precedent also reads Jira comments for phrases like "we decided" and suggests them as new decisions, so the list grows without extra work.

## How we built it

- **Forge** app on Node 24, with a UI Kit issue panel and a Jira app page.
- **Forge SQL** stores decisions, suggestions and a log of every check.
- **Matching** uses BM25, the word-scoring method search engines use. Title words count more than rationale words, matching tags and linked tickets add weight, and older or replaced decisions count less.
- **Conflicts** come from four fixed rules: re-proposing something rejected, choosing an alternative to a chosen standard, doing something forbidden, or removing something required. Each conflict shows which rule fired and why.
- **Rovo:**
  - an agent with six actions
  - a reusable skill
  - an MCP server (`rovo:mcp`) that exposes five of those actions to outside AI tools
- **Teamwork Graph:**
  - reads blockers, parent and child tickets, links, goals and people's teams
  - a `graph:connector` writes each decision as a document linked to its tickets
- **Triggers:**
  - one on new comments finds decisions in what people write
  - one runs hourly to keep the graph copy in sync
- **No paid AI calls.** Precedent's code does the matching and Rovo writes the answers. Nothing leaves Atlassian, so the app qualifies for Runs on Atlassian.
- **Tests:** 131 automated tests, including a hand-labelled set of comments for the decision finder (precision 1.0, recall 0.89 on held-out comments).

## Challenges

- **Forge SQL quirks.** Forge SQL rejects bound values for `LIMIT` and `OFFSET`, and its ID counter jumps by thousands. Both only showed up on a live site, so I added logging that prints the database's own error details. I then switched to checked inline limits and sequential IDs.
- **Unreliable graph queries.** Teamwork Graph queries sometimes fail for some or all relationships. The app keeps what it got, retries the missing parts, then fills any gaps from the ticket's own links in Jira, so the panel never breaks.
- **What automation agents can do.** Agents started by automation can only call read actions. The automation is therefore a check that comments, and recording a decision stays a deliberate human action.

## Accomplishments

- Conflict warnings that explain themselves. The panel doesn't just say "this might be related"; it says which earlier decision rejected SAML and that this ticket asks for it.
- One decision list, reachable from six places: the panel, the log page, Rovo Chat, automation, AI coding tools and Atlassian search.

## What we learned

- Rovo is most useful when an app gives it precise, structured context and lets it handle the writing.
- Writing decisions into the Teamwork Graph means they turn up in places the app never draws itself.

## What's next

- Link decisions to Confluence pages.
- Let a team mark a decision as replaced straight from a conflict.
- Weekly digest of new decisions per project.

---

# Demo video script (final cut 2:06, limit 5:00)

Recorded on one-atlas-ufrx with demo data loaded. Use new tickets for any retake, because the automation comments once per ticket.

| Part | On screen | Say |
|---|---|---|
| 1. Problem | NWP board | "Hi, I'm Mohammed. Teams make decisions all the time, then forget them. The reason ends up in an old comment, and months later someone builds the thing the team already said no to. I built Precedent to stop that." |
| 2. Memory | Apps → Decision Log, search `SAML`, open DEC-6 | "This is Precedent, inside Jira. It keeps the team's decisions. This team said no to SAML login for now. Here is what they decided, why, and who owns it." |
| 3. Warning | Create "Add SAML login for enterprise customers". On the ticket: Apps button → Precedent. Scroll slowly | "Now someone new joins and asks for SAML login. They don't know the history. Precedent warns them: the team said no to this for now, and chose OIDC. It shows the reason and tells them to talk to Sofia." |
| 4. Automatic | Move the ticket to In Progress, wait for the comment, open it | "Nobody has to remember to check. When work starts, Jira automation asks the Precedent agent, and the answer is posted as a comment." |
| 5. Collecting | Comment "We decided to drop the legacy CSV export because nobody uses it." Then Decision Log → Inbox → Review and accept | "Writing decisions down is the part people skip. So Precedent reads new comments and spots the ones that sound like decisions. A person checks each one before it is saved." |
| 6. Rovo | On the ticket, click Ask Precedent | "You can also ask in Rovo, Atlassian's assistant. It answers from the same decisions and names each one." |
| 7. AI tools | Claude Code: "check NWP-2 before I build it" | "AI coding tools build whatever the ticket says. Through Forge MCP, mine checks with Precedent first, and finds that GraphQL was already rejected." |
| 8. How | Decision Log → Settings, showing the Teamwork Graph connection | "It's built on Forge. The check uses word matching and fixed rules, not a model's guess, so it can always say why. Decisions are also copied into the Teamwork Graph, so Atlassian search can find them." |
| 9. Close | Insights tab | "Precedent: check what your team decided, before you build. Thanks for watching." |
