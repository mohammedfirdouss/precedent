import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Decision, PrecedentBrief, RankedDecision } from '../src/types';

const runtime = vi.hoisted(() => ({ aaid: undefined as string | undefined }));
vi.mock('@forge/api', () => ({ __getRuntime: () => runtime }));
vi.mock('../src/services', () => ({
  checkPrecedent: vi.fn(),
  searchDecisions: vi.fn(),
  getDecision: vi.fn(),
  recordDecision: vi.fn(),
  whoKnows: vi.fn(),
  listSuggestions: vi.fn(),
}));

import * as services from '../src/services';
import {
  callerId,
  checkPrecedentAction,
  detectVia,
  getDecisionAction,
  listSuggestionsAction,
  parseDecisionId,
  parseIssueKey,
  parseLimit,
  parseStatus,
  parseTags,
  recordDecisionAction,
  searchDecisionsAction,
  whoKnowsAction,
} from '../src/actions';

const svc = vi.mocked(services);
const user = { accountId: 'acc-1' };

const decision = (over: Partial<Decision> = {}): Decision => ({
  id: 7, title: 'Use Postgres', statement: 'We use Postgres for billing.', rationale: 'Transactions.',
  status: 'DECIDED', tags: ['database'], ownerAccountId: 'ada', sourceType: 'MANUAL',
  sourceKey: 'ENG-1', sourceUrl: 'https://x.atlassian.net/browse/ENG-1', supersededBy: null,
  createdBy: 'ada', createdAt: '2026-03-02T10:00:00Z', updatedAt: '2026-03-02T10:00:00Z', ...over,
});
const ranked = (d: Decision, conflict = false): RankedDecision => ({ decision: d, score: 1.234, matchedTerms: ['postgres'], conflict, reason: conflict ? 'Decided against' : 'Shares terms' });

beforeEach(() => vi.resetAllMocks());

describe('caller identity', () => {
  it('reads the platform context, then the runtime, and never the payload', async () => {
    expect(callerId({ principal: { accountId: 'p' } })).toBe('p');
    expect(callerId({ accountId: 'c' })).toBe('c');
    expect(callerId({})).toBeUndefined();
    runtime.aaid = 'r';
    expect(callerId(undefined)).toBe('r');
    runtime.aaid = undefined;
    const out: any = await recordDecisionAction({ title: 'x', statement: 'y', accountId: 'evil', context: { accountId: 'evil', principal: { accountId: 'evil' } } }, {});
    expect(out.ok).toBe(false);
    expect(svc.recordDecision).not.toHaveBeenCalled();
  });
});

describe('input parsing', () => {
  it('normalises issue keys from text, urls and lowercase', () => {
    expect(parseIssueKey(' eng-42 ')).toBe('ENG-42');
    expect(parseIssueKey('https://x.atlassian.net/browse/ENG-42')).toBe('ENG-42');
    expect(parseIssueKey('no key here')).toBeNull();
    expect(parseIssueKey(42)).toBeNull();
  });
  it('parses decision ids', () => {
    expect(parseDecisionId('DEC-7')).toBe(7);
    expect(parseDecisionId('dec 7')).toBe(7);
    expect(parseDecisionId('#12')).toBe(12);
    expect(parseDecisionId(3)).toBe(3);
    expect(parseDecisionId('0')).toBeNull();
    expect(parseDecisionId('seven')).toBeNull();
  });
  it('maps status synonyms and rejects unknowns', () => {
    expect(parseStatus('rejected')).toBe('REJECTED');
    expect(parseStatus('Accepted')).toBe('DECIDED');
    expect(parseStatus('decided-against')).toBe('REJECTED');
    expect(parseStatus('maybe')).toBeNull();
  });
  it('splits, cleans and dedupes tags', () => {
    expect(parseTags('Database, #billing ,database,, Data Model')).toEqual(['database', 'billing', 'data-model']);
    expect(parseTags(undefined)).toEqual([]);
  });
  it('clamps limits', () => {
    expect(parseLimit('5', 10, 25)).toBe(5);
    expect(parseLimit(999, 10, 25)).toBe(25);
    expect(parseLimit('lots', 10, 25)).toBe(10);
    expect(parseLimit('  ', 10, 25)).toBe(10);
  });
});

describe('detectVia', () => {
  it('defaults to AGENT', () => expect(detectVia({ context: { jira: { issueKey: 'ENG-1' } } }, user)).toBe('AGENT'));
  it('spots an MCP marker', () => expect(detectVia({ context: { moduleKey: 'precedent-mcp' } }, user)).toBe('MCP'));
  it('ignores urls that happen to contain mcp', () => expect(detectVia({ context: { jira: { url: 'https://mcp-labs.atlassian.net/browse/X-1' } } }, user)).toBe('AGENT'));
  it('spots an automation marker', () => expect(detectVia({}, { accountId: 'a', source: 'automation' })).toBe('AUTOMATION'));
});

describe('check-precedent', () => {
  const brief: PrecedentBrief = {
    issueKey: 'ENG-42', summary: 'Migrate billing to MongoDB',
    matches: [ranked(decision({ id: 7, status: 'REJECTED' }), true), ranked(decision({ id: 8 }))],
    conflicts: [ranked(decision({ id: 7, status: 'REJECTED' }), true)],
    people: [{ accountId: 'ada', displayName: 'Ada', why: 'Owner of DEC-7' }],
    relatedWork: [], goals: [], verdict: 'CONFLICT', markdown: 'x'.repeat(10_000),
  };

  it('falls back to the work item in view and leads with conflicts', async () => {
    svc.checkPrecedent.mockResolvedValue(brief);
    const out: any = await checkPrecedentAction({ context: { jira: { issueKey: 'ENG-42' } } }, user);
    expect(svc.checkPrecedent).toHaveBeenCalledWith('ENG-42', 'AGENT', 'acc-1');
    expect(out.ok).toBe(true);
    expect(out.verdict).toBe('CONFLICT');
    expect(out.conflicts[0].id).toBe('DEC-7');
    expect(out.relatedDecisions.map((d: any) => d.id)).toEqual(['DEC-8']);
    expect(out.markdown.length).toBeLessThanOrEqual(3000);
    expect(JSON.stringify(out).length).toBeLessThan(6000);
  });

  it('reads the key from the viewed url when issueKey is not a key', async () => {
    svc.checkPrecedent.mockResolvedValue(brief);
    await checkPrecedentAction({ context: { jira: { issueKey: 5, url: 'https://x.atlassian.net/browse/ENG-5' } } }, user);
    expect(svc.checkPrecedent).toHaveBeenCalledWith('ENG-5', 'AGENT', 'acc-1');
  });

  it('prefers a valid explicit key', async () => {
    svc.checkPrecedent.mockResolvedValue(brief);
    await checkPrecedentAction({ issueKey: 'ops-9', context: { jira: { issueKey: 'ENG-42' } } }, user);
    expect(svc.checkPrecedent).toHaveBeenCalledWith('OPS-9', 'AGENT', 'acc-1');
  });

  it('asks for a key when there is none', async () => {
    const out: any = await checkPrecedentAction({ issueKey: 'the login ticket' }, user);
    expect(out).toMatchObject({ ok: false });
    expect(out.error).toMatch(/which work item/);
    expect(svc.checkPrecedent).not.toHaveBeenCalled();
  });

  it('turns service failures into a message instead of throwing', async () => {
    svc.checkPrecedent.mockRejectedValue(new Error('SQL exploded: secret'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const out: any = await checkPrecedentAction({ issueKey: 'ENG-1' }, user);
    expect(out.ok).toBe(false);
    expect(out.error).not.toMatch(/secret/);
  });
});

describe('search-decisions', () => {
  it('passes a normalised status and caps text', async () => {
    svc.searchDecisions.mockResolvedValue([ranked(decision({ rationale: 'r'.repeat(1000) }))]);
    const out: any = await searchDecisionsAction({ query: ' sso ', status: 'declined' }, user);
    expect(svc.searchDecisions).toHaveBeenCalledWith('sso', { status: 'REJECTED', limit: 8 });
    expect(out.decisions[0].rationale.length).toBeLessThanOrEqual(280);
    expect(out.decisions[0].decidedOn).toBe('2026-03-02');
  });
  it('ignores an unknown status with a note', async () => {
    svc.searchDecisions.mockResolvedValue([]);
    const out: any = await searchDecisionsAction({ query: 'sso', status: 'maybe' }, user);
    expect(svc.searchDecisions).toHaveBeenCalledWith('sso', { status: undefined, limit: 8 });
    expect(out.note).toMatch(/Ignored/);
    expect(out.hint).toMatch(/do not infer/);
  });
  it('requires a query', async () => {
    expect(await searchDecisionsAction({ query: '  ' }, user)).toMatchObject({ ok: false });
  });
});

describe('get-decision', () => {
  it('accepts DEC-7', async () => {
    svc.getDecision.mockResolvedValue(decision({ supersededBy: 9 }));
    const out: any = await getDecisionAction({ decisionId: 'DEC-7' }, user);
    expect(svc.getDecision).toHaveBeenCalledWith(7);
    expect(out.decision).toMatchObject({ id: 'DEC-7', supersededBy: 'DEC-9' });
  });
  it('reports a missing decision', async () => {
    svc.getDecision.mockResolvedValue(null);
    expect(await getDecisionAction({ decisionId: '99' }, user)).toMatchObject({ ok: true, found: false });
  });
  it('rejects garbage ids', async () => {
    expect(await getDecisionAction({ decisionId: 'the postgres one' }, user)).toMatchObject({ ok: false });
  });
});

describe('who-knows', () => {
  it('uppercases a bare issue key', async () => {
    svc.whoKnows.mockResolvedValue([{ accountId: 'ada', why: 'Owner' }]);
    const out: any = await whoKnowsAction({ topic: 'eng-42' }, user);
    expect(svc.whoKnows).toHaveBeenCalledWith('ENG-42', 'acc-1');
    expect(out.people[0]).toEqual({ accountId: 'ada', displayName: null, why: 'Owner' });
  });
  it('keeps free-text topics and falls back to the work item in view', async () => {
    svc.whoKnows.mockResolvedValue([]);
    await whoKnowsAction({ topic: 'billing retries for ENG-4' }, user);
    expect(svc.whoKnows).toHaveBeenLastCalledWith('billing retries for ENG-4', 'acc-1');
    await whoKnowsAction({ context: { jira: { issueKey: 'ENG-5' } } }, user);
    expect(svc.whoKnows).toHaveBeenLastCalledWith('ENG-5', 'acc-1');
  });
});

describe('sample data', () => {
  it('gives the agent no made-up work item key to link', async () => {
    svc.getDecision.mockResolvedValue(decision({ sourceType: 'DEMO', sourceKey: 'NWP-102', sourceUrl: null }));
    const out: any = await getDecisionAction({ decisionId: 7 }, user);
    expect(out.decision).toMatchObject({ sourceKey: null, link: null, sample: true });
  });
});

describe('list-suggestions', () => {
  it('limits results', async () => {
    svc.listSuggestions.mockResolvedValue(Array.from({ length: 30 }, (_, i) => ({
      id: i, issueKey: 'ENG-1', commentId: null, authorAccountId: null, excerpt: 'We decided X',
      detectedStatus: 'DECIDED' as const, confidence: 0.876, state: 'NEW' as const, createdAt: '2026-12-01T00:00:00Z',
    })));
    const out: any = await listSuggestionsAction({ limit: '3' }, user);
    expect(svc.listSuggestions).toHaveBeenCalledWith('NEW', 'acc-1');
    expect(out.total).toBe(30);
    expect(out.suggestions).toHaveLength(3);
    expect(out.suggestions[0].confidence).toBe(0.88);
  });
});

describe('record-decision', () => {
  const base = { title: 'Use Postgres', statement: 'Billing uses Postgres.' };

  it('records with identity from context, never from input', async () => {
    svc.recordDecision.mockResolvedValue(decision());
    const out: any = await recordDecisionAction(
      { ...base, ownerAccountId: 'evil', tags: 'DB, billing', issueKey: 'eng-1', context: { jira: { issueKey: 'ENG-1', url: 'https://x.atlassian.net/browse/ENG-1' } } },
      user,
    );
    expect(svc.recordDecision).toHaveBeenCalledWith(
      expect.objectContaining({ ownerAccountId: 'acc-1', status: 'DECIDED', tags: ['db', 'billing'], sourceType: 'AGENT', sourceKey: 'ENG-1', sourceUrl: 'https://x.atlassian.net/browse/ENG-1' }),
      'acc-1',
    );
    expect(out).toMatchObject({ ok: true, recorded: true, decision: { id: 'DEC-7' } });
  });
  it('does not attach the viewed url to a different issue', async () => {
    svc.recordDecision.mockResolvedValue(decision());
    await recordDecisionAction({ ...base, issueKey: 'OPS-2', context: { jira: { issueKey: 'ENG-1', url: 'https://x.atlassian.net/browse/ENG-1' } } }, user);
    expect(svc.recordDecision.mock.calls[0][0]).toMatchObject({ sourceKey: 'OPS-2', sourceUrl: null });
  });
  it('drops a source url outside Atlassian', async () => {
    svc.recordDecision.mockResolvedValue(decision());
    await recordDecisionAction({ ...base, context: { jira: { issueKey: 'ENG-1', url: 'https://evil.example/browse/ENG-1' } } }, user);
    expect(svc.recordDecision.mock.calls[0][0]).toMatchObject({ sourceKey: 'ENG-1', sourceUrl: null });
  });
  it('does not echo huge inputs back', async () => {
    const out = await getDecisionAction({ decisionId: 'x'.repeat(1_000_000) }, user);
    expect(JSON.stringify(out).length).toBeLessThan(500);
  });
  it('refuses without a signed-in user', async () => {
    expect(await recordDecisionAction(base, {})).toMatchObject({ ok: false });
    expect(svc.recordDecision).not.toHaveBeenCalled();
  });
  it('refuses missing fields and SUPERSEDED', async () => {
    expect(await recordDecisionAction({ title: 'x' }, user)).toMatchObject({ ok: false });
    expect(await recordDecisionAction({ ...base, status: 'superseded' }, user)).toMatchObject({ ok: false });
    expect(svc.recordDecision).not.toHaveBeenCalled();
  });
});

describe('parser properties', () => {
  const alphabet = 'abcXYZ019 -_,;#\n/éü😀DEC';
  const rand = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const strings = (n: number) => {
    const r = rand(42);
    return Array.from({ length: n }, () => Array.from({ length: Math.floor(r() * 30) }, () => alphabet[Math.floor(r() * alphabet.length)]).join(''));
  };

  it('parsers are idempotent on their own output', () => {
    for (const s of strings(2000)) {
      const key = parseIssueKey(s);
      if (key) expect(parseIssueKey(key)).toBe(key);
      const tags = parseTags(s);
      expect(parseTags(tags.join(','))).toEqual(tags);
      const id = parseDecisionId(s);
      if (id) expect(parseDecisionId(`DEC-${id}`)).toBe(id);
      const status = parseStatus(s);
      if (status) expect(parseStatus(status)).toBe(status);
      const limit = parseLimit(s, 10, 25);
      expect(limit).toBeGreaterThanOrEqual(1);
      expect(limit).toBeLessThanOrEqual(25);
    }
  });

  it('handles huge and unicode input without throwing', async () => {
    svc.searchDecisions.mockResolvedValue([]);
    const huge = 'ß😀'.repeat(200_000);
    expect(parseIssueKey(huge)).toBeNull();
    expect(Array.from(parseTags(huge)[0]).length).toBeLessThanOrEqual(40);
    await searchDecisionsAction({ query: huge }, user);
    expect(svc.searchDecisions.mock.calls[0][0].length).toBeLessThanOrEqual(300);
    expect(await getDecisionAction({ decisionId: { evil: true } }, user)).toMatchObject({ ok: false });
    expect(await checkPrecedentAction(null, undefined)).toMatchObject({ ok: false });
  });
});
