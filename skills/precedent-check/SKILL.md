---
name: precedent-check
description: Check a Jira work item, design idea or technical choice against the team's recorded decisions before work starts. Use when someone is about to build, estimate, plan or review a work item, proposes an approach ("let's switch to X"), or asks what was already decided, rejected or superseded, and who to loop in.
allowed-tools: check-precedent search-decisions get-decision who-knows
---

# Check before you build

Teams re-argue settled decisions and rebuild approaches they already rejected. This procedure finds the relevant record first, so the conversation starts from what the team knows.

## Procedure

1. **Find the subject.**
   - A work item is in view or named (ENG-42, a Jira link): use its key.
   - Only a topic or proposed approach ("move billing to MongoDB"): use that phrase.
   - Neither: ask the user which work item or topic to check. Skip the question when running in automation and stop with "Precedent check: nothing to check."

2. **Run the check.**
   - For a work item, call `check-precedent` with `issueKey`. Omit `issueKey` when the work item is the one in view.
   - For a topic, call `search-decisions` with a short keyword `query` (two to five words, the nouns that matter). If the user asks what was ruled out, add `status: REJECTED`.

3. **Look for conflicts first.**
   - `check-precedent` returns `verdict` and a `conflicts` list. Every conflict is reported, with its `reason`.
   - From `search-decisions`, treat a REJECTED decision about the same approach as a conflict. Treat a DECIDED decision that picks a different option for the same choice as a conflict too, for example DECIDED "use Postgres" against a plan to adopt MongoDB.
   - A SUPERSEDED decision is never a conflict on its own. Follow `supersededBy` with `get-decision` and judge the replacement.

4. **Read the full record when it matters.** If a conflict or top match has a clipped rationale, or the user asks why, call `get-decision` with its id (for example `DEC-7`).

5. **Find the people.** Use `loopIn` from `check-precedent`. For a topic search, call `who-knows` with the topic. Name the decision owners first.

6. **Report.**
   - First line: `Verdict: CONFLICT`, `CHECK` or `CLEAR` for the subject.
   - Conflicts, then related decisions. Cite each as DEC-<id> with its title, status, owner and date. Link it only when the result has a `link`; never build one.
   - Who to loop in, and why.
   - One next step: talk to the owner (CONFLICT), read the related decisions (CHECK), or go ahead and record the decision once made (CLEAR).

## Rules

- Never state a decision that no tool returned. "Nothing on record" is a valid and useful answer.
- Quote the decision's own `reason` or rationale instead of inventing one.
- An action that returns `ok: false` carries an `error` that says what to do. Follow it and do not guess inputs.
- This skill only reads. Recording a new decision is a separate step that needs the user's explicit confirmation.

## Example

User: "I'm picking up ENG-42, switching billing storage to MongoDB."

1. `check-precedent` with `issueKey: ENG-42` returns `verdict: CONFLICT` and a conflict with DEC-7 (REJECTED: MongoDB for billing).
2. `get-decision` with `DEC-7` returns the rationale, which is that billing needs multi-row transactions.
3. Reply:

   **Verdict: CONFLICT** for ENG-42
   - ⚠ DEC-7 *MongoDB for billing* was REJECTED by Ada on 2026-03-02. Billing needs multi-row transactions.
   - Loop in Ada (owner of DEC-7).
   - Next step: talk to Ada before starting. If the reasons changed, record a new decision that supersedes DEC-7.
