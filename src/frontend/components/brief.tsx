import React, { useState } from 'react';
import {
  Box, Button, Heading, Inline, Link, Lozenge, SectionMessage, Stack, Text, User, xcss,
} from '@forge/react';
import type { Goal, Person, PrecedentBrief, RankedDecision, RelatedWork } from '../../types';
import { DecisionMeta, decisionRef, issueUrl, PersonName, StatusLozenge, TagList } from './decision-bits';

const VERDICT: Record<PrecedentBrief['verdict'], {
  appearance: 'success' | 'warning' | 'error'; title: string; body: (b: PrecedentBrief) => string;
}> = {
  CLEAR: {
    appearance: 'success',
    title: 'Clear to go',
    body: () => 'Nothing your team decided before stands in the way of this work.',
  },
  CHECK: {
    appearance: 'warning',
    title: 'Worth a look first',
    body: (b) => `${plural(b.matches.length, 'earlier decision')} touch${b.matches.length === 1 ? 'es' : ''} on this work. Skim them before you start.`,
  },
  CONFLICT: {
    appearance: 'error',
    title: 'Conflicts with an earlier decision',
    body: (b) => `This work goes against ${plural(b.conflicts.length, 'decision')} the team already made. Talk to the owner before you build.`,
  },
};

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export const VerdictHeader = ({ brief }: { brief: PrecedentBrief }) => {
  const v = VERDICT[brief.verdict];
  return <SectionMessage appearance={v.appearance} title={v.title}><Text>{v.body(brief)}</Text></SectionMessage>;
};

export const ConflictCard = ({ match, siteUrl }: { match: RankedDecision; siteUrl?: string }) => {
  const d = match.decision;
  return (
    <SectionMessage appearance="warning" title={`${decisionRef(d.id)}: ${d.title}`}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <StatusLozenge status={d.status} />
          <Text weight="medium">{match.reason}</Text>
        </Inline>
        <Text>{d.statement}</Text>
        <DecisionMeta decision={d} siteUrl={siteUrl} />
      </Stack>
    </SectionMessage>
  );
};

const row = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  backgroundColor: 'elevation.surface',
});

const quote = xcss({
  padding: 'space.100',
  borderRadius: 'border.radius',
  backgroundColor: 'color.background.neutral.subtle.hovered',
});

// Absolute score bands (scores are 0..1 from core/rank): relative bands made a weak top hit look "strong".
function relevance(score: number, _top: number): { label: string; appearance: 'success' | 'inprogress' | 'default' } {
  if (score >= 0.6) return { label: 'Strong match', appearance: 'success' };
  if (score >= 0.35) return { label: 'Possible match', appearance: 'inprogress' };
  return { label: 'Loose match', appearance: 'default' };
}

export const RelatedDecision = ({ match, topScore, siteUrl }: { match: RankedDecision; topScore: number; siteUrl?: string }) => {
  const [open, setOpen] = useState(false);
  const d = match.decision;
  const rel = relevance(match.score, topScore);
  return (
    <Box xcss={row}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="start" space="space.100">
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text weight="semibold">{decisionRef(d.id)}</Text>
              <Text weight="medium">{d.title}</Text>
            </Inline>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <StatusLozenge status={d.status} />
              <Lozenge appearance={rel.appearance}>{rel.label}</Lozenge>
              {(match.matchedWords ?? match.matchedTerms).length > 0 && (
                <Text size="small" color="color.text.subtle">Matched on: {(match.matchedWords ?? match.matchedTerms.filter((t) => !t.includes('_'))).slice(0, 4).join(', ')}</Text>
              )}
            </Inline>
          </Stack>
          <Button appearance="subtle" spacing="compact" iconAfter={open ? 'chevron-up' : 'chevron-down'} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Why'}
          </Button>
        </Inline>
        <Text>{d.statement}</Text>
        {open && (
          <Stack space="space.100">
            <Box xcss={quote}>
              <Text color="color.text.subtle">{d.rationale || 'No reasoning was recorded for this decision.'}</Text>
            </Box>
            <TagList tags={d.tags} />
            <DecisionMeta decision={d} siteUrl={siteUrl} />
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

export const SectionHeading = ({ children, hint }: { children: string; hint?: string }) => (
  <Stack space="space.025">
    <Heading size="xsmall" as="h3">{children}</Heading>
    {hint && <Text size="small" color="color.text.subtlest">{hint}</Text>}
  </Stack>
);

export const PeopleList = ({ people }: { people: Person[] }) => (
  <Stack space="space.100">
    {people.map((p) => (
      <Inline key={p.accountId} space="space.100" alignBlock="center" shouldWrap>
        <PersonName accountId={p.accountId} displayName={p.displayName} />
        <Text size="small" color="color.text.subtle">{p.why}</Text>
      </Inline>
    ))}
  </Stack>
);

export const RelatedWorkList = ({ work, goals, siteUrl }: { work: RelatedWork[]; goals: Goal[]; siteUrl?: string }) => (
  <Stack space="space.100">
    {work.map((w) => (
      <Inline key={`${w.relation}-${w.key}`} space="space.100" alignBlock="center" shouldWrap>
        <Lozenge>{w.relation}</Lozenge>
        <Link href={w.url ?? issueUrl(siteUrl, w.key)} openNewTab>{w.key}</Link>
        <Text>{w.title}</Text>
      </Inline>
    ))}
    {goals.map((g) => (
      <Inline key={g.id} space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance="discovery">Goal</Lozenge>
        {g.url ? <Link href={g.url} openNewTab>{g.name}</Link> : <Text>{g.name}</Text>}
      </Inline>
    ))}
  </Stack>
);
