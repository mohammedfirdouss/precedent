# Forge platform reference for Codegeist 2026 (as of 14 Dec 2026)

Every fact here comes from developer.atlassian.com, codegeist2026.devpost.com or official
Atlassian / atlassian-labs repos, all read on 2026-12-14. Each section lists its doc URLs.
Manifest snippets are copied exactly from the docs. Anything not confirmed in a primary source is
marked **[unverified]**.

Status legend (Forge release phases, https://developer.atlassian.com/platform/forge/whats-coming/):
- **GA**: generally available.
- **Preview**: "available to all users, and enjoy the same level of support as GA features",
  breaking changes need at least 1 month's notice. No signup is needed.
- **EAP**: only for selected participants, who must enrol, and usually only in development
  environments. **Avoid anything marked EAP for a submission.**

---

## 0. Availability at a glance

| Feature | Module / API | Phase | Usable on a Codegeist dev site today? |
|---|---|---|---|
| Rovo agent | `rovo:agent` | GA (page has no phase banner) | Yes. Needs Rovo, which the `forge site provision` site includes |
| Rovo action | `action` | GA | Yes |
| Rovo skill | `rovo:skill` | **Preview** | Yes, no signup. Dev, staging and prod deploys are all allowed |
| Remote agent connector | `rovo:agentConnector` | No phase banner on page (treat as GA) | Yes. Jira only. You must host an A2A 1.0 server |
| Rovo MCP | `rovo:mcp` | **Preview** | Yes in Rovo Studio. External clients (Claude Code and others) are also **Preview** and **off by default**: an admin must turn them on |
| Teamwork Graph API (read) | `requestTeamworkGraph` | **Preview** | Yes. Only from apps installed in Jira or Confluence. New apps cannot send raw Cypher |
| Teamwork Graph connector (write) | `graph:connector` + `@forge/teamwork-graph` | No phase banner on the module page **[unverified]** | Yes. **Jira installs only** |
| Forge SQL | `sql` module, `@forge/sql` | GA | Yes |
| KVS / Custom entities | `@forge/kvs` | GA (local storage mocks are EAP) | Yes |
| Forge LLMs | `llm` module, `@forge/llm` | Available to all. **No free allowance, billed per token** | Yes, but costs money. Codegeist provides **no credits** |
| Forge Realtime | | **EAP** (Codegeist links it as "Forge Realtime EAP") | Only after EAP signup. Avoid |
| Node runtimes | `nodejs22.x`, `nodejs24.x`, `nodejs26.x` | GA (26 added 7 Dec 2026) | Yes |

---

## 1. Rovo agents, actions and skills

Docs:
- https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ (updated 2 Oct 2026)
- https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/ (updated 3 Aug 2026)
- https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/ (Preview, updated 24 Nov 2026)
- Tutorial: https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-agent/
- Skills example app: https://bitbucket.org/atlassian/forge-rovo-skills/
- Rovo example apps index: https://developer.atlassian.com/platform/forge/example-apps-rovo/

### 1.1 `rovo:agent`

Manifest structure, quoted from the docs:
```
modules {}
└─ rovo:agent []
   ├─ key (string) [Mandatory]
   ├─ name (string) [Mandatory]          # max 30 chars
   ├─ description (string) [Optional]
   ├─ icon (string) [Optional]           # resource:<key>;path or absolute URL
   ├─ prompt (string) [Mandatory]        # inline, or resource:<key>;path (CLI >= 10.6.0)
   ├─ conversationStarters [] [Optional]
   ├─ actions [] [Optional]              # action module keys
   ├─ skills [] [Optional]               # rovo:skill keys (Preview)
   └─ followUpPrompt (string) [Optional]
```

Doc example (prompt stored as a resource):
```yaml
modules:
  rovo:agent:
    - key: risk-agent
      name: "My Risk Register Assistant"
      description: A Rovo Agent that helps you manage your project risks
      icon: resource:example-resource;icons/risk-agent.svg
      prompt: resource:agent-resource;prompts/agent-prompt.txt
      conversationStarters:
        - Fetch my active project risks
        - Fetch my highest priority risks
        - Create a new risk
      actions:
        - fetch-all-risks
        - fetch-risk-by-priority
        - create-risk
        - update-risk
resources:
  - key: example-resource
    path: static/hello-world/build
  - key: agent-resource
    path: resource/agent
```

**Data access.** An app-based agent can only reach data in the workspace where the app is
installed. A Jira install cannot see Confluence unless the app is set up for multiple Atlassian
apps (https://developer.atlassian.com/platform/forge/app-compatibility/).

**Where users invoke the agent** (from "Agent interaction points"):
- The Rovo **Chat side panel** in Jira and Confluence. In the tutorial you open *Chat → agent
  selector → Browse Agents*, find your agent and click **Enable**, then select it.
- The **AI toolbar** in the Confluence editor and the Jira issue editor (the `/ai` command).
- **Automation rules** in Jira and Confluence. The rule adds its own prompt, and later steps can
  read the agent's reply through smart values. **Agents started by automation will not invoke
  actions whose `actionVerb` is `CREATE`, `UPDATE`, `DELETE` or `TRIGGER`.**
- **From your own UI** through the Forge bridge (doc:
  https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/). This works
  in all Jira and Confluence modules and in the JSM organisation panel and queue page. You can
  only open agents defined in the same app.
  ```js
  import { rovo } from "@forge/bridge";
  await rovo.open({
    type: "forge",
    agentName: "My agent",
    agentKey: "my-agent-key",
    prompt: "Optional prompt"
  });
  // also: { type: "atlassian", agentName, prompt } and { type: "default", prompt }
  ```

**Prompt versus skill versus action** (from the docs):

| Need | Use |
|---|---|
| Agent-wide role, tone, boundaries, behaviour | `prompt` |
| Large but cohesive agent-wide instructions | prompt resource |
| Task-specific procedures or multi-step tool orchestration | `rovo:skill` |
| An executable operation or API call | `action` |

### 1.2 `action`

The module key is **`action`**, not `rovo:action`.
```
modules {}
└─ action []
   ├─ key (string) [Mandatory]
   ├─ name (string) [Mandatory]
   ├─ function (string) [Mandatory]      # or `endpoint` for Forge Remote
   ├─ actionVerb (string) [Mandatory]    # GET | CREATE | UPDATE | DELETE | TRIGGER
   ├─ description (string) [Mandatory]   # the LLM uses this to decide when to call it
   ├─ inputs {} [Mandatory]
   │  └─ inputName {}
   │     ├─ title (string) [Mandatory]
   │     ├─ type (string) [Mandatory]    # string | integer | number | boolean
   │     ├─ required (boolean) [Mandatory]
   │     └─ description (string) [Optional]
function []
└─ key / handler
```
Doc example:
```yaml
modules:
  action:
    - key: fetch-timesheet-by-date
      name: Fetch timesheet by date
      function: getTimesheetByDate
      actionVerb: GET
      description: |
        Retrieve a user's timesheet based on a date
      inputs:
        timesheetDate:
          title: Timesheet Date
          type: string
          required: true
          description: "The date that the user wants a timesheet for"
  function:
    - key: getTimesheetByDate
      handler: index.getTimesheetByDate
```

A Forge Remote endpoint can stand in for `function`:
```yaml
  action:
    - key: log-time
      endpoint: logTime
      ...
  endpoint:
    - key: logTime
      remote: timesheetapp
      route:
        path: log-time
      auth:
        appUserToken:
          enabled: true
        appSystemToken:
          enabled: false
remote:
  - key: timesheetapp
    baseUrl: "https://backend.timesheetapp.com"
```

**Handler signature.** The handler is `(payload, context)`. `payload` holds the inputs. On issue or
page views it also holds `payload.context` with product IDs. `context` holds the user's
`accountId`.
```json
"payload": {
  "input1ToYourAction": 1241,
  "context": {
    "cloudId": "...", "moduleKey": "...",
    "jira": { "url": "...", "resourceType": "issue", "issueKey": 1, "issueId": 123,
              "issueType": "story", "issueTypeId": 1234, "projectKey": "FAA", "projectId": 5678 }
  }
}
```
For Confluence, `payload.context.confluence` holds `url`, `resourceType` (page or blog),
`contentId`, `spaceKey` and `spaceId`.

- **Returning data.** The handler can return "any string or JSON object". The agent turns it into
  a natural-language answer.
- **Size limit.** An action can handle at most **5 MB** of data.
- **Security.** The LLM fills in the inputs, so they may be hallucinated. Never use inputs for
  authorisation; read `accountId` from `context`.
- **Confirmation step.** The action docs mention no confirmation property. The only control over
  writes is `actionVerb`. Whether Rovo asks the user to confirm before CREATE, UPDATE or DELETE is
  decided by Rovo, not configured by you **[unverified]**.
- The `rovo:mcp` module can expose actions to **customer-built agents in Rovo Studio** (see §3).

### 1.3 `rovo:skill` (Preview)

```
modules {}
└─ rovo:skill []
   ├─ key (string) [Mandatory]
   ├─ source {} [Mandatory]
   │  └─ dir (string) [Mandatory]          # dir containing SKILL.md, relative to manifest.yml
   └─ dependencies {} [Optional]
      └─ tools [] [Mandatory if dependencies is specified]
         └─ action (string)                # action keys from the SAME app
```
Doc example:
```yaml
modules:
  function:
    - key: get-project-issues-function
      handler: src/index.getProjectIssues
  action:
    - key: get-project-issues
      name: Get project issues
      function: get-project-issues-function
      actionVerb: GET
      description: Retrieve Jira issues for a project
      inputs:
        projectKey:
          title: Project key
          type: string
          required: true
          description: The key of the Jira project to retrieve issues from
  rovo:skill:
    - key: jira-issue-analyst
      source:
        dir: skills/jira-issue-analyst
      dependencies:
        tools:
          - get-project-issues
  rovo:agent:
    - key: issue-analyst-agent
      name: Issue analyst
      description: An Agent that analyzes work in a Jira project
      prompt: Help users understand the status of work in their Jira projects.
      skills:
        - jira-issue-analyst
```
The `skills/jira-issue-analyst/SKILL.md` file follows the Agent Skills spec
(https://agentskills.io/specification):
```markdown
---
name: jira-issue-analyst
description: Retrieve and summarize Jira issues for a project or sprint when users need an issue analysis.
allowed-tools: get-project-issues
---
# Jira issue analysis
Use `get-project-issues` to retrieve the issues for the project or sprint requested by the user.
...
```

Rules:
- `name` must equal the directory name. It is 1–55 characters of lowercase letters, digits and
  single hyphens.
- `description` is 1–1024 characters; aim for 50 or more so the agent can discover the skill.
- `allowed-tools` must include every entry in `dependencies.tools`.
- Keep the body to 500 lines or fewer. The skill directory must be 100 MB or less.
- Scripts are not allowed, and skills cannot depend on other skills.
- An agent picks a skill by matching its description. Calling a skill explicitly by name is not
  supported during Preview.
- Skills add no new scopes.
- **From 5 Jan 2027**, apps with `rovo:skill` or `rovo:mcp` must define `app.rovo` metadata
  (see §3.3). That is after the deadline, but add it now anyway.

**Bonus wording** (Devpost): the Agents bonus covers apps that include `rovo:agent`,
`rovo:agentConnector`, or "reusable `rovo:skill` and `rovo:action` modules that other agents can
invoke as tools".

### 1.4 Is Rovo free or enabled on dev sites?

- Every Rovo tutorial says you "must have Rovo activated" first.
- The Codegeist site you get from `forge site provision` comes with "Jira, Confluence, Jira
  Service Management, **Rovo Enterprise**, Studio, and seeded demo data". It lasts **90 days**,
  and you can have one active site at a time.
- Devpost update, 3 days ago: *"Please use the free, Rovo-enabled Codegeist development site rather
  than starting a regular Atlassian Cloud trial. Rovo may not be available on standard trials."*

---

## 2. Assignable agents: `rovo:agentConnector` (Forge Remote Agents)

Docs:
- Module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent-connector/ (updated 7 Dec 2026)
- Guide: https://developer.atlassian.com/platform/forge/remote-agents-in-jira/

Codegeist resources (Devpost update 48039, for the 3 Dec "Explore Forge Remote Agents" session):
- **Starter app:** https://github.com/atlassian-labs/explore-forge-remote-agent
  - TypeScript, Node 24, Apache-2.0, last commit 3 Dec 2026.
  - It is a reference `rovo:agentConnector` app plus a remote A2A service. The service validates
    Forge Invocation Tokens (FITs).
  - It includes a scenario-driven **Agent Simulator** (YAML scenarios for completion, streaming,
    input or auth pauses, artifacts and cancel), so you can test without building a real agent.
  - Local dev uses a Cloudflare Quick Tunnel and an in-memory task store.
  - Needs `cloudflared`, `secretspec` and `yq`.
  - Repo docs worth reading: `docs/explanation/rovo-agent-vs-agent-connector.md` and
    `docs/tutorials/run-the-sample-end-to-end.md`.
  - Commands: `npm install && npm run tools:check && npm run build && npm test`.
- A second sample is linked from the module page: https://github.com/ibuchanan/explore-jira-agent-assignment
- A2A spec: https://a2a-protocol.org/latest/specification
- Session recording: not linked on Devpost **[unverified]**. The Nov 17 build session recording is
  https://youtu.be/6h-utBbScWE

### 2.1 What it is

The connector registers an **externally hosted** AI agent with Jira. Users can then **assign work
items** to it, **@mention** it in comments, and **chat** with it in Rovo Chat.
- Only `productContexts: [jira]` is supported.
- The protocol is **A2A 1.0 over JSON-RPC 2.0**. Jira calls your endpoint; you never call Jira's
  agent API.
- `read:jira-work` is required.

```yaml
modules:
  rovo:agentConnector:
    - key: your-awesome-agent
      name: Your Awesome Agent
      description: An awesome agent that you built
      icon: resource:agent-resources;icons/your-agent.svg
      productContexts:
        - jira
      protocols:
        agent2Agent:
          version: '1.0'
          jsonRpcTransport:
            endpoint: a2a-json-rpc-endpoint
            streaming: true
  endpoint:
    - key: a2a-json-rpc-endpoint
      remote: agent-remote
      route:
        path: /a2a/json-rpc
remotes:
  - key: agent-remote
    baseUrl: https://youragent.com
    operations:
      - fetch
      - compute
      - other
resources:
  - key: agent-resources
    path: static/hello-world/build
permissions:
  scopes:
    - read:jira-work
```

The full guide example adds an install trigger, a config page and token headers:
```yaml
  trigger:
    - key: installed-trigger
      endpoint: installed-endpoint
      events:
        - avi:forge:installed:app
  jira:adminPage:
    - key: configuration-page
      resource: config-page
      title: Awesome Agent Configuration
      render: native
      resolver:
        endpoint: config-endpoint
      useAsConfig: true
  endpoint:
    - key: a2a-json-rpc-endpoint
      remote: agent-remote
      route: /a2a/json-rpc
      auth:
        appSystemToken:
          enabled: true
        appUserToken:
          enabled: true
...
permissions:
  scopes:
    - read:app-system-token
    - read:app-user-token
    - read:jira-work
```

### 2.2 Flow: how a work item reaches the agent and how results come back

**Requests Jira sends.** Every request carries a FIT in `Authorization`. Verify it with JWKS.
1. **`SendMessage`** arrives on assignment, @mention, workflow transition, manual trigger,
   automation, or a chat follow-up. `params.message.parts` contains:
   - a **text** part with the instructions, plus any "Space Instructions:" prefix and a
     "Relevant Context for This Task" list of URLs;
   - a **data** part with `userAccountId`, `agentAccountId`, `invocationType` and
     `issue.{id, fields.key, fields.summary, fields.description}`. Descriptions arrive as plain
     text converted from ADF. Mentions also include `comment.{id, body}`; automation includes
     `automation.prompt`.

   `invocationType` is one of `ISSUE_ASSIGNMENT`, `ISSUE_COMMENT_MENTION`,
   `ISSUE_WORKFLOW_ASSIGNMENT`, `ISSUE_MANUAL_TRIGGER` or `AUTOMATION`. Chat messages have no data
   part.
2. **Your reply** is a `task` with a **new `contextId`** that you create, plus a status:
   ```json
   {"jsonrpc":"2.0","id":"...","result":{"task":{
     "id":"909aef32-...","contextId":"4bdcf71e-...",
     "status":{"state":"TASK_STATE_WORKING",
       "message":{"role":"ROLE_AGENT","parts":[{"text":"Cursor is reviewing AW26-11."}],
                  "messageId":"...","taskId":"...","contextId":"..."},
       "timestamp":"2025-01-01T12:00:00Z"}}}}
   ```
3. **Jira polls `GetTask`** (`params.id = taskId`) while the task is active. It does not poll in
   `TASK_STATE_INPUT_REQUIRED`.
   - Return the state and a `message`. Jira shows that message to the user.
   - Finish with `TASK_STATE_COMPLETED` and a message describing the outcome. **This message is
     how the result gets back to Jira.**
4. Other methods to implement: `SendStreamingMessage` (SSE, when `streaming: true`),
   `SubscribeToTask` and `CancelTask`.

**Task states.** Active: `TASK_STATE_SUBMITTED`, `WORKING`, `UNSPECIFIED`. Interrupted:
`INPUT_REQUIRED`, `AUTH_REQUIRED`. Terminal: `REJECTED`, `COMPLETED`, `CANCELED`, `FAILED`.
- A terminal task can never be restarted. Retries arrive with the same `contextId` and need a
  **new task**.
- Only one task per context may be active at a time.

**Privacy.** Agent conversations are private to one user. Status and output are **not copied onto
the work item** automatically. To write a comment or field to the issue, call the Jira REST API
yourself, using the tokens below.

**Calling back into Jira.**
- Set `auth.appUserToken.enabled` and/or `auth.appSystemToken.enabled` on the endpoint.
- Jira then sends `x-forge-oauth-user`, which acts as the invoking user and is the recommended
  token for reading context. It also sends `x-forge-oauth-system`, which acts as the app user and
  is for writes attributed to the app.
- Call `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3/...` with
  `Authorization: Bearer <token>`.
- Add the matching scopes: `read:app-user-token`, `read:app-system-token`, plus product scopes
  such as `write:jira-work` if you post comments.

**Push notifications** (added 9 Dec 2026) are for long tasks:
- Set `pushNotifications: true`. It takes precedence over streaming.
- `SendMessage` then includes a callback URL. You return a Task immediately and later POST to the
  callback with the app token as Bearer. Jira then calls `GetTask`.

**Timeouts.**
- Sync call: 55 s. SSE stream: 900 s.
- Overall: 30 min for chat and 60 min for a work item. With push, 1 h.

**Install lifecycle.**
- The `avi:forge:installed:app` trigger payload includes `context`, which equals
  `ari:cloud:jira::site/{cloudId}`, and `id`, the installationId.
- Store both. Verify the webhook with JWKS.
- `preUninstall` gives you 55 s to clean up.

### 2.3 Gotchas specific to the connector

- Adding a connector makes the **app system user un-mentionable**; the agent user replaces it. The
  CLI (13.3 or later) asks you to approve this at deploy time.
- **Non-production apps can fail when the invoking user is not an app contributor.** The user sees
  "I couldn't finish working because of a technical problem on my end."
  - For judges, deploy to **production** (`forge deploy -e production`) and share that version.
  - Or add testers as contributors.
- **You must host the remote**, publicly reachable over HTTPS (Render, Fly and similar). A tunnel
  is only for development.

---

## 3. Exposing an MCP server: `rovo:mcp` (Preview)

Docs:
- https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ (updated 24 Nov 2026)
- https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/
- https://developer.atlassian.com/platform/forge/read-jira-issues-with-a-rovo-mcp-tool/
- Admin side: https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/

The Devpost MCP bonus says: *"exposes tools via the Rovo MCP server using the rovo:mcp module.
These can also be combined with open-source skill.md files which users can add to their third
party agents."*

### 3.1 Manifest

- **Tools are `action` modules.** There is no separate tool schema.
- At most **one** `rovo:mcp` per app and at most **50** tools. Tool keys must be under 64
  characters, and `name` at most 30.

```yaml
modules:
  rovo:mcp:
    - key: timesheet-mcp
      name: "Timesheet MCP"
      tools:
        - fetch-timesheet-by-date
        - update-timesheet
  action:
    - key: fetch-timesheet-by-date
      name: Fetch timesheet by date
      function: getTimesheetByDate
      actionVerb: GET
      description: |
        Retrieve a user's timesheet based on a date
      inputs:
        timesheetDate:
          title: Timesheet Date
          type: string
          required: true
          description: "The date that the user wants a timesheet for"
    - key: update-timesheet
      ...
  function:
    - key: getTimesheetByDate
      handler: index.getTimesheetByDate
```
Scaffold it with CLI 13.3.0 or later: `forge create --template blank`, then `forge module add`
(choose Rovo, then `rovo:mcp`). That generates `src/<key>.js` with a `messageLogger` stub. The
tutorial manifest uses `runtime: { name: nodejs24.x, memoryMB: 256, architecture: arm64 }`.

The tool handler is the same as an action handler, `(payload, context)`. Its return value goes back
to the agent.

### 3.2 How clients connect

1. **Rovo Studio** custom agents. This works by default once Rovo is on:
   - Rovo → agent selector → Create agent → skip to manual → Tools → Add tools → **Connected apps**.
   - Pick your app's tool, then Publish.
2. **Third-party MCP clients** such as Claude Code or Cursor (Preview):
   - This is **disabled by default.** A site or org admin must turn it on: admin.atlassian.com →
     Apps → Sites → *site* → Connected apps → your app → app details → **Tools**, then enable each
     tool. The setting is per installation.
   - Endpoint: `https://mcp.atlassian.com/forge/<appId>`, where `<appId>` is the UUID after
     `ari:cloud:ecosystem::app/` in `app.id`.
   - Auth is **OAuth 2.1**. The client opens a consent screen, the user picks a site where the app
     is installed and exposure is on, and then approves. Tools run with the invoking user's own
     permissions.
   - Claude Code example, from the docs:
     ```
     claude mcp add --transport http hello-world-mcp https://mcp.atlassian.com/forge/<appId>
     ```
     Then run `/mcp` in Claude Code to complete OAuth.

Data access matches agents: only the workspace where the app is installed.

### 3.3 `app.rovo` metadata

Required for `rovo:skill` and `rovo:mcp` from 5 Jan 2027.
```yaml
app:
  rovo:
    tag: acme                 # <= 8 chars
    description: Categorise and auto-triage Jira tickets   # <= 100 chars
    keywords:                 # combined <= 50 chars
      - ticket-analysis
      - triage
      - categorisation
```
Atlassian may group your MCP tools under a discovery tool named something like
`discover_acme_ticket_analysis_triage_categorisation`.

Note: the "Forge MCP Server" listed on the docs index is a different thing. It is Atlassian's own
MCP server for *developers* (docs and CLI help), not the bonus module.

Related: https://github.com/atlassian/forge-skills is Atlassian's AI-assistant skills for Forge.
The TWG connector tutorial links its "Forge Connector skill".

---

## 4. Teamwork Graph (TWG)

Docs:
- https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/
- https://developer.atlassian.com/platform/teamwork-graph/curated-queries/ (updated 25 Sep 2026)
- https://developer.atlassian.com/platform/teamwork-graph/persisted-cypher-queries/
- https://developer.atlassian.com/platform/teamwork-graph/scopes/ (updated 15 Sep 2026)
- https://developer.atlassian.com/platform/teamwork-graph/limitations-and-considerations/
- https://developer.atlassian.com/platform/teamwork-graph/build-a-teamwork-graph-connector/
- https://developer.atlassian.com/platform/forge/manifest-reference/modules/teamwork-graph-connector/
- Examples: https://bitbucket.org/atlassian/forge-teamwork-graph-examples/ (`forge-twg-dashboards`,
  `forge-rovo-agent` onboarding assistant, `forge-twg-remote-example`,
  `forge-twg-ingestion-gdrive-example`)
- Changelog: https://developer.atlassian.com/platform/teamwork-graph/changelog/

### 4.1 Consuming: the TWG API (Preview, **GraphQL**, read-only)

- **Endpoint:** `POST https://<site>.atlassian.net/gateway/api/graphql/twg`. You can fetch the SDL
  from `GET .../gateway/api/graphql/twg/schema`.
- **Playground:** https://teamwork-graph.atlassian.com/query-builder
- **From Forge:**
  - Backend: `api.asUser().requestTeamworkGraph(query, variables)` from `@forge/api`.
  - Frontend: `requestTeamworkGraph(query, variables)` from `@forge/bridge`. It always runs as the
    user and returns `{ data, errors }`.
- **Smoke test:** `query { echo(myString: "Hello World!") }`
- **Three ways to query:**
  1. **Curated queries.** These are typed GraphQL fields. There is no registration and no Cypher.
     `first` is capped at **25**. **Start here.**
  2. **Persisted Cypher queries.** Write Cypher in the Query Builder and register it against your
     app (you must be a contributor). Store the returned `queryKey`, wait about a minute, then call
     `customQuery(queryKey:, queryParams:, first:)`.
  3. **Raw `cypherQuery` is unavailable to new apps.**
- **Limitations:**
  - Only Forge apps installed in **Jira or Confluence** can call it.
  - **Installing an app with TWG scopes needs an org admin.**
  - Running on Atlassian is recommended: "we will implement policies and controls to ensure data
    accessed via the Teamwork Graph API is not egressed".

Curated query catalogue (all take ARIs and return Relay connections):

| Field | Returns |
|---|---|
| `atlassianUserAssignedJiraWorkItems(userId)` | work items assigned to a user |
| `atlassianUserWorkItems(userId, roles:[ASSIGNED,CREATED,REPORTED,UPDATED,VIEWED], since="P90D")` | user's work items |
| `atlassianUserContent(userId, roles:[CREATED,WATCHES,MENTIONED], since)` | pages, blogs and issues |
| `atlassianUserInTeams(userId)` / `atlassianTeamMembers(teamAri)` | teams and people |
| `spacesByAtlassianTeam(teamAri)` / `atlassianTeamsBySpace(spaceAri)` | team and space links |
| `atlassianUserGoalsAndProjects(userId, roles)` | goals and projects |
| `atlassianGoalByAri(id)` / `atlassianGoalUpdates(goalId)` / `jiraWorkItemGoals(id)` | **goals linked to a work item** |
| `focusAreaChildren(id)` | focus areas, goals and projects |
| `jiraWorkItemHierarchy(id, kinds:[CHILD,PARENT,BLOCKS,BLOCKED_BY,LINKED])` | related work |
| `jiraWorkItemComments(id, since="P30D")` | comments |
| `jiraWorkItemDevelopmentArtifacts(id)` + `...LinkedExternalPullRequests/Deployments/Designs` | dev artifacts |
| `confluencePageLinkedConfluencePages / Contributors / Creator / Owners(id)` | page graph |
| `atlassianUserRecentlyViewed(userId, since)` / `atlassianUserWorkQuery(userId)` | broad activity |
| `atlassianUserPullRequests`, Loom video and meeting fields, `atlassianUserLinkedExternalCalendarEvents` | misc |

Example:
```graphql
query companyName_jiraDependencies($workItemAri: ID!) {
  jiraWorkItemHierarchy(id: $workItemAri, kinds: [PARENT, BLOCKED_BY]) {
    edges { node { ... on JiraWorkItem { id title } } }
    pageInfo { hasNextPage endCursor }
  }
}
```
Persisted Cypher example (user to teams):
```
MATCH (user:AtlassianUser {ari: $id})-[:atlassian_user_is_in_atlassian_team]->(team:AtlassianTeam)
RETURN collect(distinct team) as teams
```
```graphql
query companyName_userTeams($queryKey: String!, $queryParams: CypherRequestParams) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25) {
    edges { node { columns { key value { __typename
      ... on CypherQueryResultListNode { nodes { id data { __typename
        ... on AtlassianTeam { id displayName } } } } } } } }
  }
}
```
ARI formats:
- User: `ari:cloud:identity::user/{accountId}`.
- Work item and other ARIs: see https://developer.atlassian.com/platform/teamwork-graph/understanding-aris/
  (the exact work item ARI format is **[unverified]**).

**Scopes** follow the pattern `read:graph:<object>:<product>`, with **one scope per object type,
including types the query only passes through.** A missing scope returns **empty results, not an
error.** Forge allows at most 50 scopes. Selected scopes:
```yaml
permissions:
  scopes:
    - 'read:graph:user:atlassian'
    - 'read:graph:team:atlassian'
    - 'read:graph:issue:jira'            # JiraWorkItem
    - 'read:graph:issue-comment:jira'
    - 'read:graph:project:jira'          # JiraSpace
    - 'read:graph:page:confluence'
    - 'read:graph:blogpost:confluence'
    - 'read:graph:space:confluence'
    - 'read:graph:goal:atlassian'
    - 'read:graph:goal-update:atlassian'
    - 'read:graph:project:atlassian'     # Atlassian Home project
    - 'read:graph:focus-area:focus'
    - 'read:graph:pull-request:external'
```
The old EAP scopes `read:graph:jira` and `read:graph:confluence` are retired.

**Object types available:**
- Jira: WorkItem, Comment, Status, Priority, RemoteLink, Worklog, Space, Board, Sprint, Version.
- Confluence: Page, BlogPost, Comment, Database, Folder, Space, Whiteboard.
- Atlassian: User, Team, TeamType, Goal, GoalUpdate, Project, ProjectUpdate, HomeTag, HomeComment,
  AssetsObject.
- Loom, Compass, Opsgenie, Focus (FocusArea, ChangeProposal) and Talent.
- About 30 `External*` connector types, such as Document, PullRequest, Deployment, Message and
  Conversation.

There is **no "Decision" object type.** To find decisions, use Confluence pages (see §8),
FocusChangeProposal, or goal updates. Relationship types are listed under
https://developer.atlassian.com/platform/teamwork-graph/api-reference/relationship-types/ (for
example `atlassian_user_is_in_atlassian_team`, `atlassian_user_assigned_jira_work_item` and
`jira_space_has_jira_work_item`).

### 4.2 Writing: the `graph:connector` module and `@forge/teamwork-graph`

- **Jira installs only.** An org admin must click **Connect** in admin.atlassian.com → Apps → Site
  → Connected apps → *app* → **Connections** tab before any data flows.
- Ingested data then shows up in Rovo Search, Rovo Chat, Rovo agents, Smart Links and Analytics.
- Install the SDK with `npm i @forge/teamwork-graph`. The docs require `@forge/teamwork-graph@5.3.1`
  or later for typed responses.
- **Legal restriction in the module terms:** you must not store emails, calendar entries, meeting
  recordings, HRIS data, or regulated financial or health data.

```yaml
permissions:
  scopes:
    - write:object:jira
    - read:object:jira
    - delete:object:jira
  external:
    fetch:
      backend:
        - "https://www.googleapis.com"
modules:
  graph:connector:
    - key: google-drive-connector
      name: Google Drive
      capabilities:
        replicatesPermissions: false
        syncFidelity: append          # append | upsert | mirror
        supportsIncrementalSync: false
      icons:
        light: https://static.example-hello-world.com/favicon-light.ico
        dark: https://static.example-hello-world.com/favicon-dark.ico
      objectTypes:
        - atlassian:document
      datasource:
        formConfiguration:
          form:
            - key: connectionDetails
              type: header
              title: Connection Details
              description: Please provide your Google Drive API Key and Folder ID
              properties:
                - key: apiKey
                  label: Api Key
                  type: string
                  isRequired: true
                - key: folderId
                  label: Google Drive Folder ID
                  type: string
                  isRequired: true
          validateConnection:
            function: validateConnectionFn
          instructions:
            - 1. Enable Google Drive API on Google Cloud
            - 2. Add an API Key and Google Drive Folder ID
        onConnectionChange:
          function: onConnectionChangeFn
```

Handlers:
- `validateConnection({name, configProperties})` returns `{success, reasonCode?, message?}`. Keep it
  read-only and cheap.
- `onConnectionChange({action: 'CREATED'|'UPDATED'|'DELETED', connectionId, name, configProperties})`.
  Store `connectionId`, for example with `kvs.setSecret`.

Write and read objects:
```ts
import { graph } from '@forge/teamwork-graph';
await graph.setObjects({ objects: documents, connectionId });          // -> { success, error? }
await graph.getObjectByExternalId({ externalId, objectType: 'atlassian:document', connectionId });
```
Shape of an object, taken from the doc example:
```ts
{
  schemaVersion: '1.0', id: 'ext-123', updateSequenceNumber: 1,
  displayName: 'Doc', url: 'https://...', createdAt: iso, lastUpdatedAt: iso,
  permissions: [{ accessControls: [{ principals: [{ type: 'EVERYONE' }] }] }],
  associations: { set: [{ associationType: 'issueIdOrKeys', values: ['PROJ-1'] }] },  // link to Jira issues
  'atlassian:document': { type: { category: 'document', mimeType: 'text/plain' },
                          content: { mimeType: 'text/plain', text: '...' } }
}
```
- Connector object types include `atlassian:document`, work item, calendar event, design,
  conversation and message. See
  https://developer.atlassian.com/platform/teamwork-graph/connector-reference/object-types-connectors/overview/
- The tutorial triggers ingestion from a **web trigger**. For production, see "orchestrated
  connector": https://developer.atlassian.com/platform/teamwork-graph/orchestration-for-forge-connectors/
- Bonus wording: "connects data into the graph and/or consumes data from the TWG API". Either
  direction qualifies.

---

## 5. Storage

Docs:
- https://developer.atlassian.com/platform/forge/storage-reference/sql-tutorial/
- https://developer.atlassian.com/platform/forge/runtime-reference/storage-api-basic/
- Object Store went GA on 10 Dec 2026.

All storage is **per installation and per environment**, and Jira data is not visible from
Confluence.

**KVS** (requires the `storage:app` scope):
```js
import { kvs, WhereConditions } from '@forge/kvs';
await kvs.set('foo', 'bar');
await kvs.get('foo');
await kvs.query().where('key', WhereConditions.beginsWith('fo')).getMany();   // beginsWith, not startsWith
await kvs.setSecret('k', obj); await kvs.getSecret('k'); await kvs.deleteSecret('k');
```
- Values can be any JSON except `null`. Writes are last-write-wins.
- Batch ops are about 5x faster.
- Custom entities (indexed queries) live in the same package, `kvs.entity(...)`
  **[signature unverified; see Custom Entity Store docs]**.
- Reads and writes are billed above the free allowance.

**Forge SQL** (MySQL-compatible, `@forge/sql`):
```yaml
modules:
  sql:
    - key: main
      engine: mysql
```
```js
import { sql, migrationRunner, errorCodes } from '@forge/sql';
const createDBobjects = migrationRunner
  .enqueue('v001_create_users_table', `CREATE TABLE IF NOT EXISTS Users (...)`)
  .enqueue('v002_create_books_table', `CREATE TABLE IF NOT EXISTS Books (...)`);
export const runMigration = async () => { await createDBobjects.run(); };   // only ONE migrationRunner invocation per app
await sql.prepare(`INSERT INTO Users (name, email) VALUES (?, ?);`).bindParams(name, email).execute();
await sql.executeRaw(`SELECT ...`);
```
- Schema migrations must run from a trigger. The tutorial uses a `scheduledTrigger` with
  `interval: hour` and recommends an **async event consumer** (up to 15 min runtime) for
  production.
- **The schema is not there at install time** until the migration has run. Run it lazily on first
  use as well.
- Only positional `?` parameters. JSON column types "may not be supported in future".

---

## 6. Forge LLMs (`@forge/llm`)

Docs:
- https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api/
- https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/
- https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-models/
- https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/
- Examples: https://bitbucket.org/atlassian/forge-llm-examples/

Status and cost:
- Available to all developers; no EAP is mentioned.
- **No free allowance; all tokens are billed to the app developer.**
- Codegeist: "Forge LLMs are not turned on by default... you are only charged if your app's code
  calls the Forge LLM APIs. Codegeist does not provide credits... Many AI-powered use cases can be
  built with Rovo instead."
- Adding the `llm` module triggers a **major version upgrade**, which needs admin re-approval.
- Requests pass the same moderation as Atlassian's own AI features.
- The app keeps its **Runs on Atlassian** status.

```yaml
modules:
  llm:
    - key: llm-app
      model:
        - claude
```
```js
import { chat, stream, list } from "@forge/llm";
const res = await chat({ model: "claude-sonnet-5-5", messages: [{ role: "user", content: "..." }],
                         max_completion_tokens: 1024, tools: [...], tool_choice: "auto" });
res.choices[0].message.content; res.usage;   // input_tokens/output_tokens
for await (const chunk of await stream({...})) { ... }
```
- Text only.
- Pass either `temperature` or `top_p`, never both.
- Omit both for opus-4-7, opus-4-8, opus-5, opus-5-5, sonnet-5, sonnet-5-5 and haiku-5-5.

Active models and prices (credit price: input $0.10, output $0.50):

| Model | Input $/1M | Output $/1M |
|---|---|---|
| `claude-haiku-5-5` | 0.50 | 2.50 |
| `claude-haiku-4-5-20251001` | 1 | 5 |
| `claude-sonnet-5-5` / `claude-sonnet-5` | 2 | 10 |
| `claude-sonnet-4-6` | 3 | 15 |
| `claude-opus-5-5` | 4 | 20 |
| `claude-opus-5` / `4-8` / `4-7` / `4-6` | 5 | 25 |

`claude-sonnet-4-5-20250929` is deprecated.

**Alternatives:**
1. **Rovo agents.** Give your agent `action`s and let Rovo do the reasoning, at no LLM cost to
   you. This is the path Codegeist recommends.
2. **External LLM over egress.** Declare `permissions.external.fetch.backend: ['https://api.anthropic.com']`
   and call it with `fetch`.
   - This **loses Runs on Atlassian eligibility**, because the app must not egress data except for
     analytics.
   - It conflicts with the TWG no-egress policy. Do not send TWG data to an external LLM.
   - Check with `forge eligibility`.

---

## 7. UI: UI Kit (`@forge/react`)

Docs:
- https://developer.atlassian.com/platform/forge/ui-kit/components/ (updated 10 Dec 2026; requires
  `@forge/react` 10 or later)
- Jira issue panel: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/
- Jira global page: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-global-page/
- Confluence macro: https://developer.atlassian.com/platform/forge/manifest-reference/modules/macro/

```yaml
modules:
  jira:issuePanel:
    - key: hello-world-issue-panel
      resource: main
      resolver:
        function: resolver
      render: native
      title: Hello World!
      icon: https://developer.atlassian.com/platform/forge/images/icons/issue-panel-icon.svg
  jira:globalPage:
    - key: hello-world-global-page
      resource: main
      resolver:
        function: resolver
      render: native
      title: Hello World!
  macro:                      # Confluence macro: key, resource, render, resolver, title, config...
    - key: my-macro
      resource: main
      render: native
      resolver:
        function: resolver
      title: My Macro
  function:
    - key: resolver
      handler: index.handler
resources:
  - key: main
    path: src/frontend/index.jsx
```
- Other relevant modules: `jira:issueContext` (the issue sidebar context panel),
  `confluence:globalPage`, `confluence:contentBylineItem`, `jira:adminPage` (`useAsConfig: true`)
  and `jira:projectPage` **[exact YAML for these not re-verified; same pattern]**.
- The `forge create --preset` options include `jira-global-page-issue-panel`,
  `jira-admin-page-issue-panel`, `confluence-macro-global-settings`, `rovo-agent-skill` and
  `global-ui-jira-issue-panel`.

UI Kit components available now:
- **Charts:** BarChart, DonutChart, HorizontalBarChart, StackBarChart, HorizontalStackBarChart,
  LineChart, PieChart.
- **Layout:** Box, Inline, Stack, xcss, Bleed (P).
- **Content:** DynamicTable, AdfRenderer, CodeBlock, Comment, User, UserGroup, Image, Frame
  (static HTML/JS inside UI Kit), Tile (P), Atlassian icon or tile (P).
- **Feedback:** Badge, Lozenge, SectionMessage, Spinner, ProgressBar, ProgressTracker, EmptyState,
  Tag, TagGroup, Tooltip.
- **Navigation:** Tabs, Breadcrumbs (P), Pagination (P), Router (P).
- **Overlays:** Modal, Popup (P).
- **Input:** Form, TextField, TextArea, Select, UserPicker, DatePicker, Calendar (P), TimePicker
  (P), Checkbox(Group), Radio(Group), Range, Toggle, FilePicker, FileCard, InlineEdit (P),
  Chromeless editor (P), CommentEditor (P).
- **Typography:** Heading, Text, List (P).

(P) = Preview.

Frontend pattern:
```jsx
import ForgeReconciler, { Text, BarChart } from '@forge/react';
import { invoke, view, rovo } from '@forge/bridge';
const App = () => { /* const data = await invoke('getData', {...}) */ return <Text>Hi</Text>; };
ForgeReconciler.render(<App />);
```
```js
// backend resolver
import Resolver from '@forge/resolver';
const resolver = new Resolver();
resolver.define('getData', async ({ payload, context }) => { ... });
export const handler = resolver.getDefinitions();
```

---

## 8. Jira and Confluence REST from Forge

Doc: https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestconfluence/
(`requestJira` works the same way).
```js
import api, { route } from '@forge/api';
const r = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}`);
const c = await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`);
```
- `asApp()` acts as the app user and works no matter who runs the app. Combine it with the
  Authorize API to check what the user may see.
- `asUser()` acts as the current user. It is **only available in modules that support UI Kit**,
  and a missing grant prompts the user to allow access.
- `asUser(accountId)` needs offline-impersonation scopes.
- Always build paths with the `route` template tag.
- The default Content-Type is `application/json`.

**Searching for decision pages with CQL** **[endpoint shape from general Confluence REST
knowledge; verify in the REST v1 docs]**:
```js
const cql = 'type=page AND (label="decision" OR title~"decision") AND space="ENG" ORDER BY lastmodified DESC';
await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=25`);
// or /wiki/rest/api/content/search?cql=...
```
CQL search lives on REST **v1**; v2 has no CQL search **[unverified]**.

**Confluence "decisions".**
- The ADF document format has `decisionList` and `decisionItem` nodes, with
  `attrs.state: "DECIDED"`. That is what the editor's `/decision` element produces.
- There is also the "Decision documentation" page **template**, which is usually labelled
  `decision`.
- To find decisions: fetch the body as `atlas_doc_format` and walk the nodes looking for
  `decisionItem`.
- The ADF node pages were not readable during this research **[unverified details]**.

Typical scopes: `read:jira-work`, `write:jira-work`, `read:confluence-content.all`,
`search:confluence`, `read:page:confluence` (granular v2). Run `forge lint` and it suggests any
missing scopes.

---

## 9. Distribution and Marketplace

Docs:
- https://developer.atlassian.com/platform/forge/distribute-your-apps/ (updated 30 Oct 2026)
- https://developer.atlassian.com/platform/marketplace/listing-forge-apps/
- https://developer.atlassian.com/platform/forge/developer-space/publish-developer-space/
- Approval guidelines: https://developer.atlassian.com/platform/marketplace/app-approval-guidelines

**Installation link** (required for the Codegeist submission):
1. `forge deploy -e production`
2. Go to developer.atlassian.com/console/myapps → your app → **Distribution** → Distribution
   controls → **Edit**.
3. Choose **Sharing**, not "Sharing within organization", because judges are outside your org.
   Fill in the app details and save.
4. Select the Atlassian apps it installs into. If you pick both Jira and Confluence, the site must
   have **both**.
5. Copy the installation link. The installer must be an **admin** of their site.

Without sharing, only contributors can install the app, using the CLI.

**Marketplace listing** (for the Marketplace bonus, submit the listing link or review ticket):
1. The **Developer Space must be published.** Go to Developer Console → Developer Space →
   Settings → "Make public on Marketplace" → Review & publish.
   - This needs a **billing account plus billing consent**.
   - You must accept the Marketplace Partner Agreement.
   - It cannot be undone.
2. The app must be deployed to **production**, set to **Sharing**, and assigned to that Developer
   Space.
3. Go to https://marketplace.atlassian.com/manage/apps/create and choose the Vendor (your space),
   then the Forge app.
4. Be ready to justify every scope and every remote host and the data sent to it. Fill in the
   Privacy and Security tab.
5. Review aims for a decision **within one week**.
6. A paid app needs `app.licensing.enabled: true`; a free app does not. You can test license
   states with `forge install --license active|inactive|trial` in non-production environments.

> **Conflict to plan around:** "Apps that already have a license in the app manifest **or have been
> submitted for listing on Marketplace can't be shared via installation link**; ... copy the app's
> code, create a new, unlicensed version of the app, and share this version." To go for the
> Marketplace bonus *and* give judges an installation link, register **two apps**: one for the
> listing and one, from the same code, to share. Create the shareable one first and test its link.

---

## 10. CLI workflow

Docs:
- https://developer.atlassian.com/platform/forge/cli-reference/
- https://developer.atlassian.com/platform/forge/tunneling/
- https://developer.atlassian.com/platform/forge/function-reference/nodejs-runtime/

```bash
npm i -g @forge/cli@latest          # 16.1.0 is current (8 Dec 2026); support ends 6 months after each release
forge login                          # email + API token from id.atlassian.com/manage/api-tokens
forge site provision                 # Codegeist demo site: Jira+Confluence+JSM+Rovo, 90 days, 1 per account
forge create --template rovo-agent-rovo my-agent     # Rovo agent template (tutorial; CLI >= 10.8.0)
forge create --template blank my-app                 # then `forge module add` for rovo:mcp etc.
forge create --preset rovo-agent-skill my-app        # preset: agent + skill
forge lint [--fix]
forge deploy                         # default env = development; -e staging | -e production
forge install --demo-site            # Codegeist: install on your provisioned site
forge install --site <x>.atlassian.net --product jira [-e production]
forge install --upgrade              # after scope/permission changes
forge tunnel                         # live local code; manifest changes still need deploy
forge logs [-e production]
forge eligibility [-e production]    # Runs on Atlassian eligibility check
forge variables set [--encrypt] KEY value [-e env]
forge settings set non-interactive off   # CLI auto-enables non-interactive when run by Claude Code
```

Environments:
- `development` is the default. `staging` and `production` are also available, and you can create
  custom environments.
- Each environment has its own installs and its own storage.
- Share and list from **production**.

**Non-interactive mode** is on automatically when an AI agent such as Claude Code runs the CLI.
Missing inputs then fail with `MISSING_INPUT`. Pass flags such as `--site`, `--product` and
`--environment` explicitly. Secrets go through `--read-*` on stdin.

**Runtimes:**
```yaml
app:
  id: ari:cloud:ecosystem::app/<uuid>
  runtime:
    name: nodejs24.x      # nodejs22.x | nodejs24.x | nodejs26.x (26 = "recommended", needs CLI >= 16.1.0)
    memoryMB: 256         # 128–1024, default 512
    architecture: arm64
```
- Node 20 reached end of life on 30 Apr 2026. The tutorials still scaffold `nodejs24.x`.
- Each invocation gets 512 MB.
- Only HTTPS egress is allowed.
- Always `await` your promises. Unawaited work may run during a *later* invocation, possibly for
  another tenant.

**Tunnel limits:**
- Manifest edits need `forge deploy`.
- Logs while tunnelling do not appear in `forge logs`.
- Tunnelled functions never time out.
- It uses Cloudflare, so a VPN or firewall can block it.
- Deploy at least once before tunnelling.

---

## 11. Codegeist 2026 specifics

Sources: https://codegeist2026.devpost.com/, `/resources`, `/updates`.

- **Deadline:** **22 Dec 2026, 3:00pm EST**.
- **Requirement:** a Forge app that integrates at least one of Jira, Confluence, JSM, Bitbucket,
  Teamwork Graph or Rovo.
- **Categories:** Software Teams, Business Teams, Specialized Industries.
- **What to submit:**
  - an **installation link** with instructions ("Start sharing your app");
  - a **public YouTube video under 5 minutes** showing the app and the bonus features;
  - the category and bonus prizes you are entering;
  - an explanation of how the app meets the technology requirement.
- **Judging:** five criteria at 20% each.
  - **Technological Implementation:** non-trivial, not a hardcoded demo path.
  - **Design:** a complete product experience.
  - **Potential Impact:** a specific real problem and audience.
  - **Innovation.**
  - **Presentation:** an end-to-end video that covers what, who and why.
- **Bonus prizes** (6 winners × $1,500 each):
  - **Best Agents:** an app with `rovo:agent`, `rovo:agentConnector`, or reusable `rovo:skill` and
    `action` modules.
  - **Best MCP:** "exposes tools via the Rovo MCP server using the rovo:mcp module". Optionally
    publish skill.md files for third-party agents.
  - **Best TWG:** "connects data into the graph and/or consumes data from the TWG API".
  - **Best Marketplace:** published or submitted for listing. Provide the listing link or the
    **review ticket** link. Devpost tip: "Submit your listing early so the review ticket link is…"
    (the rest of the post was cut off).
- **Video tips** (update 47934): show the real app working inside the Atlassian product. Call out
  how you use Forge and any bonus features. Upload early.
- **Dev site:** use `forge site provision`, not a normal trial, because standard trials may lack
  Rovo.
- **Recommended starters:**
  - Rovo, Jira and Confluence example app indexes.
  - dugaldmorrow/forge-ai-basics, forge-bulk-issue-ops and forge-ai-sprint-builder.
  - atlassian-labs/explore-forge-remote-agent.
  - bitbucket.org/atlassian/forge-teamwork-graph-examples.
- **Help:** community.developer.atlassian.com, tag `codegeist-2026`.

---

## Gotchas and unknowns

1. **A Marketplace submission blocks installation links** for that app. Keep a second, unlicensed
   app ID for the judges' link (§9). Publishing a Developer Space needs a billing account and is
   permanent.
2. **Judges install on their own sites.**
   - TWG scopes need an **org admin** to install.
   - TWG connectors need an admin to click **Connect** in admin.atlassian.com.
   - External MCP access needs an admin to turn on tools.
   - Write these steps into the submission instructions.
   - Judges' sites may also **lack Rovo**. Show everything in the video as a fallback.
3. **Agent connector in non-production environments** fails for users who are not contributors.
   Share the **production** deployment. The remote A2A server must be hosted publicly and stay up
   through judging.
4. **TWG missing scope = silent empty result.** Declare a scope for every hop. There is a 50-scope
   cap. Raw Cypher is closed to new apps, so use curated or persisted queries. Persisted queries
   take about 1 minute to propagate and are registered per app, so register them for **both** app
   IDs if you run two.
5. **There is no TWG "decision" object type.** Model decisions from Confluence pages (ADF
   `decisionItem`, the decision template or labels), from Focus change proposals, or from your own
   storage. You can also ingest them as `atlassian:document` through a connector, which only works
   for Jira installs.
6. **TWG connector is Jira-only; the TWG API is Jira and Confluence only.** An app that needs both
   products must be multi-app compatible (Preview). Multi-app apps can only be listed as **paid**
   on Marketplace, because free listings are not supported for them.
7. **Automation-triggered agents skip CREATE, UPDATE, DELETE and TRIGGER actions.** Use `GET` for
   anything an automation should run.
8. **Action inputs come from the LLM.** Cross-check them against `payload.context` and use
   `context.accountId` for authorisation.
9. **Forge LLM costs real money** with no free tier and no Codegeist credits. External LLM egress
   breaks Runs on Atlassian and the TWG egress policy. Prefer Rovo.
10. **`app.rovo` metadata becomes mandatory from 5 Jan 2027** for skills and MCP. Add it now:
    skill names must be 55 characters or fewer and the tag 8 or fewer.
11. **Forge SQL schema** does not exist until the migration trigger has run. Run migrations on first
    use too.
12. The CLI turns on **non-interactive mode** when Claude Code runs it, so always pass explicit
    flags.
13. **Unverified items:**
    - whether Rovo shows a confirmation prompt for CREATE and UPDATE actions;
    - the `graph:connector` release phase;
    - the exact CQL endpoint and the v1 versus v2 split;
    - the exact ADF decision attributes;
    - the `kvs.entity` API details;
    - whether a recording or slides from the 3 Dec remote-agents session are posted. Check the
      ACE event page or YouTube @AtlassianDeveloper.
14. **Forge Realtime is EAP.** Codegeist promotes it, but do not depend on it.
