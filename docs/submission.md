# Devpost submission draft

Paste each section into the matching Devpost field. Fill in the two links once they exist.

- **Category:** Apps for Software Teams
- **Bonus categories:** Rovo agents · Forge MCP server · Teamwork Graph (add Marketplace only if the app gets listed)
- **Installation link:** _copy from developer console → precedent → Distribution → Installation link (Sharing with anyone is on)_
- **Demo video:** _TODO: YouTube link, public, under 5 minutes_
- **Repository:** https://github.com/mohammedfirdouss/precedent (public)

## Tagline

A Jira app that tells you what your team already decided before you start building.

## Inspiration

On many software teams, the same arguments keep coming back. Someone opens a ticket to add SAML, and nobody remembers that the team rejected SAML six months ago and why. The answer is in a comment thread nobody can find. AI coding tools make this worse, because they build exactly what the ticket says, with no idea of the team's history.

## What it does

Precedent keeps a list of your team's decisions inside Jira: what was decided, why, who owns it, and which ticket it came from. Every work item gets a panel that compares the ticket with that list. It shows:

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
- **Tests:** 122 automated tests, including a hand-labelled set of comments for the decision finder (precision 1.0, recall 0.89 on held-out comments).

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

# Demo video script (target 3:30, hard limit 5:00)

Record on one-atlas-ufrx with demo data loaded. Speak plainly and show, don't describe.

| Time | On screen | Say |
|---|---|---|
| 0:00 | Jira board | "Teams keep re-arguing decisions they already made. The reasons are buried in old comments. Precedent puts them back in front of you, inside Jira." |
| 0:20 | Apps → Decision Log, click Load demo data | "This is the decision log for a payments team. Each decision has what was decided, why, who owns it, and where it came from." Open one decision. |
| 0:50 | Create "Add SAML SSO for enterprise customers", open Precedent panel | "A new ticket asks for SAML. Precedent flags a conflict: the team rejected SAML before Q3 and chose OIDC. It tells me who made that call." Scroll to related decisions and people. |
| 1:40 | Click Ask Precedent → Rovo Chat | "The same check in Rovo Chat. The answer cites each decision by number." |
| 2:10 | Move ticket to In Progress, show the automation comment | "When work starts, an automation rule asks the Precedent agent to check the ticket and posts the result as a comment." |
| 2:40 | Add a comment "We decided to drop the legacy CSV export because nobody uses it", then show the Inbox | "Precedent reads comments for decisions and suggests them. A person confirms before it goes in the log." |
| 3:05 | Claude Code terminal calling check-precedent over MCP | "Developers can run the same check from their AI coding tool, through Precedent's MCP server." |
| 3:30 | Rovo Search for "OIDC" showing a DEC result | "Decisions are copied into the Teamwork Graph, so Atlassian search finds them too." |
| 3:50 | Insights tab | "And the team can see how many conflicts were caught. Precedent: check what you decided before you build." |
