import React, { useState } from 'react';
import {
  Box, Button, ButtonGroup, Heading, Inline, Label, LoadingButton, Modal, ModalBody, ModalFooter,
  ModalHeader, ModalTitle, ModalTransition, SectionMessage, Select, Stack, Text, xcss,
} from '@forge/react';
import type { Decision, DecisionStatus } from '../../types';
import { call } from '../api';
import { AsyncView, errorMessage, useAsync } from './async';
import {
  DecisionMeta, decisionRef, STATUS_META, statusOptions, StatusLozenge, TagList,
} from './decision-bits';

interface Option<T> { label: string; value: T }

const panel = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius.200',
  backgroundColor: 'color.background.neutral.subtle.hovered',
});

const statusBox = xcss({ minWidth: '180px' });
const replacementBox = xcss({ minWidth: '320px' });

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <Stack space="space.050">
    <Heading size="xxsmall" as="h4">{label}</Heading>
    {children}
  </Stack>
);

export const DecisionModal = ({ id, siteUrl, onClose, onSaved }: {
  id: number; siteUrl?: string; onClose: () => void; onSaved: () => void;
}) => {
  const [decision, reload] = useAsync(() => call('getDecision', { id }), [id]);
  // Loaded here, not taken from the table, so a search does not limit which replacement can be picked.
  const [all] = useAsync(() => call('listDecisions', { limit: 200 }), []);
  const others = all.state === 'ready' ? all.data.items.filter((d) => d.id !== id) : [];
  return (
    <ModalTransition>
      <Modal onClose={onClose} width="large">
        <ModalHeader>
          <ModalTitle>{decision.state === 'ready' ? `${decisionRef(id)}: ${decision.data.title}` : decisionRef(id)}</ModalTitle>
        </ModalHeader>
        {decision.state === 'ready'
          ? <DecisionDetail decision={decision.data} others={others} siteUrl={siteUrl} onClose={onClose} onSaved={onSaved} />
          : <ModalBody><AsyncView value={decision} label="Loading decision" onRetry={reload}>{() => null}</AsyncView></ModalBody>}
      </Modal>
    </ModalTransition>
  );
};

const DecisionDetail = ({ decision: d, others, siteUrl, onClose, onSaved }: {
  decision: Decision; others: Decision[]; siteUrl?: string; onClose: () => void; onSaved: () => void;
}) => {
  const [status, setStatus] = useState<DecisionStatus>(d.status);
  const [replacement, setReplacement] = useState<number | null>(d.supersededBy);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const replacedBy = others.find((o) => o.id === d.supersededBy);
  const changed = status !== d.status || (status === 'SUPERSEDED' && replacement !== d.supersededBy);
  const needsReplacement = status === 'SUPERSEDED' && replacement === null;
  const replacementOptions = others
    .filter((o) => o.status !== 'SUPERSEDED')
    .map((o) => ({ label: `${decisionRef(o.id)}: ${o.title}`, value: o.id }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await call('updateStatus', { id: d.id, status, supersededBy: status === 'SUPERSEDED' ? replacement : null });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  };

  return (
    <>
      <ModalBody>
        <Stack space="space.200">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <StatusLozenge status={d.status} />
            <Text color="color.text.subtle">{STATUS_META[d.status].hint}</Text>
          </Inline>
          {d.status === 'SUPERSEDED' && d.supersededBy !== null && (
            <SectionMessage appearance="information">
              <Text>Replaced by {decisionRef(d.supersededBy)}{replacedBy ? `: ${replacedBy.title}` : ''}.</Text>
            </SectionMessage>
          )}
          <Field label="What was decided"><Text>{d.statement}</Text></Field>
          <Field label="Why">
            <Box xcss={panel}>
              <Text>{d.rationale || 'No reasoning was recorded for this decision.'}</Text>
            </Box>
          </Field>
          {d.tags.length > 0 && <Field label="Tags"><TagList tags={d.tags} /></Field>}
          <Field label="Owner, date and source"><DecisionMeta decision={d} siteUrl={siteUrl} /></Field>
          <Stack space="space.100">
            <Heading size="xxsmall" as="h4">Change status</Heading>
            <Inline space="space.150" shouldWrap alignBlock="end">
              <Box xcss={statusBox}>
                <Label labelFor="decision-status">Status</Label>
                <Select
                  inputId="decision-status"
                  options={statusOptions}
                  value={statusOptions.find((o) => o.value === status)}
                  onChange={(o: Option<DecisionStatus>) => setStatus(o.value)}
                />
              </Box>
              {status === 'SUPERSEDED' && (
                <Box xcss={replacementBox}>
                  <Label labelFor="decision-replacement">Replaced by</Label>
                  <Select
                    inputId="decision-replacement"
                    placeholder="Pick the newer decision"
                    options={replacementOptions}
                    value={replacementOptions.find((o) => o.value === replacement) ?? null}
                    onChange={(o: Option<number> | null) => setReplacement(o?.value ?? null)}
                  />
                </Box>
              )}
            </Inline>
            {needsReplacement && <Text size="small" color="color.text.subtle">Pick the decision that replaces this one.</Text>}
          </Stack>
          {error && <SectionMessage appearance="error" title="Couldn't update the status"><Text>{error}</Text></SectionMessage>}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <ButtonGroup>
          <Button appearance="subtle" onClick={onClose}>Close</Button>
          <LoadingButton appearance="primary" isLoading={saving} isDisabled={!changed || needsReplacement} onClick={save}>
            Save status
          </LoadingButton>
        </ButtonGroup>
      </ModalFooter>
    </>
  );
};
