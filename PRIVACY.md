# Privacy policy

_Last updated: 14 December 2026_

This policy covers the Precedent app for Jira ("the app"), built on Atlassian Forge by Mohammed Firdous ("the developer").

## Summary

Precedent runs entirely on Atlassian's cloud. It does not send data to any server outside Atlassian, and the developer has no copy of your data.

## What the app stores

All data is stored in Atlassian Forge storage (Forge SQL and the Forge key-value store), inside your Atlassian site's installation:

- **Decisions** your team records: title, statement, rationale, tags, status, the source work item key and link, and the Atlassian account ID of the owner and of the person who recorded it.
- **Suggested decisions** found in Jira comments: the work item key, comment ID, the comment author's Atlassian account ID, and a short excerpt of the comment.
- **A log of checks**: the work item key, the top matching decision, whether a conflict was found, and where the check came from (panel, agent or MCP). No user identity is stored in this log.
- **Settings and sync state**: whether comment scanning is on, and the Teamwork Graph connection ID and last sync time.

## What the app reads

To check a work item, the app reads that item and its comments through Jira's APIs. It also reads related items, goals, and people and their teams through Atlassian's Teamwork Graph. Users see only what their own Jira permissions allow.

## Teamwork Graph

If a site admin connects the "Precedent decisions" connector, each decision is also written to Atlassian's Teamwork Graph so that Rovo Search and Chat can find it. This data stays within Atlassian. Disconnecting the connector stops the sync.

## AI features

The app makes no calls to outside AI services. Rovo (Atlassian's AI) writes the agent's answers using data the app supplies, under Atlassian's own terms.

## Logs

The app writes operational logs (for example, error messages and work item keys) to Atlassian's Forge logging. The developer can see these logs only if your site admin allows log access in Atlassian Administration.

## Retention and deletion

- Data stays until your team deletes it in the app, or until the app is uninstalled.
- When the app is uninstalled, Atlassian deletes its Forge storage for that installation, following Atlassian's Forge data retention rules.

## Contact

Questions or requests: open an issue at <https://github.com/mohammedfirdouss/precedent/issues>.
