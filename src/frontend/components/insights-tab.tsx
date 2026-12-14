import React from 'react';
import {
  BarChart, Badge, Box, DonutChart, Heading, Inline, ProgressBar, Stack, Tag, Text, xcss,
} from '@forge/react';
import type { Stats } from '../../types';
import { STATUS_META, STATUSES } from './decision-bits';

const tile = xcss({
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised',
  minWidth: '180px',
  flexGrow: 1,
});

const card = xcss({
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  flexGrow: 1,
  minWidth: '320px',
});

const grow = xcss({ flexGrow: 1 });
const tagCell = xcss({ minWidth: '140px' });

const StatTile = ({ label, value, hint }: { label: string; value: number; hint: string }) => (
  <Box xcss={tile}>
    <Stack space="space.050">
      <Text size="small" color="color.text.subtle">{label}</Text>
      <Heading size="xlarge" as="div">{value.toLocaleString()}</Heading>
      <Text size="small" color="color.text.subtlest">{hint}</Text>
    </Stack>
  </Box>
);

export const InsightsTab = ({ stats }: { stats: Stats }) => {
  const byStatus = STATUSES
    .map((s) => ({ status: STATUS_META[s].label, count: stats.byStatus[s] ?? 0 }))
    .filter((r) => r.count > 0);
  const maxTag = Math.max(1, ...stats.topTags.map((t) => t.count));
  return (
    <Stack space="space.300">
      <Inline space="space.200" shouldWrap>
        <StatTile label="Decisions recorded" value={stats.total} hint="Everything your team has on record." />
        <StatTile label="Conflicts caught early" value={stats.conflictsFlagged} hint="Work flagged before it re-opened a settled question." />
        <StatTile label="Precedent checks" value={stats.checks} hint="From the issue panel, Rovo, MCP and automation." />
        <StatTile label="Suggestions waiting" value={stats.openSuggestions} hint="Decisions spotted in comments, ready to review." />
      </Inline>
      <Inline space="space.200" shouldWrap alignBlock="stretch">
        <Box xcss={card}>
          {byStatus.length
            ? <DonutChart title="Decisions by status" data={byStatus} colorAccessor="status" labelAccessor="status" valueAccessor="count" />
            : <Text color="color.text.subtlest">No decisions yet.</Text>}
        </Box>
        <Box xcss={card}>
          {stats.perMonth.length
            ? <BarChart title="Decisions per month" data={stats.perMonth} xAccessor="month" yAccessor="count" />
            : <Text color="color.text.subtlest">No activity yet.</Text>}
        </Box>
      </Inline>
      <Box xcss={card}>
        <Stack space="space.150">
          <Heading size="small" as="h3">Most discussed topics</Heading>
          {stats.topTags.length === 0 && <Text color="color.text.subtlest">Tag your decisions to see which topics come up most.</Text>}
          {stats.topTags.map((t) => (
            <Inline key={t.tag} space="space.150" alignBlock="center">
              <Box xcss={tagCell}><Tag text={t.tag} /></Box>
              <Box xcss={grow}>
                <ProgressBar value={t.count / maxTag} ariaLabel={`${t.tag}: ${t.count} decisions`} />
              </Box>
              <Badge>{t.count}</Badge>
            </Inline>
          ))}
        </Stack>
      </Box>
    </Stack>
  );
};
