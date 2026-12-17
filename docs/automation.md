# Automatic comment: Jira automation recipe

This rule posts a Precedent context brief as a comment when work starts on a work item. The brief lists conflicting decisions, related decisions, who to loop in, and related work. The developer sees what the team already decided before writing code.

Rovo agents started by automation only run GET actions. `check-precedent` is a GET action, so the agent can run it. `record-decision` is CREATE, so the rule can never write to the decision log.

## Before you start

- Precedent is installed and the Precedent agent is enabled in Rovo (Rovo Chat, agent selector, Browse agents, Precedent, Enable).
- You are a Jira project admin, or have Studio access to create automation flows.
- Rovo is connected to automation. The first time you add **Use Rovo agent**, Jira asks you to connect it. Accept.

## Build the rule

Go to **Project settings → Automation → Create rule** (or **Studio → Automation → Create flow**).

### 1. Trigger: pick one

| When you want the brief | Trigger | Settings |
|---|---|---|
| When work starts (used in the demo) | **Work item transitioned** | To status: `In Progress` |
| On assignment | **Work item assigned** | none |
| On request, by label | **Work item field value changed** | Fields to monitor: `Labels`. Then add the condition below |

For the label trigger, add a condition so the rule only fires when the label is present:

- **Condition: Work item fields condition**. Field `Labels`, condition `contains any of`, value `precedent-check`.

One rule is usually enough. The label trigger is the least noisy, because it only runs when someone asks.

### 2. Action: Use Rovo agent (shown as **Use agent** in newer Jira)

- **Agent:** Precedent
- **Let this agent take actions:** leave it off. Precedent only needs the read action `check-precedent` here.
- **Prompt:**

  ```
  This runs from Jira automation and nobody can answer questions.
  Run a precedent check on work item {{issue.key}} ("{{issue.summary}}").
  Call check-precedent with issueKey {{issue.key}}.
  Reply with only the context brief, formatted as a Jira comment:
  start with "Precedent check: <VERDICT>", then conflicts, related decisions
  (cite DEC-<id>, linked only if the result has a link), who to loop in, related work, and one next step.
  Keep it under 200 words. Do not ask questions.
  ```

The `{{issue.key}}` and `{{issue.summary}}` smart values still work in Jira's new "work item" wording.

### 3. Action: Comment on work item

- **Comment:**

  ```
  {{agentResponse}}
  ```

`{{agentResponse}}` is the agent's reply as rich-text Markdown. Use `{{agentResponse.adf}}` if the comment field needs Atlassian Document Format, or `{{agentResponse.wiki}}` for legacy wiki markup.

Optional: set **Comment visibility** to an internal role or group if the brief should stay internal.

### 4. Optional: remove the label

For the label trigger, add **Edit work item fields**, `Labels`, remove `precedent-check`. The team can add the label again to ask for a fresh check.

### 5. Name and turn on

Name the rule **Precedent check**, set the actor to **Automation for Jira**, and turn it on.

## Test it

1. Open a work item whose summary matches a recorded decision. The demo data has one, for example a ticket that proposes MongoDB for billing.
2. Add the `precedent-check` label, or assign the work item, or move it to In Progress.
3. Within about 30 seconds a comment appears that starts with `Precedent check: CONFLICT` and cites the conflicting DEC-<id>.
4. Open **Rule details → Audit log** if no comment appears. A failed **Use Rovo agent** step usually means Rovo is not connected to automation or the agent is not enabled.

Each automated check counts towards "Conflicts caught early" on the Decision Log's Insights tab when it flags a conflict.

## Limits

- Automation agents skip CREATE, UPDATE, DELETE and TRIGGER actions, so this rule only reads.
- Automation and Rovo usage counts towards your site's automation and Rovo limits.
- The agent answers in the language of the prompt.

Sources: [Automate Rovo agents](https://support.atlassian.com/rovo/docs/agents-in-automations/), [Configure the Use agent action](https://support.atlassian.com/cloud-automation/docs/tips-to-configure-the-action-use-rovo-agent/), [Rovo agent smart values](https://support.atlassian.com/cloud-automation/docs/automation-smart-values-rovo-agents/).
