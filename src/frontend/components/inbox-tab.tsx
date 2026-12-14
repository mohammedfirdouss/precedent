import React, { useState } from 'react';
import {
  Box, Button, ButtonGroup, EmptyState, Inline, Link, Lozenge, SectionMessage, Stack, Text, User, xcss,
} from '@forge/react';
import type { Suggestion } from '../../types';
import { call } from '../api';
import { AsyncView, errorMessage, useAsync } from './async';
import { decisionRef, formatDate, issueUrl, PersonName, StatusLozenge } from './decision-bits';
import { DecisionFormModal } from './decision-form';

const card = xcss({
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  backgroundColor: 'elevation.surface',
});

const quote = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  backgroundColor: 'color.background.neutral.subtle.hovered',
});

function confidence(c: number): { label: string; appearance: 'success' | 'inprogress' | 'default' } {
  const pct = `${Math.round(c * 100)}%`;
  if (c >= 0.75) return { label: `High confidence · ${pct}`, appearance: 'success' };
  if (c >= 0.5) return { label: `Medium confidence · ${pct}`, appearance: 'inprogress' };
  return { label: `Low confidence · ${pct}`, appearance: 'default' };
}

function draftTitle(excerpt: string): string {
  const words = excerpt.replace(/\s+/g, ' ').trim().split(' ');
  return words.length > 10 ? `${words.slice(0, 10).join(' ')}…` : words.join(' ');
}

const SuggestionCard = ({ s, siteUrl, busy, onAccept, onDismiss }: {
  s: Suggestion; siteUrl?: string; busy: boolean; onAccept: () => void; onDismiss: () => void;
}) => {
  const conf = confidence(s.confidence);
  return (
    <Box xcss={card}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="center" shouldWrap space="space.100">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <StatusLozenge status={s.detectedStatus} />
            <Lozenge appearance={conf.appearance}>{conf.label}</Lozenge>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            <Link href={issueUrl(siteUrl, s.issueKey)} openNewTab>{s.issueKey}</Link>
            <Text size="small" color="color.text.subtlest">{formatDate(s.createdAt)}</Text>
          </Inline>
        </Inline>
        <Box xcss={quote}><Text>“{s.excerpt}”</Text></Box>
        <Inline spread="space-between" alignBlock="center" shouldWrap space="space.100">
          {s.authorAccountId
            ? <Inline space="space.050" alignBlock="center"><Text size="small" color="color.text.subtle">Said by</Text><PersonName accountId={s.authorAccountId} /></Inline>
            : <Text size="small" color="color.text.subtlest">Author unknown</Text>}
          <ButtonGroup>
            <Button appearance="subtle" isDisabled={busy} onClick={onDismiss}>Dismiss</Button>
            <Button appearance="primary" isDisabled={busy} onClick={onAccept}>Review and accept</Button>
          </ButtonGroup>
        </Inline>
      </Stack>
    </Box>
  );
};

export const InboxTab = ({ siteUrl, version, onChanged }: { siteUrl?: string; version: number; onChanged: () => void }) => {
  const [list, reload] = useAsync(() => call('listSuggestions', {}), [version]);
  const [accepting, setAccepting] = useState<Suggestion | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ appearance: 'success' | 'error'; text: string } | null>(null);

  const dismiss = async (s: Suggestion) => {
    setBusyId(s.id);
    try {
      await call('dismissSuggestion', { id: s.id });
      setNotice({ appearance: 'success', text: `Dismissed the suggestion from ${s.issueKey}.` });
      onChanged();
    } catch (e) {
      setNotice({ appearance: 'error', text: `Couldn't dismiss it: ${errorMessage(e)}` });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">
        Precedent reads new Jira comments and picks out lines that sound like a decision. Accept the real ones to add them to the log.
      </Text>
      {notice && <SectionMessage appearance={notice.appearance}><Text>{notice.text}</Text></SectionMessage>}
      <AsyncView value={list} label="Loading suggestions" onRetry={reload}>
        {(items) => {
          const open = items.filter((s) => s.state === 'NEW');
          if (open.length === 0) {
            return (
              <EmptyState
                header="You're all caught up"
                description="No suggested decisions right now. New ones appear here as people comment on work items. To scan older comments, use Settings › Scan last 90 days."
              />
            );
          }
          return (
            <Stack space="space.150">
              {open.map((s) => (
                <SuggestionCard
                  key={s.id}
                  s={s}
                  siteUrl={siteUrl}
                  busy={busyId === s.id}
                  onAccept={() => setAccepting(s)}
                  onDismiss={() => dismiss(s)}
                />
              ))}
            </Stack>
          );
        }}
      </AsyncView>
      {accepting && (
        <DecisionFormModal
          heading="Accept suggested decision"
          submitLabel="Add to decision log"
          intro={`From a comment on ${accepting.issueKey}. Tidy up the wording before you add it.`}
          initial={{
            title: draftTitle(accepting.excerpt),
            statement: accepting.excerpt,
            status: accepting.detectedStatus,
            ownerAccountId: accepting.authorAccountId,
            sourceType: 'JIRA_COMMENT',
            sourceKey: accepting.issueKey,
            sourceUrl: issueUrl(siteUrl, accepting.issueKey),
          }}
          onClose={() => setAccepting(null)}
          onSubmit={async (edits) => {
            const saved = await call('acceptSuggestion', { id: accepting.id, edits });
            setAccepting(null);
            setNotice({ appearance: 'success', text: `Added as ${decisionRef(saved.id)}.` });
            onChanged();
          }}
        />
      )}
    </Stack>
  );
};
