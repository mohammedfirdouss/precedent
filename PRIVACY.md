# Privacy policy

_Last updated: 17 December 2026_

This policy covers the Precedent app for Jira ("the app"), built on Atlassian Forge by Mohammed Firdous ("the developer").

## Summary

Precedent runs entirely on Atlassian's cloud. It does not send data to any server outside Atlassian, and the developer keeps no copy of your data. The developer can see the app's operational logs (see Logs).

## What the app stores

All data is stored in Atlassian Forge storage (Forge SQL and the Forge key-value store), inside your Atlassian site's installation:

- **Decisions** your team records: title, statement, rationale, tags, status, the source work item key and link, and the Atlassian account ID of the owner and of the person who recorded it.
- **Suggested decisions** found in Jira comments: the work item key, comment ID, the comment author's Atlassian account ID, and a short excerpt of the comment. Names in @mentions are replaced with "@user" before the excerpt is saved. Names typed as ordinary text are not detected.
- **A log of checks**: the work item key, the top matching decision, whether a conflict was found, and where the check came from (panel, agent, automation or MCP). No user identity is stored in this log.
- **Settings and sync state**: whether comment scanning is on, and the Teamwork Graph connection ID and last sync time.

## What the app reads

To check a work item, the app reads that item and its comments through Jira's APIs. It also reads related items, goals, and people and their teams through Atlassian's Teamwork Graph.

## Who can see what

- **Recorded decisions are shared.** Everyone who can use the app on your site can see every recorded decision, including its source work item key, whatever project it came from. Don't record a decision that the whole site shouldn't see.
- **Work items and suggestions follow Jira permissions.** The app checks work items, and shows suggested decisions taken from comments, only for people who can open the work item in Jira. Accepting a suggestion records it as a shared decision.

## Teamwork Graph

If a site admin connects the "Precedent decisions" connector, each decision is also written to Atlassian's Teamwork Graph so that Rovo Search and Chat can find it. Synced decisions are visible to everyone on the site. This data stays within Atlassian. Disconnecting the connector stops the sync.

## AI features

The app makes no calls to outside AI services. Rovo (Atlassian's AI) writes the agent's answers using data the app supplies, under Atlassian's own terms.

## Logs

The app writes operational logs (for example, error messages and work item keys) to Atlassian's Forge logging. The developer can see these logs by default. A site admin can turn this off in Atlassian Administration, under Connected apps → Precedent → Logs access.

## Retention and deletion

- Comments limited to a role or group are never saved as suggestions.
- Data stays until the app is uninstalled. The app can mark a decision as superseded and dismiss a suggestion, but it has no button to delete them.
- After the app is uninstalled, Atlassian keeps its Forge storage for a short retention period (28 days at the time of writing) and then deletes it.

## Contact

Questions or requests: open an issue at <https://github.com/mohammedfirdouss/precedent/issues>.
