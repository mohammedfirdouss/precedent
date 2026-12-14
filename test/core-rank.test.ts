import { describe, expect, it } from 'vitest';
import { choicesIn, rankDecisions, verdictOf } from '../src/core/rank';
import { byTitle, demoLedger, NOW } from './core-fixtures';

const ledger = demoLedger();
const rank = (text: string, extra: object = {}) => rankDecisions(ledger, { text, ...extra }, { now: NOW });

function conflictsFor(text: string, extra: object = {}) {
  return rank(text, extra).filter((r) => r.conflict);
}

describe('rankDecisions', () => {
  it('puts the obvious decision first', () => {
    expect(rank('Add retry with backoff to webhook delivery')[0].decision.title).toMatch(/^Retry policy/);
    expect(rank('Store invoice amounts as decimal')[0].decision.title).toMatch(/minor units/);
    expect(rank('Set up Turborepo caching in CI for the monorepo')[0].decision.title).toMatch(/monorepo/);
  });

  it('flags a REJECTED decision the issue revives, with a reason', () => {
    const c = conflictsFor('Add SAML SSO for Acme enterprise tenant');
    expect(c.map((r) => r.decision.title)).toContain('SAML SSO for enterprise tenants');
    expect(c[0].reason).toMatch(/DEC-\d+ rejected SAML/);
  });

  it('does not flag the alternative the rejection pointed to', () => {
    const c = conflictsFor('Configure OIDC SSO for Acme enterprise tenant with Okta');
    expect(c).toEqual([]);
  });

  it('flags a DECIDED choice when the issue reaches for a rival', () => {
    const c = conflictsFor('Migrate subscriptions service from Postgres to MongoDB');
    expect(c[0]?.decision.title).toMatch(/^Postgres/);
    expect(c[0].reason).toMatch(/chose Postgres .* MongoDB/);
  });

  it('flags a GraphQL public API request', () => {
    const c = conflictsFor('Expose a GraphQL endpoint for merchants on the public API');
    expect(c.map((r) => r.decision.title)).toContain('GraphQL for the public API');
  });

  it('flags a prohibition the issue asks for', () => {
    const c = conflictsFor('Gate the new invoice editor behind an environment variable feature flag');
    expect(c.map((r) => r.decision.title)).toContain('No feature flags via environment variables');
  });

  it('flags an issue that undoes a requirement', () => {
    const c = conflictsFor('Remove idempotency key check from refunds endpoint to cut latency');
    expect(c[0]?.decision.title).toMatch(/Idempotency keys/);
    expect(c[0].reason).toMatch(/remove/);
  });

  it('flags in-house tax engine but not integrating the provider', () => {
    expect(conflictsFor('Build our own tax calculation engine for EU VAT').length).toBe(1);
    expect(conflictsFor('Integrate external tax provider for EU VAT rates')).toEqual([]);
  });

  it('stays quiet on unrelated work', () => {
    const r = rank('Fix typo in the login page footer');
    expect(verdictOf(r)).toBe('CLEAR');
    expect(r.filter((x) => x.conflict)).toEqual([]);
  });

  it('does not flag compatible work on a decided choice', () => {
    expect(conflictsFor('Add Postgres connection pooling with PgBouncer')).toEqual([]);
    expect(conflictsFor('Add exponential backoff retry to payout calls')).toEqual([]);
  });

  it('boosts by tag/label and by source key', () => {
    const plain = rank('handle dunning').find((r) => r.decision.title.startsWith('Dunning'))!;
    const tagged = rank('handle dunning', { labels: ['dunning'] }).find((r) => r.decision.title.startsWith('Dunning'))!;
    expect(tagged.score).toBeGreaterThan(plain.score);
    const linked = rankDecisions(ledger, { text: 'unrelated words', linkedKeys: ['NWP-160'] }, { now: NOW });
    expect(linked[0].decision.title).toMatch(/^Dunning/);
    expect(linked[0].reason).toMatch(/linked issue NWP-160/);
  });

  it('penalises superseded decisions below their replacement', () => {
    const r = rank('webhook retries');
    const old = r.findIndex((x) => x.decision.status === 'SUPERSEDED');
    const cur = r.findIndex((x) => x.decision.title.startsWith('Retry policy'));
    expect(cur).toBeLessThan(old);
  });

  it('decays with age', () => {
    const d = byTitle(ledger, 'Kafka');
    const young = rankDecisions([d, { ...d, id: 99, createdAt: '2020-01-01T00:00:00Z' }], { text: 'kafka ledger events' }, { now: NOW });
    expect(young[0].decision.id).toBe(d.id);
  });

  it('is monotonic: adding a matching term never lowers the score', () => {
    const d = byTitle(ledger, 'Idempotency');
    const base = 'payment api';
    const s1 = rankDecisions([d, ...ledger], { text: base }, { now: NOW }).find((r) => r.decision.id === d.id)!.score;
    const s2 = rankDecisions([d, ...ledger], { text: `${base} idempotency` }, { now: NOW }).find((r) => r.decision.id === d.id)!.score;
    expect(s2).toBeGreaterThanOrEqual(s1);
  });

  it('scores stay in [0,1], sorted, and never throw on junk', () => {
    const junk = ['', '???', '\n\n', 'a'.repeat(50000), '🤖', 'DROP TABLE decisions; --', String(Math.random())];
    for (const j of junk) {
      const r = rankDecisions(ledger, { text: j, labels: [j], linkedKeys: [j] }, { now: NOW });
      for (let i = 0; i < r.length; i++) {
        expect(r[i].score).toBeGreaterThanOrEqual(0);
        expect(r[i].score).toBeLessThanOrEqual(1);
        if (i) expect(r[i - 1].score).toBeGreaterThanOrEqual(r[i].score);
      }
    }
    expect(rankDecisions([], { text: 'x' })).toEqual([]);
  });

  it('every demo decision is findable by its own title', () => {
    for (const d of ledger) {
      const r = rankDecisions(ledger, { text: d.title }, { now: NOW });
      expect(r.slice(0, 2).map((x) => x.decision.id)).toContain(d.id);
    }
  });
});

describe('choicesIn', () => {
  it('splits picks from alternatives', () => {
    const c = choicesIn('We chose Postgres over MongoDB');
    expect([...c.picked]).toEqual(['postgres']);
    expect([...c.setAside]).toEqual(['mongo']);
    const m = choicesIn('migrate from postgres to mongodb');
    expect([...m.picked]).toEqual(['mongo']);
  });
});
