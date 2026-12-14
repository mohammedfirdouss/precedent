// Suggested decisions harvested from comments.
import type { DecisionStatus, Suggestion } from '../types';
import { exec, fromSqlDate, query, sqlInt, toSqlDate } from './migrate';

interface SuggestionRow {
  id: number; issue_key: string; comment_id: string | null; author_account_id: string | null; excerpt: string;
  detected_status: string; confidence: number; state: string; created_at: unknown;
}

function rowToSuggestion(r: SuggestionRow): Suggestion {
  return {
    id: Number(r.id),
    issueKey: r.issue_key,
    commentId: r.comment_id ?? null,
    authorAccountId: r.author_account_id ?? null,
    excerpt: r.excerpt,
    detectedStatus: r.detected_status as DecisionStatus,
    confidence: Number(r.confidence),
    state: (['NEW', 'ACCEPTED', 'DISMISSED'].includes(r.state) ? r.state : 'NEW') as Suggestion['state'],
    createdAt: fromSqlDate(r.created_at),
  };
}

const COLS = 'id, issue_key, comment_id, author_account_id, excerpt, detected_status, confidence, state, created_at';

/** Insert unless this (issue, comment) pair was already suggested. Returns true when a row was added. */
export async function insertSuggestion(s: { issueKey: string; commentId: string | null; authorAccountId: string | null; excerpt: string; detectedStatus: DecisionStatus; confidence: number }, createdAt?: Date): Promise<boolean> {
  const r = await exec(
    `INSERT IGNORE INTO suggestions (issue_key, comment_id, author_account_id, excerpt, detected_status, confidence, state, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'NEW', ?)`,
    s.issueKey, s.commentId, s.authorAccountId, s.excerpt, s.detectedStatus, s.confidence, toSqlDate(createdAt ?? new Date()),
  );
  return r.affectedRows > 0;
}

export async function listSuggestionRows(state?: Suggestion['state'], limit = 200): Promise<Suggestion[]> {
  const rows = state
    ? await query<SuggestionRow>(`SELECT ${COLS} FROM suggestions WHERE state = ? ORDER BY created_at DESC, id DESC LIMIT ${sqlInt(limit)}`, state)
    : await query<SuggestionRow>(`SELECT ${COLS} FROM suggestions ORDER BY created_at DESC, id DESC LIMIT ${sqlInt(limit)}`);
  return rows.map(rowToSuggestion);
}

export async function getSuggestion(id: number): Promise<Suggestion | null> {
  const rows = await query<SuggestionRow>(`SELECT ${COLS} FROM suggestions WHERE id = ?`, id);
  return rows[0] ? rowToSuggestion(rows[0]) : null;
}

export async function setSuggestionState(id: number, state: Suggestion['state']): Promise<void> {
  await exec('UPDATE suggestions SET state = ? WHERE id = ?', state, id);
}

export async function countOpenSuggestions(): Promise<number> {
  const [r] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM suggestions WHERE state = 'NEW'");
  return Number(r?.n ?? 0);
}
