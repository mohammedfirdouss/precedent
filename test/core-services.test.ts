import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Decision, Suggestion } from '../src/types';

// In-memory stand-ins for the SQL layer and Forge APIs.
const db = vi.hoisted(() => ({ decisions: [] as any[], suggestions: [] as any[], checks: [] as any[] }));

vi.mock('@forge/api', () => ({ default: { asApp: () => ({}) }, route: () => '' }));
vi.mock('@forge/kvs', () => { const m = new Map(); return { kvs: { get: async (k: string) => m.get(k), set: async (k: string, v: unknown) => void m.set(k, v) } }; });
vi.mock('../src/db/migrate', () => ({ runMigrations: async () => [] }));
vi.mock('../src/integrations/jira', () => ({
  getIssue: async (key: string) => ({ id: '1', key, summary: 'Add SAML SSO for Acme', description: 'Enterprise tenant needs SAML.', labels: ['sso'], components: [], linkedKeys: [], url: null }),
  getComments: async () => [
    { id: 'c1', authorAccountId: 'u-2', body: 'We decided to use OIDC for SSO.', created: '2026-12-01T00:00:00Z' },
    { id: 'c2', authorAccountId: 'u-3', body: 'Should we decide on SAML?', created: '2026-12-01T00:00:00Z' },
  ],
  getDisplayNames: async () => ({}),
  issueUrl: async (k: string) => `https://site/browse/${k}`,
  searchIssueKeys: async () => ['NWP-1', 'NWP-2'],
}));
vi.mock('../src/db/checks', () => ({
  recordCheck: async (...a: unknown[]) => void db.checks.push(a),
  checkTotals: async () => ({ checks: db.checks.length, conflictsFlagged: 0 }),
}));
vi.mock('../src/db/suggestions', () => ({
  insertSuggestion: async (s: any) => {
    if (db.suggestions.some((x) => x.issueKey === s.issueKey && x.commentId === s.commentId)) return false;
    db.suggestions.push({ ...s, id: db.suggestions.length + 1, state: 'NEW', createdAt: '' });
    return true;
  },
  listSuggestionRows: async (state?: string) => db.suggestions.filter((s) => !state || s.state === state),
  getSuggestion: async (id: number) => db.suggestions.find((s) => s.id === id) ?? null,
  setSuggestionState: async (id: number, state: string) => { db.suggestions.find((s) => s.id === id).state = state; },
  countOpenSuggestions: async () => db.suggestions.filter((s) => s.state === 'NEW').length,
}));
vi.mock('../src/db/decisions', async () => {
  const STATUSES = ['DECIDED', 'REJECTED', 'SUPERSEDED', 'PROPOSED'];
  const insertDecision = async (i: any, actor: string | null, at?: Date): Promise<Decision> => {
    const now = (at ?? new Date()).toISOString();
    const d: Decision = { id: db.decisions.length + 1, title: i.title, statement: i.statement, rationale: i.rationale ?? '', status: i.status ?? 'DECIDED', tags: i.tags ?? [], ownerAccountId: i.ownerAccountId ?? actor, sourceType: i.sourceType ?? 'MANUAL', sourceKey: i.sourceKey ?? null, sourceUrl: i.sourceUrl ?? null, supersededBy: null, createdBy: actor, createdAt: now, updatedAt: now };
    db.decisions.push(d);
    return d;
  };
  return {
    STATUSES,
    insertDecision,
    getDecisionById: async (id: number) => db.decisions.find((d) => d.id === id) ?? null,
    findDecisionIdByTitle: async (t: string) => db.decisions.find((d) => d.title === t)?.id ?? null,
    loadLedger: async () => [...db.decisions],
    pageDecisions: async (f: any) => ({ items: db.decisions.slice(f.offset, f.offset + f.limit), total: db.decisions.length }),
    setStatus: async (id: number, status: string, by: number | null) => Object.assign(db.decisions.find((d) => d.id === id), { status, supersededBy: by }),
    countByStatus: async () => STATUSES.map((s) => ({ status: s, n: db.decisions.filter((d) => d.status === s).length })),
    allTags: async () => db.decisions.flatMap((d) => d.tags),
    perMonth: async () => [],
  };
});

const svc = await import('../src/services');
const { resolverHandler } = await import('../src/resolvers');
const call = (name: string, payload: unknown, context: object = {}) =>
  resolverHandler({ call: { functionKey: name, payload }, context } as any, { principal: { accountId: 'me' } });

beforeEach(() => { db.decisions.length = 0; db.suggestions.length = 0; db.checks.length = 0; });

describe('services', () => {
  it('seedDemo is idempotent and links superseded decisions', async () => {
    const first = await svc.seedDemo();
    expect(first.decisions).toBeGreaterThanOrEqual(18);
    expect(first.suggestions).toBe(4);
    expect(await svc.seedDemo()).toEqual({ decisions: 0, suggestions: 0 });
    const sup = db.decisions.filter((d) => d.status === 'SUPERSEDED');
    expect(sup.length).toBe(2);
    for (const d of sup) expect(db.decisions.find((x) => x.id === d.supersededBy)?.status).toBe('DECIDED');
  });

  it('checkPrecedent flags the seeded SAML rejection and records the check', async () => {
    await svc.seedDemo();
    const b = await svc.checkPrecedent('NWP-300', 'PANEL');
    expect(b.verdict).toBe('CONFLICT');
    expect(b.people.map((p) => p.displayName)).toContain('Sofia Mendes');
    expect(db.checks).toHaveLength(1);
    expect(db.checks[0][2]).toBe(true);
  });

  it('harvestIssue inserts once per comment and skips questions', async () => {
    expect(await svc.harvestIssue('NWP-9')).toBe(1);
    expect(await svc.harvestIssue('NWP-9')).toBe(0);
    expect((await svc.backfill()).scanned).toBe(2);
  });

  it('acceptSuggestion defaults owner to the actor and marks it accepted', async () => {
    await svc.harvestIssue('NWP-9');
    const s = db.suggestions[0] as Suggestion;
    const d = await svc.acceptSuggestion(s.id, { ownerAccountId: null }, 'me');
    expect(d).toMatchObject({ ownerAccountId: 'me', sourceType: 'JIRA_COMMENT', sourceKey: 'NWP-9', title: 'Use OIDC for SSO' });
    expect(d.sourceUrl).toBe('https://site/browse/NWP-9?focusedCommentId=c1');
    expect(db.suggestions[0].state).toBe('ACCEPTED');
    await expect(svc.acceptSuggestion(s.id, {}, 'me')).rejects.toThrow(/already accepted/);
  });

  it('getStats fills every status', async () => {
    await svc.seedDemo();
    const s = await svc.getStats();
    expect(s.total).toBe(db.decisions.length);
    expect(Object.keys(s.byStatus).sort()).toEqual(['DECIDED', 'PROPOSED', 'REJECTED', 'SUPERSEDED']);
    expect(s.openSuggestions).toBe(4);
  });
});

describe('resolvers', () => {
  it('getBrief falls back to the panel issue key', async () => {
    const b: any = await call('getBrief', {}, { extension: { issue: { key: 'NWP-5' } } });
    expect(b.issueKey).toBe('NWP-5');
  });

  it('recordDecision defaults owner to the caller and validates input', async () => {
    const d: any = await call('recordDecision', { title: 'Use Kafka', statement: 'Kafka for events', ownerAccountId: '' });
    expect(d.ownerAccountId).toBe('me');
    await expect(call('recordDecision', { title: '' })).rejects.toThrow(/title is required/);
    await expect(call('updateStatus', { id: 1, status: 'MAYBE' })).rejects.toThrow(/status must be one of/);
    await expect(call('getDecision', { id: 999 })).rejects.toThrow(/not found/);
  });

  it('dismissSuggestion returns ok and settings round-trip', async () => {
    await svc.harvestIssue('NWP-9');
    expect(await call('dismissSuggestion', { id: 1 })).toEqual({ ok: true });
    const s: any = await call('setSettings', { harvestEnabled: false });
    expect(s.harvestEnabled).toBe(false);
  });
});
