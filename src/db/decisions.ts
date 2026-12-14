// Decisions table: row mapping and parameterised queries.
import type { Decision, DecisionInput, DecisionStatus } from '../types';
import { exec, fromSqlDate, query, toSqlDate } from './migrate';

export const STATUSES: DecisionStatus[] = ['DECIDED', 'REJECTED', 'SUPERSEDED', 'PROPOSED'];
export const LEDGER_CAP = 2000;

export interface DecisionRow {
  id: number; title: string; statement: string; rationale: string | null; status: string; tags: string | null;
  owner_account_id: string | null; source_type: string | null; source_key: string | null; source_url: string | null;
  superseded_by: number | null; created_by: string | null; created_at: unknown; updated_at: unknown;
}

export function normalizeTags(tags: unknown): string[] {
  const list = Array.isArray(tags) ? tags : typeof tags === 'string' ? tags.split(',') : [];
  const out = list.map((t) => String(t).trim().toLowerCase().replace(/^#/, '').replace(/[,\s]+/g, '-')).filter(Boolean);
  return [...new Set(out)].slice(0, 20);
}

export function rowToDecision(r: DecisionRow): Decision {
  return {
    id: Number(r.id),
    title: r.title,
    statement: r.statement,
    rationale: r.rationale ?? '',
    status: (STATUSES as string[]).includes(r.status) ? (r.status as DecisionStatus) : 'DECIDED',
    tags: normalizeTags(r.tags ?? ''),
    ownerAccountId: r.owner_account_id ?? null,
    sourceType: r.source_type ?? 'MANUAL',
    sourceKey: r.source_key ?? null,
    sourceUrl: r.source_url ?? null,
    supersededBy: r.superseded_by == null ? null : Number(r.superseded_by),
    createdBy: r.created_by ?? null,
    createdAt: fromSqlDate(r.created_at),
    updatedAt: fromSqlDate(r.updated_at),
  };
}

const COLS = 'id, title, statement, rationale, status, tags, owner_account_id, source_type, source_key, source_url, superseded_by, created_by, created_at, updated_at';

export async function insertDecision(input: DecisionInput, actor: string | null, createdAt?: Date): Promise<Decision> {
  const now = toSqlDate(createdAt ?? new Date());
  const r = await exec(
    `INSERT INTO decisions (title, statement, rationale, status, tags, owner_account_id, source_type, source_key, source_url, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.title, input.statement, input.rationale ?? '', input.status ?? 'DECIDED', normalizeTags(input.tags).join(','),
    input.ownerAccountId ?? actor ?? null, input.sourceType ?? 'MANUAL', input.sourceKey ?? null, input.sourceUrl ?? null,
    actor, now, now,
  );
  const d = await getDecisionById(r.insertId);
  if (!d) throw new Error('Decision was not saved');
  return d;
}

export async function getDecisionById(id: number): Promise<Decision | null> {
  const rows = await query<DecisionRow>(`SELECT ${COLS} FROM decisions WHERE id = ?`, id);
  return rows[0] ? rowToDecision(rows[0]) : null;
}

export async function findDecisionIdByTitle(title: string): Promise<number | null> {
  const rows = await query<{ id: number }>('SELECT id FROM decisions WHERE title = ? LIMIT 1', title);
  return rows[0] ? Number(rows[0].id) : null;
}

/** The whole ledger, newest first, capped. Ranking happens in memory. */
export async function loadLedger(cap = LEDGER_CAP): Promise<Decision[]> {
  const rows = await query<DecisionRow>(`SELECT ${COLS} FROM decisions ORDER BY updated_at DESC, id DESC LIMIT ?`, cap);
  return rows.map(rowToDecision);
}

export async function pageDecisions(f: { status?: DecisionStatus; tag?: string; offset: number; limit: number }): Promise<{ items: Decision[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.status) { where.push('status = ?'); params.push(f.status); }
  if (f.tag) { where.push("CONCAT(',', tags, ',') LIKE ?"); params.push(`%,${normalizeTags([f.tag])[0] ?? ''},%`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [count] = await query<{ n: number }>(`SELECT COUNT(*) AS n FROM decisions ${w}`, ...params);
  const rows = await query<DecisionRow>(`SELECT ${COLS} FROM decisions ${w} ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`, ...params, f.limit, f.offset);
  return { items: rows.map(rowToDecision), total: Number(count?.n ?? 0) };
}

export async function setStatus(id: number, status: DecisionStatus, supersededBy: number | null): Promise<void> {
  await exec('UPDATE decisions SET status = ?, superseded_by = ?, updated_at = ? WHERE id = ?', status, supersededBy, toSqlDate(), id);
}

export async function countByStatus(): Promise<{ status: string; n: number }[]> {
  return query('SELECT status, COUNT(*) AS n FROM decisions GROUP BY status');
}

export async function allTags(): Promise<string[]> {
  const rows = await query<{ tags: string | null }>("SELECT tags FROM decisions WHERE tags <> '' LIMIT ?", LEDGER_CAP);
  return rows.flatMap((r) => normalizeTags(r.tags ?? ''));
}

export async function perMonth(months = 12): Promise<{ month: string; count: number }[]> {
  const rows = await query<{ month: string; n: number }>(
    "SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS n FROM decisions WHERE created_at >= ? GROUP BY month ORDER BY month",
    toSqlDate(new Date(Date.now() - months * 31 * 86_400_000)),
  );
  return rows.map((r) => ({ month: String(r.month), count: Number(r.n) }));
}
