// Rovo action and MCP tool handlers. Inputs come from an LLM, so every handler parses them here
// and trusts only the platform's context and runtime for identity, never the payload.
import { __getRuntime } from '@forge/api';
import {
  checkPrecedent,
  getDecision,
  listSuggestions,
  recordDecision,
  searchDecisions,
  whoKnows,
} from './services';
import { isDemo, realSourceKey } from './core/source';
import { needsConsent, NotFoundError } from './errors';
import type { Decision, DecisionStatus, Person, RankedDecision } from './types';

type Payload = Record<string, unknown> & { context?: InvocationContext };
interface InvocationContext {
  cloudId?: string;
  moduleKey?: string;
  jira?: { url?: string; issueKey?: unknown; projectKey?: string };
  [k: string]: unknown;
}
type Context = { accountId?: string; principal?: { accountId?: string }; [k: string]: unknown } | undefined;
type Via = 'AGENT' | 'MCP' | 'AUTOMATION';

const MAX_MARKDOWN = 2500;
const ISSUE_KEY = /\b([A-Z][A-Z0-9_]{0,19}-[1-9]\d{0,8})\b/;
const STATUS_ALIASES: Record<string, DecisionStatus> = {
  DECIDED: 'DECIDED', ACCEPTED: 'DECIDED', APPROVED: 'DECIDED', AGREED: 'DECIDED',
  REJECTED: 'REJECTED', DECLINED: 'REJECTED', 'DECIDED AGAINST': 'REJECTED',
  SUPERSEDED: 'SUPERSEDED', REPLACED: 'SUPERSEDED', DEPRECATED: 'SUPERSEDED',
  PROPOSED: 'PROPOSED', DRAFT: 'PROPOSED', PROPOSAL: 'PROPOSED',
};

class InputError extends Error {}

/** The invoking user. Forge documents `principal.accountId` for functions and `accountId` for Rovo actions. */
export function callerId(context: Context): string | undefined {
  const id = context?.principal?.accountId ?? context?.accountId;
  if (typeof id === 'string' && id) return id;
  try { return __getRuntime().aaid || undefined; } catch { return undefined; }
}

export function parseIssueKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().toUpperCase().match(ISSUE_KEY);
  return m ? m[1] : null;
}

export function parseDecisionId(raw: unknown): number | null {
  const s = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  const m = s.match(/^(?:DEC[\s_-]*|#)?0*(\d{1,9})$/i);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function parseStatus(raw: unknown): DecisionStatus | null {
  if (typeof raw !== 'string') return null;
  return STATUS_ALIASES[raw.trim().toUpperCase().replace(/[_-]+/g, ' ')] ?? null;
}

export function parseTags(raw: unknown): string[] {
  const parts = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,;\n]/) : [];
  const tags = parts
    .filter((t): t is string => typeof t === 'string')
    .map((t) => Array.from(t.toLowerCase().replace(/^[\s#]+/, '').trim().replace(/\s+/g, '-')).slice(0, 40).join(''))
    .filter(Boolean);
  return [...new Set(tags)].slice(0, 10);
}

export function parseLimit(raw: unknown, fallback: number, max: number): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw.trim()) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(1, Math.floor(n))) : fallback;
}

function text(raw: unknown, max: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : '';
}

function clip(s: string | null | undefined, max: number): string {
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function contextIssueKey(payload: Payload): string | null {
  const jira = payload.context?.jira;
  return parseIssueKey(jira?.issueKey) ?? parseIssueKey(typeof jira?.url === 'string' ? jira.url.match(/\/browse\/([^/?#]+)/)?.[1] : null);
}

// Forge does not document an invocation-source field, so this looks for any MCP or automation
// marker the platform may pass and falls back to AGENT. It only labels the audit row.
export function detectVia(payload: Payload, context: Context): Via {
  const values: unknown[] = [];
  for (const obj of [payload.context, context]) {
    if (!obj || typeof obj !== 'object') continue;
    for (const [k, v] of Object.entries(obj)) {
      values.push(k);
      if (typeof v === 'string' && !/^https?:/i.test(v)) values.push(v);
      else if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const [k2, v2] of Object.entries(v)) {
          values.push(k2);
          if (typeof v2 === 'string' && !/^https?:/i.test(v2)) values.push(v2);
        }
      }
    }
  }
  const blob = values.filter((v): v is string => typeof v === 'string').join(' ').toLowerCase();
  if (/\bmcp\b|mcp[-_:]|rovo:mcp/.test(blob)) return 'MCP';
  if (/automation/.test(blob)) return 'AUTOMATION';
  return 'AGENT';
}

function decisionRef(id: number | null): string | null {
  return id == null ? null : `DEC-${id}`;
}

function compactDecision(d: Decision, detail = false) {
  return {
    id: decisionRef(d.id),
    title: clip(d.title, 160),
    status: d.status,
    statement: clip(d.statement, detail ? 2000 : 280),
    rationale: clip(d.rationale, detail ? 2000 : 280),
    tags: d.tags,
    ownerAccountId: d.ownerAccountId,
    decidedOn: d.createdAt?.slice(0, 10) ?? null,
    sourceKey: realSourceKey(d),
    link: d.sourceUrl,
    ...(d.sourceType === 'DEMO' ? { sample: true } : {}),
    supersededBy: decisionRef(d.supersededBy),
  };
}

function compactRanked(r: RankedDecision) {
  return { ...compactDecision(r.decision), score: Math.round(r.score * 100) / 100, conflict: r.conflict, reason: clip(r.reason, 200) };
}

function compactPerson(p: Person) {
  return { accountId: p.accountId, displayName: p.displayName ?? null, why: clip(p.why, 160) };
}

type Result = Record<string, unknown>;

function action(name: string, run: (payload: Payload, context: Context) => Promise<Result>) {
  return async (payload: unknown, context: unknown): Promise<Result> => {
    const p = (payload && typeof payload === 'object' ? payload : {}) as Payload;
    try {
      return { ok: true, ...(await run(p, context as Context)) };
    } catch (err) {
      if (err instanceof InputError || err instanceof NotFoundError) return { ok: false, error: err.message };
      if (needsConsent(err)) throw err;
      console.error(`[precedent] ${name} failed`, err);
      return {
        ok: false,
        error: `Precedent could not complete ${name} right now. Tell the user the decision log is temporarily unavailable and do not guess at past decisions.`,
      };
    }
  };
}

export const checkPrecedentAction = action('check-precedent', async (payload, context) => {
  const issueKey = parseIssueKey(payload.issueKey) ?? contextIssueKey(payload);
  if (!issueKey) {
    throw new InputError('No work item key found. Ask the user which work item to check (for example ENG-42), or use search-decisions with a topic instead.');
  }
  const brief = await checkPrecedent(issueKey, detectVia(payload, context), callerId(context));
  const conflictIds = new Set(brief.conflicts.map((c) => c.decision.id));
  return {
    issueKey: brief.issueKey,
    verdict: brief.verdict,
    summary: clip(brief.summary, 300),
    conflicts: brief.conflicts.slice(0, 5).map(compactRanked),
    relatedDecisions: brief.matches.filter((m) => !conflictIds.has(m.decision.id)).slice(0, 5).map(compactRanked),
    loopIn: brief.people.slice(0, 5).map(compactPerson),
    relatedWork: brief.relatedWork.slice(0, 5).map((w) => ({ ...w, title: clip(w.title, 120) })),
    goals: brief.goals.slice(0, 3).map((g) => ({ ...g, name: clip(g.name, 120) })),
    markdown: clip(brief.markdown, MAX_MARKDOWN),
  };
});

export const searchDecisionsAction = action('search-decisions', async (payload) => {
  const query = text(payload.query, 300);
  if (!query) throw new InputError('A search query is required, for example "database choice" or "SAML SSO".');
  const status = parseStatus(payload.status);
  const results = await searchDecisions(query, { status: status ?? undefined, limit: 8 });
  return {
    query,
    status: status ?? null,
    ...(payload.status && !status ? { note: `Ignored unknown status "${clip(String(payload.status), 40)}". Valid: DECIDED, REJECTED, SUPERSEDED, PROPOSED.` } : {}),
    count: results.length,
    decisions: results.map(compactRanked),
    ...(results.length === 0 ? { hint: 'No recorded decision matches. Say so plainly; do not infer one.' } : {}),
  };
});

export const getDecisionAction = action('get-decision', async (payload) => {
  const id = parseDecisionId(payload.decisionId);
  if (!id) throw new InputError(`"${clip(String(payload.decisionId ?? ''), 40)}" is not a decision id. Use a number like 7 or DEC-7.`);
  const decision = await getDecision(id);
  if (!decision) return { found: false, message: `DEC-${id} does not exist. Use search-decisions to find the right decision.` };
  return { found: true, decision: compactDecision(decision, true) };
});

export const whoKnowsAction = action('who-knows', async (payload, context) => {
  const raw = text(payload.topic, 200);
  const topic = parseIssueKey(raw) === raw.toUpperCase() ? raw.toUpperCase() : raw || contextIssueKey(payload);
  if (!topic) throw new InputError('A topic or work item key is required, for example "billing retries" or ENG-42.');
  const people = await whoKnows(topic, callerId(context));
  return {
    topic,
    count: people.length,
    people: people.slice(0, 8).map(compactPerson),
    ...(people.length === 0 ? { hint: 'Nobody is linked to this topic yet.' } : {}),
  };
});

export const listSuggestionsAction = action('list-suggestions', async (payload, context) => {
  const limit = parseLimit(payload.limit, 10, 25);
  const suggestions = await listSuggestions('NEW', callerId(context));
  return {
    total: suggestions.length,
    suggestions: suggestions.slice(0, limit).map((s) => ({
      id: s.id,
      ...(isDemo(s) ? { issueKey: null, sample: true } : { issueKey: s.issueKey }),
      detectedStatus: s.detectedStatus,
      confidence: Math.round(s.confidence * 100) / 100,
      excerpt: clip(s.excerpt, 280),
      authorAccountId: s.authorAccountId,
      detectedOn: s.createdAt?.slice(0, 10) ?? null,
    })),
    hint: 'Suggestions are confirmed or dismissed from the Decision Log Inbox in Jira.',
  };
});

const RECORDABLE: DecisionStatus[] = ['DECIDED', 'REJECTED', 'PROPOSED'];

export const recordDecisionAction = action('record-decision', async (payload, context) => {
  const accountId = callerId(context);
  if (!accountId) throw new InputError('Recording a decision needs a signed-in Atlassian user. Ask the user to record it from the Precedent panel in Jira.');
  const title = text(payload.title, 255);
  const statement = text(payload.statement, 4000);
  if (!title || !statement) throw new InputError('Both title and statement are required. Ask the user what was decided, then confirm before recording.');
  const status = payload.status == null || payload.status === '' ? 'DECIDED' : parseStatus(payload.status);
  if (!status || !RECORDABLE.includes(status)) {
    throw new InputError('Status must be DECIDED, REJECTED or PROPOSED. To supersede a decision, record the new one and update the old one in the Decision Log.');
  }
  const inputKey = parseIssueKey(payload.issueKey);
  const viewKey = contextIssueKey(payload);
  const sourceKey = inputKey ?? viewKey;
  const viewUrl = payload.context?.jira?.url;
  const decision = await recordDecision(
    {
      title,
      statement,
      rationale: text(payload.rationale, 4000) || undefined,
      status,
      tags: parseTags(payload.tags),
      ownerAccountId: accountId,
      sourceType: 'AGENT',
      sourceKey,
      sourceUrl: sourceKey && sourceKey === viewKey && typeof viewUrl === 'string' && /^https:\/\/[a-z0-9-]+\.(atlassian\.net|jira\.com)\//i.test(viewUrl) ? viewUrl : null,
    },
    accountId,
  );
  return { recorded: true, decision: compactDecision(decision, true) };
});
