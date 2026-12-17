# Precedent and the Teamwork Graph

Precedent reads from the Teamwork Graph (TWG) and writes to it.

- **Reads.** A precedent check pulls in the work around an issue: what blocks it, what it blocks, its parent and children, linked items and the goals it serves. It also finds the people on that work and their teams.
- **Writes.** Every decision in the log becomes a document in the graph. Rovo Search, Rovo Chat, Rovo agents and Smart Links can then find it, and it is linked to the work item it came from.

## What we read

All reads use curated queries through `api.asUser().requestTeamworkGraph`, so results are filtered to what the viewing user can see. The code is in `src/integrations/twg.ts`.

| Curated query | Used for | Shown as |
|---|---|---|
| `jiraWorkItemHierarchy` with `PARENT`, `CHILD`, `BLOCKS`, `BLOCKED_BY`, `LINKED` (one alias per kind, one request) | Related work | "Related work" in the panel and brief, labelled by relation |
| `jiraWorkItemGoals` (same request) | Goals the work item serves | "Goals" in the brief |
| `atlassianUserInTeams` (one aliased request for up to 5 people) | Teams of the people found | "Loop in" reasons, for example "Assignee of ENG-7 (blocked by); team Identity" |

How it works:

- **Work item ARI.** It has the form `ari:cloud:jira:{cloudId}:issue/{issueId}`. The cloud id comes from the invocation's context ARI (`ari:cloud:jira::site/{cloudId}`). This is the same value `@forge/api` sends as `X-Query-Context`. When only the key is known, the issue id comes from `GET /rest/api/3/issue/{key}`.
- **People.** They come from the assignees of the related work. For `getPeopleForIssues`, they come from the assignees and reporters returned by a Jira search, enriched with their TWG teams.
- **Failures.** Each call fails soft and returns empty results. An HTTP error, a GraphQL error, no user context (triggers) or a missing scope all lead to empty results and a `console.warn`. The whole lookup has a 3 second budget.
- **Gaps.** If the graph does not return a relation, related work is filled in from the work item's own parent, subtask and link fields in Jira. Goals and teams have no such backup.
- **Retry.** If the server rejects the full query, it is retried once without the `assignee` selection.

## What we write

The connector is `graph:connector` `precedent-decisions-connector`, with code in `src/integrations/graph-connector.ts`. Each decision becomes an `atlassian:document`:

| Field | Value |
|---|---|
| `id` | `precedent-dec-<id>` |
| `displayName` | `DEC-<id>: <title>` |
| `updateSequenceNumber` | `updatedAt` in epoch ms, so later edits always win |
| `url` | The source URL, else `<site>/browse/<sourceKey>`, else the Decision Log page |
| `permissions` | `EVERYONE` (the decision log is site-wide) |
| `associations` | `issueIdOrKeys: [sourceKey]`, which links the document to its work item |
| `atlassian:document.content.text` | Title, status, statement, rationale, tags, owner, source |
| `atlassian:document.labels` | The decision's tags |

When data is sent:

- **Connect.** When an admin connects (`onConnectionChange` `CREATED`), the connection id is stored as a KVS secret and every decision is sent, in batches of 100, which is the SDK's `setObjects` limit.
- **Hourly.** The scheduled trigger runs migrations, then sends every decision changed since the last full sweep. The watermark (`twg:lastSync`) only moves forward when every batch was accepted, so failed batches are retried on the next hour.
- **On record.** When a decision is recorded or changed, the service layer calls `syncDecision`, which upserts it straight away.
- **Disconnect.** `DELETED` forgets the connection id and the watermark.

## Admin steps (for judges and installers)

1. Install the app. An **org admin** must approve the install, because TWG scopes need one.
2. Go to **admin.atlassian.com** → **Connectors** → **All connectors** → **Add connector**, and search for **Precedent decisions**.
3. Select it, click **Next**, give the connector and connection a name, and click **Connect**. No credentials are needed. The Connectors list then shows the number of indexed objects.
4. Wait for the initial sync. Precedent's Settings tab shows "Teamwork Graph: connected" and the last sync time.
5. In Rovo Search, search for a decision title, for example "Postgres for billing". The result is a `DEC-<n>` document from Precedent decisions. Its Smart Link opens the source work item.

## How it shows up in Rovo

- **Rovo Search.** Decisions appear as documents from the "Precedent decisions" connector. Their title and text are searchable.
- **Rovo Chat and agents.** Any agent, not only Precedent's, can cite a decision when asked "what did we decide about X?".
- **Work item association.** Rovo can surface the decision when looking at the work item it came from.

## Screenshots to capture

- [ ] admin.atlassian.com Connections tab with "Precedent decisions" connected
- [ ] Precedent Settings tab showing the TWG connection and last sync time
- [ ] Rovo Search results showing a `DEC-<n>` document
- [ ] Rovo Chat answering "what did we decide about billing database?" with a cited Precedent decision
- [ ] Issue panel "Related work" and "Goals" filled from TWG
- [ ] Issue panel "Loop in" with a TWG team reason

## Known limits

- A curated query returns at most 25 results per field, and we do not page. 25 per relation is enough for a brief.
- Results are permission-filtered for the viewing user. Two users can see different related work.
- The connector exists only on Jira installs.
