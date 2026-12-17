import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Decision } from '../src/types';

const { store, secrets, setObjects, listDecisions, requestJira, getSettings, harvestIssue, runMigrations } = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  secrets: new Map<string, unknown>(),
  setObjects: vi.fn(),
  listDecisions: vi.fn(),
  requestJira: vi.fn(),
  getSettings: vi.fn(),
  harvestIssue: vi.fn(),
  runMigrations: vi.fn(),
}));

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: async (k: string) => store.get(k),
    set: async (k: string, v: unknown) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
    getSecret: async (k: string) => secrets.get(k),
    setSecret: async (k: string, v: unknown) => void secrets.set(k, v),
    deleteSecret: async (k: string) => void secrets.delete(k),
  },
}));
vi.mock('@forge/teamwork-graph', () => ({ graph: { setObjects }, types: {} }));
vi.mock('@forge/api', () => ({
  default: { asApp: () => ({ requestJira }) },
  route: (s: TemplateStringsArray) => s.join(''),
  getAppContext: () => ({
    appAri: 'ari:cloud:ecosystem::app/11111111-2222-3333-4444-555555555555',
    environmentAri: 'ari:cloud:ecosystem::environment/11111111-2222-3333-4444-555555555555/66666666-7777-8888-9999-000000000000',
  }),
}));
vi.mock('../src/services', () => ({ listDecisions, getSettings, harvestIssue, runMigrations }));

import {
  chunk, decisionLogUrl, getConnectionStatus, onConnectionChange, resyncDecisions, syncDecision, syncDecisions, toDocument, toIso,
} from '../src/integrations/graph-connector';
import { mightHoldDecision, onIssueCommented, onScheduled } from '../src/triggers';

const dec = (id: number, over: Partial<Decision> = {}): Decision => ({
  id, title: `Decision ${id}`, statement: 'Use Postgres for billing', rationale: 'Team knows it',
  status: 'DECIDED', tags: ['database', 'billing'], ownerAccountId: 'u-ada', sourceType: 'JIRA_COMMENT',
  sourceKey: 'ENG-12', sourceUrl: null, supersededBy: null, createdBy: 'u-ada',
  createdAt: '2026-03-01 09:00:00', updatedAt: '2026-03-02T10:00:00.000Z', ...over,
});

const links = { siteUrl: 'https://acme.atlassian.net', decisionLogUrl: 'https://acme.atlassian.net/jira/apps/a/e' };

beforeEach(() => {
  store.clear();
  secrets.clear();
  setObjects.mockReset();
  listDecisions.mockReset();
  requestJira.mockReset();
  getSettings.mockReset().mockResolvedValue({ harvestEnabled: true, graphConnected: false });
  harvestIssue.mockReset().mockResolvedValue(1);
  runMigrations.mockReset().mockResolvedValue(undefined);
  requestJira.mockResolvedValue({ ok: true, json: async () => ({ baseUrl: 'https://acme.atlassian.net/' }) });
  setObjects.mockImplementation(async ({ objects }) => ({ success: true, results: { accepted: objects.map(() => ({})) } }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('toDocument', () => {
  it('maps a decision to an atlassian:document associated with its work item', () => {
    const doc = toDocument(dec(7), links);
    expect(doc).toMatchObject({
      schemaVersion: '1.0',
      id: 'precedent-dec-7',
      updateSequenceNumber: Date.parse('2026-03-02T10:00:00.000Z') + 2,
      displayName: 'DEC-7: Decision 7',
      url: 'https://acme.atlassian.net/browse/ENG-12',
      createdAt: '2026-03-01T09:00:00.000Z',
      lastUpdatedAt: '2026-03-02T10:00:00.000Z',
      permissions: [{ accessControls: [{ principals: [{ type: 'EVERYONE' }] }] }],
      associations: { lastUpdatedAt: '2026-03-02T10:00:00.000Z', set: [{ associationType: 'issueIdOrKeys', values: ['ENG-12'] }] },
    });
    const body = doc['atlassian:document'];
    expect(body.type).toEqual({ category: 'DOCUMENT', mimeType: 'text/plain' });
    expect(body.labels).toEqual(['database', 'billing']);
    for (const s of ['Status: DECIDED', 'Decision: Use Postgres for billing', 'Rationale: Team knows it', 'Tags: database, billing', 'Owner: u-ada']) {
      expect(body.content.text).toContain(s);
    }
  });

  it('prefers the source URL and falls back to the Decision Log', () => {
    expect(toDocument(dec(1, { sourceUrl: 'https://x/y' }), links).url).toBe('https://x/y');
    const manual = toDocument(dec(2, { sourceKey: null, tags: [], status: 'SUPERSEDED', supersededBy: 9 }), links);
    expect(manual.url).toBe(links.decisionLogUrl);
    expect(manual.associations).toBeUndefined();
    expect(manual['atlassian:document'].labels).toBeUndefined();
    expect(manual['atlassian:document'].content.text).toContain('superseded by DEC-9');
  });

  it('never points a sample decision at its made-up work item', () => {
    const doc = toDocument(dec(4, { sourceType: 'DEMO' }), links);
    expect(doc.url).toBe(links.decisionLogUrl);
    expect(doc.associations).toBeUndefined();
    expect(doc['atlassian:document'].content.text).not.toContain('ENG-12');
  });

  it('bumps the sequence number when the decision changes', () => {
    const before = toDocument(dec(3), links).updateSequenceNumber;
    expect(toDocument(dec(3, { updatedAt: '2026-03-03T10:00:00Z' }), links).updateSequenceNumber).toBeGreaterThan(before);
  });
});

describe('helpers', () => {
  it('reads zone-less timestamps as UTC', () => {
    expect(toIso('2026-03-01 09:00:00')).toBe('2026-03-01T09:00:00.000Z');
    expect(toIso('2026-03-01T09:00:00+01:00')).toBe('2026-03-01T08:00:00.000Z');
  });
  it('chunks', () => expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]));
  it('builds the global page URL from app and environment ARIs', () => {
    expect(decisionLogUrl('https://s', 'ari:cloud:ecosystem::app/aaa-1', 'ari:cloud:ecosystem::environment/aaa-1/bbb-2')).toBe('https://s/jira/apps/aaa-1/bbb-2');
    expect(decisionLogUrl('https://s', 'nope', 'nope')).toBeUndefined();
  });
});

describe('sync', () => {
  it('does nothing until an admin connects', async () => {
    expect(await syncDecisions([dec(1)])).toBe(0);
    await syncDecision(dec(1));
    expect(setObjects).not.toHaveBeenCalled();
    expect(await getConnectionStatus()).toEqual({ connected: false });
  });

  it('sends at most 100 objects per call', async () => {
    secrets.set('twg:connectionId', 'conn-1');
    const n = await syncDecisions(Array.from({ length: 250 }, (_, i) => dec(i + 1)));
    expect(n).toBe(250);
    expect(setObjects.mock.calls.map((c) => c[0].objects.length)).toEqual([100, 100, 50]);
    expect(setObjects.mock.calls[0][0].connectionId).toBe('conn-1');
    expect(setObjects.mock.calls[0][0].objects[0].url).toBe('https://acme.atlassian.net/browse/ENG-12');
  });

  it('never throws when the SDK fails', async () => {
    secrets.set('twg:connectionId', 'conn-1');
    setObjects.mockRejectedValueOnce(new Error('429'));
    setObjects.mockResolvedValueOnce({ success: false, error: 'bad' });
    expect(await syncDecisions(Array.from({ length: 150 }, (_, i) => dec(i + 1)))).toBe(0);
  });
});

describe('connection lifecycle', () => {
  it('stores the connection and runs a full sync on CREATED', async () => {
    listDecisions
      .mockResolvedValueOnce({ items: Array.from({ length: 100 }, (_, i) => dec(i + 1)), total: 120 })
      .mockResolvedValueOnce({ items: Array.from({ length: 20 }, (_, i) => dec(i + 101)), total: 120 });
    await onConnectionChange({ action: 'CREATED', connectionId: 'conn-9' });
    expect(secrets.get('twg:connectionId')).toBe('conn-9');
    expect(listDecisions.mock.calls.map((c) => c[0])).toEqual([{ offset: 0, limit: 100 }, { offset: 100, limit: 100 }]);
    expect(setObjects.mock.calls.map((c) => c[0].objects.length)).toEqual([100, 20]);
    const status = await getConnectionStatus();
    expect(status.connected).toBe(true);
    expect(status.lastSync).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('forgets the connection on DELETED', async () => {
    await onConnectionChange({ action: 'UPDATED', connectionId: 'conn-9' });
    expect(setObjects).not.toHaveBeenCalled();
    await onConnectionChange({ action: 'DELETED', connectionId: 'conn-9' });
    expect(await getConnectionStatus()).toEqual({ connected: false });
  });

  it('resyncs only decisions changed since the watermark, and holds it on failure', async () => {
    secrets.set('twg:connectionId', 'conn-1');
    store.set('twg:lastSync:v2', '2026-03-02T12:00:00.000Z');
    listDecisions.mockResolvedValue({ items: [dec(1), dec(2, { updatedAt: '2026-03-05 08:00:00' })], total: 2 });
    setObjects.mockResolvedValueOnce({ success: false, error: 'down' });
    expect(await resyncDecisions()).toBe(0);
    expect(setObjects.mock.calls[0][0].objects.map((o: { id: string }) => o.id)).toEqual(['precedent-dec-2']);
    expect(store.get('twg:lastSync:v2')).toBe('2026-03-02T12:00:00.000Z');

    expect(await resyncDecisions()).toBe(1);
    expect(store.get('twg:lastSync:v2')).not.toBe('2026-03-02T12:00:00.000Z');
  });
});

describe('triggers', () => {
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'We decided ' }, { type: 'text', text: 'to use Postgres' }] }] };

  it('skips comments without a decision, but not ones it cannot read', () => {
    expect(mightHoldDecision('Can you attach the logs?')).toBe(false);
    expect(mightHoldDecision(adf)).toBe(true);
    for (const s of ['The team ruled out Kafka because of cost.', 'We settled on Redis.', 'We picked Redis over Memcached.']) expect(mightHoldDecision(s)).toBe(true);
    expect(mightHoldDecision(undefined)).toBe(true);
    const mention = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { text: '@Maria Poll' } }, { type: 'text', text: ' we will go with Redis.' }] }] };
    expect(mightHoldDecision(mention)).toBe(true);
  });

  it('harvests the commented issue when enabled', async () => {
    await onIssueCommented({ issue: { key: 'ENG-1' }, comment: { body: adf } });
    expect(harvestIssue).toHaveBeenCalledWith('ENG-1');
  });

  it('skips self-generated events, unrelated comments and disabled harvest', async () => {
    await onIssueCommented({ selfGenerated: true, issue: { key: 'ENG-1' }, comment: { body: adf } });
    await onIssueCommented({ issue: { key: 'ENG-1' }, comment: { body: 'thanks!' } });
    getSettings.mockResolvedValueOnce({ harvestEnabled: false, graphConnected: false });
    await onIssueCommented({ issue: { key: 'ENG-1' }, comment: { body: adf } });
    expect(harvestIssue).not.toHaveBeenCalled();
  });

  it('never throws', async () => {
    harvestIssue.mockRejectedValueOnce(new Error('db down'));
    await expect(onIssueCommented({ issue: { key: 'ENG-1' } })).resolves.toBeUndefined();
    await expect(onIssueCommented(undefined)).resolves.toBeUndefined();
    runMigrations.mockRejectedValueOnce(new Error('migration'));
    await expect(onScheduled({})).resolves.toBeUndefined();
  });

  it('runs migrations then resyncs when connected', async () => {
    secrets.set('twg:connectionId', 'conn-1');
    listDecisions.mockResolvedValue({ items: [dec(1)], total: 1 });
    await onScheduled({});
    expect(runMigrations).toHaveBeenCalled();
    expect(setObjects).toHaveBeenCalledTimes(1);
  });
});
