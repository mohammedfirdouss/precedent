# Precedent — design contract

**One line:** Precedent is decision memory for Jira teams. Before work starts, it shows what was already decided, by whom, why, what it conflicts with, and who to loop in.

**Codegeist 2026 category:** Apps for Software Teams.
**Bonus categories:**
- Agents: `rovo:agent`, reusable `action`s and a `rovo:skill`
- MCP: `rovo:mcp`
- Teamwork Graph: reads the TWG API and writes through a `graph:connector`

## Problem
- Teams re-argue settled decisions and duplicate work that was already rejected.
- The "why" lives in buried Jira comments and in people's heads, so new teammates and agents can't see it.
- A ticket that contradicts an earlier decision usually gets caught in review or after it ships, which is too late.

## Product surfaces
1. **Jira issue panel "Precedent"**, shown on every work item:
   - **Precedent check.** Decisions related to this issue, ranked. Each shows its status (DECIDED, REJECTED or SUPERSEDED), owner, date, rationale snippet and a source link.
   - **Conflict banner.** Appears when the issue matches a REJECTED or contradicting decision, for example "⚠ Decided against in DEC-7 by Ada on 2026-03-02: <reason>".
   - **Loop in.** The people to involve: decision owners for related decisions, plus people from the TWG related-work graph.
   - **Related work.** Pulled from TWG, with gaps filled from the issue's own Jira fields: blockers, linked issues and goals.
   - **Record decision.** A form that captures a decision from this issue (title, statement, rationale, status, tags, owner) into the ledger.
   - **Ask Precedent.** A button that opens the Rovo agent with this issue as context (`rovo.open`).
2. **Jira global page "Decision Log"**:
   - A searchable, filterable table of every decision.
   - Stats: decisions by status, top tags, monthly bar chart, and "Conflicts caught early".
   - An **Inbox** tab of *suggested decisions*, harvested automatically from Jira comments. Each one can be accepted or dismissed.
   - A **Settings** tab with harvest on/off, a backfill button and Teamwork Graph sync status.
3. **Rovo agent "Precedent"** (chat, AI toolbar and automation). It works through these actions:
   - `search-decisions` (GET), `check-precedent` (GET, issueKey), `get-decision` (GET, decisionId)
   - `who-knows` (GET, topic or issueKey), `list-suggestions` (GET)
   - `record-decision` (CREATE)
4. **Rovo skill `precedent-check`** (SKILL.md). Any agent can run the "check before you build" procedure with it.
5. **Rovo MCP server "Precedent MCP"**. It exposes the same actions as tools, so Claude Code, Cursor and Rovo Studio can check precedent from the IDE.
6. **Automatic comment**. A documented Jira automation rule:
   - The trigger is a work item moving to In Progress. Assignment or a label also work.
   - The rule invokes the Precedent agent and the agent calls `check-precedent`.
   - The rule then adds the reply as a comment, which is the context brief.
   - Automation agents may only call GET actions, which is why `check-precedent` is GET.
7. **Teamwork Graph**:
   - **Read:** uses curated queries `jiraWorkItemHierarchy`, `jiraWorkItemGoals` and `atlassianUserInTeams` for related work, goals and people.
   - **Write:** a `graph:connector` "Precedent decisions" ingests each decision as `atlassian:document`, associated with its issue keys. Decisions then show up in Rovo Search, Rovo Chat and Smart Links.

## Data model (Forge SQL, MySQL)
```sql
CREATE TABLE IF NOT EXISTS decisions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  statement TEXT NOT NULL,          -- what was decided
  rationale TEXT,                   -- why
  status VARCHAR(16) NOT NULL,      -- DECIDED | REJECTED | SUPERSEDED | PROPOSED
  tags VARCHAR(512) DEFAULT '',     -- comma-separated, lowercase
  owner_account_id VARCHAR(128),
  source_type VARCHAR(16),          -- JIRA_ISSUE | JIRA_COMMENT | MANUAL | AGENT | DEMO
  source_key VARCHAR(64),           -- issue key e.g. ENG-12
  source_url VARCHAR(1024),
  superseded_by INT NULL,
  created_by VARCHAR(128),
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE TABLE IF NOT EXISTS suggestions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  issue_key VARCHAR(64) NOT NULL,
  comment_id VARCHAR(64),
  author_account_id VARCHAR(128),
  excerpt TEXT NOT NULL,
  detected_status VARCHAR(16) NOT NULL,
  confidence DOUBLE NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'NEW',   -- NEW | ACCEPTED | DISMISSED
  created_at DATETIME NOT NULL,
  UNIQUE KEY uniq_comment (issue_key, comment_id)
);
CREATE TABLE IF NOT EXISTS checks (            -- audit: precedent checks + conflicts flagged (stats)
  id INT AUTO_INCREMENT PRIMARY KEY,
  issue_key VARCHAR(64) NOT NULL,
  top_decision_id INT NULL,
  conflict TINYINT NOT NULL DEFAULT 0,
  via VARCHAR(16) NOT NULL,                    -- PANEL | AGENT | MCP | AUTOMATION
  created_at DATETIME NOT NULL
);
```
Migrations: `runMigrations()` runs when the app is installed and every hour, and `ensureSchema()` runs it lazily on first use. It first checks whether setup is already done, because Forge allows only 25 schema changes a minute per site. There is one runner, in `src/db/migrate.ts`.

## Code layout
TypeScript, `nodejs24.x`, arm64. Tests use vitest.

| Path | What it holds |
|---|---|
| `src/core/` | Pure logic: `text.ts` tokenize and stem; `rank.ts` BM25, boosts and conflict rules; `extract.ts` decision-language detector; `brief.ts` builds a PrecedentBrief; `source.ts` keeps sample data apart from real work items |
| `src/db/` | Forge SQL: `migrate.ts`, `decisions.ts`, `suggestions.ts`, `checks.ts` |
| `src/services.ts` | The single service API that resolvers, actions and triggers call |
| `src/resolvers.ts` | UI Kit resolvers |
| `src/actions.ts` | Rovo and MCP action handlers |
| `src/triggers.ts` | `onInstalled`, `onIssueCommented` (harvest), `onScheduled` |
| `src/integrations/` | `jira.ts` Jira REST and permissions; `twg.ts` Teamwork Graph reads; `graph-connector.ts` Teamwork Graph writes |
| `src/frontend/` | UI Kit (`@forge/react`) issue panel and Decision Log page |
| `src/types.ts` | Shared types |
| `prompts/`, `skills/`, `agent-skills/` | Rovo agent prompt, Rovo skill, and the skill for outside AI tools |

## Service API (`src/services.ts`)
```ts
checkPrecedent(issueKey: string, via: 'PANEL'|'AGENT'|'MCP'|'AUTOMATION', accountId): Promise<PrecedentBrief>  // throws if the user cannot open the issue
searchDecisions(query: string, opts?: { status?: DecisionStatus; tag?: string; limit?: number }): Promise<RankedDecision[]>
getDecision(id: number): Promise<Decision | null>
recordDecision(input: DecisionInput, actorAccountId: string): Promise<Decision>   // also syncs to TWG connector (best effort)
updateDecisionStatus(id: number, status: DecisionStatus, supersededBy?: number|null): Promise<Decision>
whoKnows(topicOrIssueKey: string, accountId): Promise<Person[]>
listDecisions(opts: { q?: string; status?: DecisionStatus; tag?: string; offset?: number; limit?: number }): Promise<{ items: Decision[]; total: number }>
listSuggestions(state, accountId): Promise<Suggestion[]>  // only those on issues the user can open
acceptSuggestion(id: number, edits: Partial<DecisionInput>, actor: string): Promise<Decision>
dismissSuggestion(id: number, accountId): Promise<void>
harvestIssue(issueKey: string): Promise<number>     // scan comments, insert suggestions; returns count
backfill(accountId, maxIssues?: number): Promise<{ scanned: number; suggestions: number }>
getStats(accountId): Promise<Stats>
getSettings(): Promise<{ harvestEnabled: boolean; graphConnected: boolean; lastSync?: string }>
setSettings(s: { harvestEnabled?: boolean }): Promise<void>
seedDemo(): Promise<{ decisions: number; suggestions: number }>  // realistic demo dataset for judges/video
```

## Resolver contract (`invoke(name, payload)`)
| name | payload | returns |
|---|---|---|
| `getBrief` | `{ issueKey }` (falls back to `context.extension.issue.key`) | `PrecedentBrief` |
| `recordDecision` | `DecisionInput` | `Decision` |
| `listDecisions` | `{ q?, status?, tag?, offset?, limit? }` | `{ items, total }` |
| `getDecision` | `{ id }` | `Decision` |
| `updateStatus` | `{ id, status, supersededBy? }` | `Decision` |
| `getStats` | `{}` | `Stats` |
| `listSuggestions` | `{}` | `Suggestion[]` |
| `acceptSuggestion` | `{ id, edits }` | `Decision` |
| `dismissSuggestion` | `{ id }` | `{ ok: true }` |
| `backfill` | `{}` | `{ scanned, suggestions }` |
| `getSettings` / `setSettings` | `{}` / `{ harvestEnabled }` | settings |
| `seedDemo` | `{}` | counts |

## Ranking (`core/rank.ts`)
- **Lexical score:** BM25 over the fields title×3, tags×2, statement×1.5 and rationale×1. Tokenisation lowercases, strips stopwords, applies a light English stem, and keeps simple phrase bigrams.
- **Boosts:**
  - exact tag match with the issue's labels or components: +2
  - same `sourceKey`, or a linked issue: +3
  - recency decay: half-life 365 days
  - SUPERSEDED: ×0.4
- **Conflict.** Four fixed rules, each with a stated reason. Superseded and proposed decisions never conflict.
  - The issue asks for something a REJECTED decision turned down (score at least 0.35).
  - It picks another option from the same group as a DECIDED choice, for example MongoDB against "use Postgres". This rule needs only a loose match (0.05), and conflicts are never cut from the list for ranking low.
  - It matches a DECIDED decision that forbids something, for example "never store card numbers".
  - It removes something a DECIDED decision requires.
- **Verdict:** CONFLICT if any conflicts, CHECK if any match scores ≥ 0.35, otherwise CLEAR.

## Decision language detector (`core/extract.ts`)
- Spot patterns such as:
  - "we decided", "decision:", "agreed to", "we will go with", "going forward we", "won't do because"
  - "rejected", "not doing X because", "ADR"
  - "chose X over Y", "let's standardise on"
- Return `{ isDecision, status, confidence, excerpt }`.
- It must be pure and well tested, with no false positives on questions or proposals ("should we decide?", "proposal: …").

## Constraints
- No calls to external LLMs and no `@forge/llm`. Rovo does the reasoning; Precedent supplies the context.
- Checked issues, permission checks and TWG reads run as the user (`api.asUser()`). Other Jira calls use `api.asApp()`, so filter anything they return with `browsableKeys`. Never authorise from action inputs; use `callerId(context)`.
- UI Kit components only, and no Custom UI.
- Never keep site data in module-level variables: Forge can serve several sites from one process. Key anything kept by installation.
