import { describe, expect, it } from 'vitest';
import { buildBrief, mergePeople } from '../src/core/brief';
import { rankDecisions } from '../src/core/rank';
import { DEMO_PEOPLE } from '../src/demo';
import { demoLedger, NOW } from './core-fixtures';

const ledger = demoLedger();

function brief(text: string, extra: Partial<Parameters<typeof buildBrief>[0]> = {}) {
  const ranked = rankDecisions(ledger, { key: 'NWP-200', text }, { now: NOW, limit: 12 });
  return buildBrief({ issueKey: 'NWP-200', summary: text, ranked, names: DEMO_PEOPLE, ...extra });
}

describe('buildBrief', () => {
  it('leads with the verdict and lists conflicts first with a warning sign', () => {
    const b = brief('Add SAML SSO for Acme enterprise tenant');
    expect(b.verdict).toBe('CONFLICT');
    const lines = b.markdown.split('\n');
    expect(lines[0]).toBe('### Precedent · NWP-200 · Add SAML SSO for Acme enterprise tenant');
    expect(lines[1]).toMatch(/^⚠ \*\*Conflict\.\*\*/);
    const conflictAt = b.markdown.indexOf('**Conflicts**');
    const relatedAt = b.markdown.indexOf('**Also related**');
    expect(conflictAt).toBeGreaterThan(0);
    expect(relatedAt === -1 || relatedAt > conflictAt).toBe(true);
    expect(b.markdown).toMatch(/- ⚠ \*\*DEC-\d+ · SAML SSO for enterprise tenants\*\* — REJECTED, Sofia Mendes \/ \d{4}-\d{2}-\d{2} · NWP-102/);
    expect(b.markdown).toMatch(/_Why it was decided:_ SAML needs/);
  });

  it('loops in decision owners, conflict owners first, deduped', () => {
    const b = brief('Add SAML SSO for Acme enterprise tenant', {
      people: [{ accountId: 'demo-sofia', why: 'assignee of linked work' }, { accountId: 'u-1', displayName: 'Sam', why: 'reporter' }],
    });
    expect(b.people[0]).toMatchObject({ accountId: 'demo-sofia', displayName: 'Sofia Mendes' });
    expect(b.people[0].why).toMatch(/owns DEC-\d+ \(conflict\).*assignee of linked work/);
    expect(b.people.filter((p) => p.accountId === 'demo-sofia')).toHaveLength(1);
    expect(b.markdown).toContain('- Sam: reporter');
  });

  it('says CLEAR with a nudge to record when nothing matches', () => {
    const b = brief('Fix typo in the login page footer');
    expect(b.verdict).toBe('CLEAR');
    expect(b.conflicts).toEqual([]);
    expect(b.markdown).toMatch(/✅ \*\*Clear\.\*\*/);
    expect(b.markdown).toMatch(/record it as a decision/);
  });

  it('renders related work and goals', () => {
    const b = brief('Add exponential backoff retry to payout calls', {
      relatedWork: [{ key: 'NWP-77', title: 'Retry policy rollout', relation: 'blocks', url: 'https://x.atlassian.net/browse/NWP-77' }],
      goals: [{ id: 'g1', name: 'Payouts 99.9% reliable' }],
    });
    expect(b.verdict).toBe('CHECK');
    expect(b.markdown).toContain('- [NWP-77](https://x.atlassian.net/browse/NWP-77) Retry policy rollout (blocks)');
    expect(b.markdown).toContain('- Payouts 99.9% reliable');
  });

  it('escapes markdown in user text', () => {
    const b = buildBrief({ issueKey: 'X-1', summary: 'use *stars* and [links]', ranked: [] });
    expect(b.markdown).toContain('use \\*stars\\* and \\[links\\]');
  });
});

describe('mergePeople', () => {
  it('keeps DEC-1 when the same person also owns DEC-10, and repeats nothing', () => {
    const [p] = mergePeople([{ accountId: 'a', why: 'owns DEC-10' }, { accountId: 'a', why: 'owns DEC-1' }], [{ accountId: 'a', why: 'owns DEC-10; owns DEC-1' }]);
    expect(p.why).toBe('owns DEC-10; owns DEC-1');
  });

  it('dedupes by accountId and ignores junk', () => {
    const p = mergePeople([{ accountId: 'a', why: 'x' }], [{ accountId: 'a', displayName: 'A', why: 'y' }, { accountId: '', why: 'z' }], undefined);
    expect(p).toEqual([{ accountId: 'a', displayName: 'A', why: 'x; y' }]);
  });
});
