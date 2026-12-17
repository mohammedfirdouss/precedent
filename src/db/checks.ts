// Audit of precedent checks; feeds the "Conflicts caught early" stat.
import { exec, query, toSqlDate } from './migrate';

export type Via = 'PANEL' | 'AGENT' | 'MCP' | 'AUTOMATION';

export async function recordCheck(issueKey: string, topDecisionId: number | null, conflict: boolean, via: Via): Promise<void> {
  await exec('INSERT INTO checks (issue_key, top_decision_id, conflict, via, created_at) VALUES (?, ?, ?, ?, ?)', issueKey, topDecisionId, conflict ? 1 : 0, via, toSqlDate());
}

export async function checkTotals(): Promise<{ checks: number; conflictsFlagged: number }> {
  // A conflict counts once per issue, however often the panel is opened.
  const [r] = await query<{ n: number; c: number | null }>('SELECT COUNT(*) AS n, COUNT(DISTINCT CASE WHEN conflict = 1 THEN issue_key END) AS c FROM checks');
  return { checks: Number(r?.n ?? 0), conflictsFlagged: Number(r?.c ?? 0) };
}
