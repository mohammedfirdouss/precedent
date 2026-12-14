import { DEMO_DECISIONS } from '../src/demo';
import type { Decision } from '../src/types';

export const NOW = new Date('2026-12-14T00:00:00Z');

export function demoLedger(): Decision[] {
  return DEMO_DECISIONS.map((d, i) => ({
    id: i + 1,
    title: d.title,
    statement: d.statement,
    rationale: d.rationale ?? '',
    status: d.status ?? 'DECIDED',
    tags: d.tags ?? [],
    ownerAccountId: d.ownerAccountId ?? null,
    sourceType: 'JIRA_ISSUE',
    sourceKey: d.sourceKey ?? null,
    sourceUrl: null,
    supersededBy: null,
    createdBy: null,
    createdAt: new Date(NOW.getTime() - d.ageDays * 86_400_000).toISOString(),
    updatedAt: NOW.toISOString(),
  }));
}

export function byTitle(ledger: Decision[], prefix: string): Decision {
  const d = ledger.find((x) => x.title.startsWith(prefix));
  if (!d) throw new Error(`no fixture ${prefix}`);
  return d;
}
