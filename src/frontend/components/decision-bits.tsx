import { DEMO_PEOPLE } from '../../demo-people';
import React from 'react';
import { Inline, Link, Lozenge, Tag, TagGroup, Text, User } from '@forge/react';
import type { LozengeProps } from '@forge/react';
import type { Decision, DecisionStatus } from '../../types';

export const STATUSES: DecisionStatus[] = ['DECIDED', 'REJECTED', 'PROPOSED', 'SUPERSEDED'];

export const STATUS_META: Record<DecisionStatus, {
  label: string; appearance: NonNullable<LozengeProps['appearance']>; hint: string;
}> = {
  DECIDED: { label: 'Decided', appearance: 'success', hint: 'The team agreed to do this.' },
  REJECTED: { label: 'Rejected', appearance: 'removed', hint: 'The team agreed not to do this.' },
  PROPOSED: { label: 'Proposed', appearance: 'inprogress', hint: 'Suggested, not agreed yet.' },
  SUPERSEDED: { label: 'Superseded', appearance: 'default', hint: 'Replaced by a later decision.' },
};

export const statusOptions = STATUSES.map((s) => ({ label: STATUS_META[s].label, value: s }));

export const decisionRef = (id: number) => `DEC-${id}`;

export const StatusLozenge = ({ status }: { status: DecisionStatus }) => (
  <Lozenge appearance={STATUS_META[status].appearance} isBold>{STATUS_META[status].label}</Lozenge>
);

export function formatDate(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const TagList = ({ tags }: { tags: string[] }) =>
  tags.length ? (
    <TagGroup>
      {tags.map((t) => <Tag key={t} text={t} />)}
    </TagGroup>
  ) : null;

/** Renders an Atlassian user, or a plain name for fictional demo teammates (their ids are not real accounts). */
export const PersonName = ({ accountId, displayName }: { accountId: string; displayName?: string }) =>
  DEMO_PEOPLE[accountId] || accountId.startsWith('demo-')
    ? <Text weight="medium">{displayName ?? DEMO_PEOPLE[accountId] ?? accountId}</Text>
    : <User accountId={accountId} />;

export const Owner = ({ accountId }: { accountId: string | null }) =>
  accountId ? <PersonName accountId={accountId} /> : <Text color="color.text.subtlest">No owner</Text>;

export function issueUrl(siteUrl: string | undefined, key: string): string {
  return siteUrl ? `${siteUrl}/browse/${key}` : `/browse/${key}`;
}

export const SourceLink = ({ decision, siteUrl }: { decision: Decision; siteUrl?: string }) => {
  // Sample decisions cite issues that don't exist on this site, so show them as text, not dead links.
  if (decision.sourceKey && decision.sourceType === 'DEMO') {
    return <Text color="color.text.subtle">{decision.sourceKey} (sample)</Text>;
  }
  if (decision.sourceKey) {
    return <Link href={decision.sourceUrl ?? issueUrl(siteUrl, decision.sourceKey)} openNewTab>{decision.sourceKey}</Link>;
  }
  if (decision.sourceUrl) return <Link href={decision.sourceUrl} openNewTab>Source</Link>;
  return <Text color="color.text.subtlest">Recorded directly</Text>;
};

export const DecisionMeta = ({ decision, siteUrl }: { decision: Decision; siteUrl?: string }) => (
  <Inline space="space.100" alignBlock="center" shouldWrap>
    <Owner accountId={decision.ownerAccountId} />
    <Text color="color.text.subtle">{formatDate(decision.createdAt)}</Text>
    <SourceLink decision={decision} siteUrl={siteUrl} />
  </Inline>
);

export function parseTags(raw: string): string[] {
  return [...new Set(raw.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))];
}
