import React, { useEffect, useState } from 'react';
import {
  Box, DynamicTable, Inline, Pressable, Select, Stack, Text, Textfield, xcss,
} from '@forge/react';
import type { Decision, DecisionStatus } from '../../types';
import { call } from '../api';
import { AsyncView, useAsync } from './async';
import {
  decisionRef, formatDate, Owner, SourceLink, StatusLozenge, statusOptions, TagList,
} from './decision-bits';
import { DecisionModal } from './decision-modal';
import { EmptyLog } from './demo';

const PAGE_LIMIT = 200;
const filterBox = xcss({ minWidth: '180px' });
const searchBox = xcss({ flexGrow: 1, minWidth: '240px' });
const titleLink = xcss({ padding: 'space.0', backgroundColor: 'color.background.neutral.subtle', textAlign: 'start' });

interface Option<T> { label: string; value: T }

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const head = {
  cells: [
    { key: 'id', content: 'ID', isSortable: true, width: 8 },
    { key: 'title', content: 'Decision', isSortable: true, width: 34 },
    { key: 'status', content: 'Status', isSortable: true, width: 12 },
    { key: 'tags', content: 'Tags', width: 18 },
    { key: 'owner', content: 'Owner', width: 14 },
    { key: 'date', content: 'Date', isSortable: true, width: 10 },
    { key: 'source', content: 'Source', width: 10 },
  ],
};

export const DecisionsTab = ({ tags, siteUrl, version, onChanged }: {
  tags: string[]; siteUrl?: string; version: number; onChanged: () => void;
}) => {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Option<DecisionStatus> | null>(null);
  const [tag, setTag] = useState<Option<string> | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const query = useDebounced(q.trim(), 300);
  const [list, reload] = useAsync(
    () => call('listDecisions', { q: query || undefined, status: status?.value, tag: tag?.value, limit: PAGE_LIMIT }),
    [query, status?.value, tag?.value, version],
  );
  const filtered = Boolean(query || status || tag);

  const rows = (items: Decision[]) => items.map((d) => ({
    key: String(d.id),
    cells: [
      { key: d.id, content: <Text weight="semibold">{decisionRef(d.id)}</Text> },
      { key: d.title.toLowerCase(), content: <Pressable xcss={titleLink} onClick={() => setOpenId(d.id)}><Text color="color.link">{d.title}</Text></Pressable> },
      { key: d.status, content: <StatusLozenge status={d.status} /> },
      { key: 'tags', content: <TagList tags={d.tags} /> },
      { key: 'owner', content: <Owner accountId={d.ownerAccountId} /> },
      { key: d.createdAt, content: <Text>{formatDate(d.createdAt)}</Text> },
      { key: 'source', content: <SourceLink decision={d} siteUrl={siteUrl} /> },
    ],
  }));

  return (
    <Stack space="space.200">
      <Inline space="space.150" alignBlock="end" shouldWrap>
        <Box xcss={searchBox}>
          {/* Uncontrolled: a value sent back over the Forge bridge overwrites letters typed in the meantime. */}
          <Textfield
            name="search"
            placeholder="Search decisions, reasons and tags"
            defaultValue={q}
            onChange={(e) => setQ(String(e.target.value ?? ''))}
          />
        </Box>
        <Box xcss={filterBox}>
          <Select
            placeholder="Any status"
            isClearable
            options={statusOptions}
            value={status}
            onChange={(v: Option<DecisionStatus> | null) => setStatus(v)}
          />
        </Box>
        <Box xcss={filterBox}>
          <Select
            placeholder="Any tag"
            isClearable
            options={tags.map((t) => ({ label: t, value: t }))}
            value={tag}
            onChange={(v: Option<string> | null) => setTag(v)}
          />
        </Box>
      </Inline>
      <AsyncView value={list} label="Loading decisions" onRetry={reload}>
        {({ items, total }) => {
          if (total === 0 && !filtered) return <EmptyLog onSeeded={onChanged} />;
          return (
            <Stack space="space.100">
              <Text size="small" color="color.text.subtle">
                {total > items.length ? `Showing the ${items.length} best matches of ${total} decisions.` : `${total} decision${total === 1 ? '' : 's'}`}
              </Text>
              <DynamicTable
                caption="Decisions"
                head={head}
                rows={rows(items)}
                rowsPerPage={10}
                defaultSortKey={query ? undefined : 'date'}
                defaultSortOrder="DESC"
                emptyView={<Text>No decisions match these filters.</Text>}
              />
            </Stack>
          );
        }}
      </AsyncView>
      {openId !== null && list.state === 'ready' && (
        <DecisionModal
          id={openId}
          siteUrl={siteUrl}
          others={list.data.items.filter((d) => d.id !== openId)}
          onClose={() => setOpenId(null)}
          onSaved={() => { setOpenId(null); onChanged(); }}
        />
      )}
    </Stack>
  );
};
