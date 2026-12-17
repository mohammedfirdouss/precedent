// Service API: the one surface resolvers, actions and triggers call. See docs/design.md.
import { kvs } from '@forge/kvs';
import { buildBrief, mergePeople, ownersAsPeople } from './core/brief';
import { extractDecision } from './core/extract';
import { rankDecisions } from './core/rank';
import { allTags, countByStatus, findDecisionIdByTitle, getDecisionById, insertDecision, loadLedger, pageDecisions, perMonth, setStatus, STATUSES } from './db/decisions';
import { checkTotals, recordCheck, type Via } from './db/checks';
import { runMigrations as runAll } from './db/migrate';
import { getSuggestion, insertSuggestion, listSuggestionRows, setSuggestionState } from './db/suggestions';
import { DEMO_DECISIONS, DEMO_PEOPLE, DEMO_SUGGESTIONS } from './demo';
import { getConnectionStatus, syncDecision, syncDecisions } from './integrations/graph-connector';
import { issueNotFound, NotFoundError } from './errors';
import { browsableKeys, getComments, getDisplayNames, getIssue, issueUrl, searchIssueKeys } from './integrations/jira';
import { getIssueGraphContext, getPeopleForIssues } from './integrations/twg';
import type { Decision, DecisionInput, DecisionStatus, Person, PrecedentBrief, RankedDecision, Stats, Suggestion } from './types';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const SETTINGS_KEY = 'settings';
const DEFAULT_JQL = 'updated >= -90d ORDER BY updated DESC';

export function isIssueKey(s: string): boolean {
  return ISSUE_KEY.test(s.trim().toUpperCase());
}

/** Display names for account ids; fictional demo owners resolve locally. */
async function namesFor(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const real: string[] = [];
  for (const id of ids) {
    if (!id) continue;
    if (DEMO_PEOPLE[id]) out[id] = DEMO_PEOPLE[id];
    else real.push(id);
  }
  return { ...(await getDisplayNames(real).catch(() => ({}))), ...out };
}

function withNames(people: Person[], names: Record<string, string>): Person[] {
  return people.map((p) => ({ ...p, displayName: p.displayName ?? names[p.accountId] }));
}

export async function runMigrations(): Promise<void> {
  await runAll();
}

export async function checkPrecedent(issueKey: string, via: Via, accountId: string | undefined): Promise<PrecedentBrief> {
  if (!accountId) throw issueNotFound(issueKey);
  const issue = await getIssue(issueKey);
  const [ledger, graph] = await Promise.all([loadLedger(), getIssueGraphContext(issue.key, issue.id)]);
  // Teamwork Graph first; the issue's own fields fill in whatever it failed to return.
  const seen = new Set([issue.key, ...graph.relatedWork.map((w) => w.key)]);
  const gaps = issue.relatedWork.filter((w) => !seen.has(w.key) && seen.add(w.key));
  const canSee = gaps.length ? await browsableKeys(accountId, gaps.map((w) => w.key)) : new Set<string>();
  const fromJira = gaps.filter((w) => canSee.has(w.key));
  const ranked = rankDecisions(ledger, {
    key: issue.key,
    text: `${issue.summary}\n${issue.summary}\n${issue.description}`,
    labels: issue.labels,
    components: issue.components,
    linkedKeys: issue.linkedKeys,
  }, { limit: 12 });
  const names = await namesFor([...ranked.map((r) => r.decision.ownerAccountId), ...graph.people.map((p) => p.accountId)]);
  const brief = buildBrief({
    issueKey: issue.key,
    summary: issue.summary,
    ranked,
    people: withNames(graph.people, names),
    relatedWork: [...graph.relatedWork, ...fromJira],
    goals: graph.goals,
    names,
  });
  await recordCheck(issue.key, ranked[0]?.decision.id ?? null, brief.verdict === 'CONFLICT', via).catch(() => undefined);
  return brief;
}

export async function searchDecisions(query: string, opts: { status?: DecisionStatus; tag?: string; limit?: number } = {}): Promise<RankedDecision[]> {
  const ledger = (await loadLedger()).filter((d) => (!opts.status || d.status === opts.status) && (!opts.tag || d.tags.includes(opts.tag.toLowerCase())));
  const q = query.trim();
  if (!q) {
    return ledger.slice(0, opts.limit ?? 10).map((decision) => ({ decision, score: 0, matchedTerms: [], conflict: false, reason: 'recent' }));
  }
  const key = isIssueKey(q) ? q.toUpperCase() : null;
  return rankDecisions(ledger, { key, text: q, labels: [q] }, { limit: opts.limit ?? 10, minScore: 0.01 });
}

export async function getDecision(id: number): Promise<Decision | null> {
  return getDecisionById(id);
}

export async function recordDecision(input: DecisionInput, actorAccountId: string): Promise<Decision> {
  const d = await insertDecision({ ...input, ownerAccountId: input.ownerAccountId || actorAccountId || null }, actorAccountId || null);
  await syncDecision(d).catch(() => undefined);
  return d;
}

export async function updateDecisionStatus(id: number, status: DecisionStatus, supersededBy: number | null = null): Promise<Decision> {
  if (!(await getDecisionById(id))) throw new Error(`DEC-${id} not found`);
  if (supersededBy != null && (supersededBy === id || !(await getDecisionById(supersededBy)))) throw new Error(`DEC-${supersededBy} is not a valid replacement`);
  await setStatus(id, status, status === 'SUPERSEDED' ? supersededBy : null);
  const d = (await getDecisionById(id)) as Decision;
  await syncDecision(d).catch(() => undefined);
  return d;
}

export async function whoKnows(topicOrIssueKey: string, accountId: string | undefined): Promise<Person[]> {
  const t = topicOrIssueKey.trim();
  if (!t) return [];
  if (isIssueKey(t)) {
    const brief = await checkPrecedent(t.toUpperCase(), 'AGENT', accountId);
    return brief.people;
  }
  const ranked = (await searchDecisions(t, { limit: 8 })).filter((r) => r.score > 0);
  const sourceKeys = [...new Set(ranked.map((r) => r.decision.sourceKey).filter((k): k is string => !!k))];
  const graphPeople = await getPeopleForIssues([...(await browsableKeys(accountId, sourceKeys))]);
  const names = await namesFor([...ranked.map((r) => r.decision.ownerAccountId), ...graphPeople.map((p) => p.accountId)]);
  return withNames(mergePeople(ownersAsPeople(ranked, names), graphPeople), names).slice(0, 10);
}

export async function listDecisions(opts: { q?: string; status?: DecisionStatus; tag?: string; offset?: number; limit?: number }): Promise<{ items: Decision[]; total: number }> {
  const offset = Math.max(0, opts.offset ?? 0);
  const limit = Math.min(200, Math.max(1, opts.limit ?? 25));
  if (opts.q?.trim()) {
    const ranked = await searchDecisions(opts.q, { status: opts.status, tag: opts.tag, limit: 500 });
    return { items: ranked.slice(offset, offset + limit).map((r) => r.decision), total: ranked.length };
  }
  return pageDecisions({ status: opts.status, tag: opts.tag, offset, limit });
}

const isDemo = (s: Suggestion) => !!s.commentId?.startsWith('demo-');

/** Suggestions quote Jira comments, so only those on work items the user may browse are returned. */
async function visibleSuggestions(state: 'NEW' | undefined, accountId: string | undefined): Promise<Suggestion[]> {
  const rows = await listSuggestionRows(state, 2000);
  const visible = await browsableKeys(accountId, rows.filter((s) => !isDemo(s)).map((s) => s.issueKey));
  return rows.filter((s) => isDemo(s) || visible.has(s.issueKey));
}

export async function listSuggestions(state: 'NEW' | undefined, accountId: string | undefined): Promise<Suggestion[]> {
  return (await visibleSuggestions(state, accountId)).slice(0, 200);
}

async function visibleSuggestion(id: number, accountId: string | undefined): Promise<Suggestion> {
  const s = await getSuggestion(id);
  if (!s || !(isDemo(s) || (await browsableKeys(accountId, [s.issueKey])).has(s.issueKey))) throw new NotFoundError(`Suggestion ${id} not found`);
  return s;
}

/** Turn a suggestion's excerpt into a short decision title. */
export function titleFrom(excerpt: string): string {
  const core = excerpt
    .replace(/^\s*(?:\*\*)?(?:final )?decision(?:\*\*)?\s*[:\-]\s*/i, '')
    .replace(/^.*?\b(?:we(?:'ve| have)? (?:\w+ )?(?:decided|agreed)(?: to| that| on)?|agreed to|going forward,? we|decided against|let'?s standardi[sz]e on)\s+/i, '')
    .split(/(?:,|\.|;|\bbecause\b|\bsince\b)/i)[0]
    .trim();
  const t = core || excerpt.trim();
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return cap.length > 90 ? `${cap.slice(0, 87).trimEnd()}...` : cap;
}

export async function acceptSuggestion(id: number, edits: Partial<DecisionInput>, actor: string): Promise<Decision> {
  const s = await visibleSuggestion(id, actor);
  if (s.state !== 'NEW') throw new Error(`Suggestion ${id} is already ${s.state.toLowerCase()}`);
  const url = edits.sourceUrl ? null : await issueUrl(s.issueKey).catch(() => null);
  const d = await recordDecision({
    title: edits.title?.trim() || titleFrom(s.excerpt),
    statement: edits.statement?.trim() || s.excerpt,
    rationale: edits.rationale ?? '',
    status: edits.status ?? (s.detectedStatus === 'PROPOSED' ? 'DECIDED' : s.detectedStatus),
    tags: edits.tags ?? [],
    ownerAccountId: edits.ownerAccountId || actor,
    sourceType: edits.sourceType || 'JIRA_COMMENT',
    sourceKey: edits.sourceKey || s.issueKey,
    sourceUrl: edits.sourceUrl || (url ? `${url}${s.commentId && !s.commentId.startsWith('demo-') ? `?focusedCommentId=${s.commentId}` : ''}` : null),
  }, actor);
  await setSuggestionState(id, 'ACCEPTED');
  return d;
}

export async function dismissSuggestion(id: number, accountId: string | undefined): Promise<void> {
  await visibleSuggestion(id, accountId);
  await setSuggestionState(id, 'DISMISSED');
}

/** The automation recipe and the agent start their briefs this way. They repeat old decisions, so they are not new ones. */
const OWN_BRIEF = /^\W*Precedent (check:\W*(CONFLICT|CHECK|CLEAR|unavailable)\b|· [A-Z][A-Z0-9_]*-\d)/im;

export async function harvestIssue(issueKey: string): Promise<number> {
  const comments = await getComments(issueKey);
  let added = 0;
  for (const c of comments) {
    if (c.restricted || OWN_BRIEF.test(c.body)) continue;
    const x = extractDecision(c.body);
    if (!x.isDecision) continue;
    const created = Date.parse(c.created);
    if (await insertSuggestion({ issueKey, commentId: c.id, authorAccountId: c.authorAccountId, excerpt: x.excerpt, detectedStatus: x.status, confidence: x.confidence }, Number.isFinite(created) ? new Date(created) : undefined)) added++;
  }
  return added;
}

/** Scans recent work items for everyone's Inbox, but reports only on the ones the caller may browse. */
export async function backfill(accountId: string | undefined, maxIssues = 50): Promise<{ scanned: number; suggestions: number }> {
  const keys = await searchIssueKeys(DEFAULT_JQL, Math.min(50, Math.max(1, maxIssues)));
  const visible = await browsableKeys(accountId, keys);
  let suggestions = 0;
  for (const k of keys) {
    const added = await harvestIssue(k).catch(() => 0);
    if (visible.has(k)) suggestions += added;
  }
  return { scanned: visible.size, suggestions };
}

export async function getStats(accountId: string | undefined): Promise<Stats> {
  const [statusRows, tags, months, totals, open] = await Promise.all([countByStatus(), allTags(), perMonth(), checkTotals(), visibleSuggestions('NEW', accountId)]);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<DecisionStatus, number>;
  for (const r of statusRows) if ((STATUSES as string[]).includes(r.status)) byStatus[r.status as DecisionStatus] = Number(r.n);
  const tagCounts = new Map<string, number>();
  for (const t of tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const topTags = [...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([tag, count]) => ({ tag, count }));
  return {
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    byStatus,
    topTags,
    perMonth: months,
    checks: totals.checks,
    conflictsFlagged: totals.conflictsFlagged,
    openSuggestions: open.length,
  };
}

export async function getSettings(): Promise<{ harvestEnabled: boolean; graphConnected: boolean; lastSync?: string }> {
  const [saved, conn] = await Promise.all([
    kvs.get<{ harvestEnabled?: boolean }>(SETTINGS_KEY).catch(() => undefined),
    getConnectionStatus().catch(() => ({ connected: false } as { connected: boolean; lastSync?: string })),
  ]);
  return { harvestEnabled: saved?.harvestEnabled ?? true, graphConnected: conn.connected, ...(conn.lastSync ? { lastSync: conn.lastSync } : {}) };
}

export async function setSettings(s: { harvestEnabled?: boolean }): Promise<void> {
  const saved = (await kvs.get<{ harvestEnabled?: boolean }>(SETTINGS_KEY).catch(() => undefined)) ?? {};
  await kvs.set(SETTINGS_KEY, { ...saved, ...(typeof s.harvestEnabled === 'boolean' ? { harvestEnabled: s.harvestEnabled } : {}) });
}

/** Seed the Northwind Pay demo ledger. Idempotent: existing titles and comments are skipped. */
export async function seedDemo(): Promise<{ decisions: number; suggestions: number }> {
  const now = Date.now();
  const ids = new Map<string, number>();
  const created: Decision[] = [];
  for (const d of DEMO_DECISIONS) {
    const existing = await findDecisionIdByTitle(d.title);
    if (existing) { ids.set(d.title, existing); continue; }
    const { ageDays, supersededByTitle: _s, ...input } = d;
    const row = await insertDecision({ ...input, sourceType: 'DEMO' }, d.ownerAccountId ?? null, new Date(now - ageDays * 86_400_000));
    ids.set(d.title, row.id);
    created.push(row);
  }
  for (const d of DEMO_DECISIONS) {
    const id = ids.get(d.title);
    const by = d.supersededByTitle ? ids.get(d.supersededByTitle) : undefined;
    if (id && by && created.some((c) => c.id === id)) await setStatus(id, 'SUPERSEDED', by);
  }
  let suggestions = 0;
  for (const s of DEMO_SUGGESTIONS) {
    const x = extractDecision(s.comment);
    if (!x.isDecision) continue;
    const added = await insertSuggestion({ issueKey: s.issueKey, commentId: s.commentId, authorAccountId: s.authorAccountId, excerpt: x.excerpt, detectedStatus: x.status, confidence: x.confidence }, new Date(now - s.ageDays * 86_400_000));
    if (added) suggestions++;
  }
  if (created.length) {
    const fresh = await Promise.all(created.map((c) => getDecisionById(c.id)));
    await syncDecisions(fresh.filter((d): d is Decision => !!d)).catch(() => 0);
  }
  return { decisions: created.length, suggestions };
}
