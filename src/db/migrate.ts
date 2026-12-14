// The app's single migrationRunner. Run from the scheduled trigger and lazily on first use.
import { migrationRunner, sql } from '@forge/sql';

const runner = migrationRunner
  .enqueue('v001_create_decisions', `CREATE TABLE IF NOT EXISTS decisions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  statement TEXT NOT NULL,
  rationale TEXT,
  status VARCHAR(16) NOT NULL,
  tags VARCHAR(512) DEFAULT '',
  owner_account_id VARCHAR(128),
  source_type VARCHAR(16),
  source_key VARCHAR(64),
  source_url VARCHAR(1024),
  superseded_by INT NULL,
  created_by VARCHAR(128),
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
)`)
  .enqueue('v002_create_suggestions', `CREATE TABLE IF NOT EXISTS suggestions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  issue_key VARCHAR(64) NOT NULL,
  comment_id VARCHAR(64),
  author_account_id VARCHAR(128),
  excerpt TEXT NOT NULL,
  detected_status VARCHAR(16) NOT NULL,
  confidence DOUBLE NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT 'NEW',
  created_at DATETIME NOT NULL,
  UNIQUE KEY uniq_comment (issue_key, comment_id)
)`)
  .enqueue('v003_create_checks', `CREATE TABLE IF NOT EXISTS checks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  issue_key VARCHAR(64) NOT NULL,
  top_decision_id INT NULL,
  conflict TINYINT NOT NULL DEFAULT 0,
  via VARCHAR(16) NOT NULL,
  created_at DATETIME NOT NULL
)`)
  .enqueue('v004_index_decisions_status', 'CREATE INDEX idx_decisions_status ON decisions (status)')
  .enqueue('v005_index_suggestions_state', 'CREATE INDEX idx_suggestions_state ON suggestions (state)');

export async function runMigrations(): Promise<string[]> {
  return runner.run();
}

let ready: Promise<void> | null = null;

/** Run migrations once per invocation (warm containers reuse the result). Retries after a failure. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = runner.run().then(() => undefined, (e) => { ready = null; throw e; });
  }
  return ready;
}

/** Parameterised query after the schema exists. */
/** Log the details @forge/sql keeps off the message (code, suggestion, context), then rethrow. */
function logSqlError(where: string, text: string, e: unknown): never {
  const err = e as { code?: string; suggestion?: string; context?: unknown; migrationName?: string; cause?: unknown; message?: string };
  console.error(`sql ${where} failed`, JSON.stringify({
    message: err?.message, code: err?.code, suggestion: err?.suggestion, context: err?.context,
    migration: err?.migrationName, cause: (err?.cause as { message?: string; code?: string; context?: unknown }) ?? undefined,
    sql: text.replace(/\s+/g, ' ').slice(0, 200),
  }));
  throw e;
}

export async function query<T>(text: string, ...params: unknown[]): Promise<T[]> {
  await ensureSchema().catch((e) => logSqlError('migrate', 'ensureSchema', e));
  const res = await sql.prepare<T>(text).bindParams(...params).execute().catch((e) => logSqlError('query', text, e));
  return (res.rows ?? []) as T[];
}

export async function exec(text: string, ...params: unknown[]): Promise<{ insertId: number; affectedRows: number }> {
  await ensureSchema().catch((e) => logSqlError('migrate', 'ensureSchema', e));
  const res = await sql.prepare<{ insertId: number; affectedRows: number }>(text).bindParams(...params).execute().catch((e) => logSqlError('exec', text, e));
  const rows = res.rows as unknown as { insertId?: number; affectedRows?: number };
  return { insertId: Number(rows?.insertId ?? 0), affectedRows: Number(rows?.affectedRows ?? 0) };
}

/** JS Date -> MySQL DATETIME (UTC). */
export function toSqlDate(d: Date = new Date()): string {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/** MySQL DATETIME (string or Date) -> ISO 8601 UTC. */
export function fromSqlDate(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string' && v) {
    const s = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(v) ? `${v.replace(' ', 'T')}${/Z|[+-]\d\d:?\d\d$/.test(v) ? '' : 'Z'}` : v;
    const t = Date.parse(s);
    return Number.isFinite(t) ? new Date(t).toISOString() : v;
  }
  return new Date(0).toISOString();
}

/** Forge SQL rejects bound LIMIT/OFFSET params, so these are inlined: clamp to a safe non-negative integer first. */
export function sqlInt(n: unknown, max = 10000): number {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : 0;
}
