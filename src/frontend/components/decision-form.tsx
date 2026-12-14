import React, { useState } from 'react';
import {
  Button, ButtonGroup, ErrorMessage, Form, HelperMessage, Label, LoadingButton, Modal, ModalBody,
  ModalFooter, ModalHeader, ModalTitle, ModalTransition, RequiredAsterisk, SectionMessage, Select,
  Stack, TextArea, Textfield, UserPicker, useForm,
} from '@forge/react';
import type { DecisionInput, DecisionStatus } from '../../types';
import { errorMessage } from './async';
import { parseTags, statusOptions, STATUS_META } from './decision-bits';

interface FormValues {
  title: string;
  statement: string;
  rationale: string;
  status: { label: string; value: DecisionStatus };
  tags: string;
  owner?: { id: string } | null;
}

export interface DecisionFormProps {
  heading: string;
  submitLabel: string;
  initial: Partial<DecisionInput>;
  intro?: string;
  onSubmit: (input: DecisionInput) => Promise<void>;
  onClose: () => void;
}

export const DecisionFormModal = ({ heading, submitLabel, initial, intro, onSubmit, onClose }: DecisionFormProps) => {
  const status = initial.status ?? 'DECIDED';
  const { register, handleSubmit, getFieldId, formState } = useForm<FormValues>({
    defaultValues: {
      title: initial.title ?? '',
      statement: initial.statement ?? '',
      rationale: initial.rationale ?? '',
      status: { label: STATUS_META[status].label, value: status },
      tags: (initial.tags ?? []).join(', '),
    },
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (v: FormValues) => {
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        ...initial,
        title: v.title.trim(),
        statement: v.statement.trim(),
        rationale: v.rationale.trim(),
        status: v.status?.value ?? status,
        tags: parseTags(v.tags),
        ownerAccountId: v.owner?.id ?? initial.ownerAccountId ?? null,
      });
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  };

  return (
    <ModalTransition>
      <Modal onClose={onClose} width="medium">
        <Form onSubmit={handleSubmit(submit)}>
          <ModalHeader>
            <ModalTitle>{heading}</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.150">
              {intro && <SectionMessage appearance="information">{intro}</SectionMessage>}
              {error && <SectionMessage appearance="error" title="Couldn't save">{error}</SectionMessage>}
              <Stack space="space.050">
                <Label labelFor={getFieldId('title')}>Title <RequiredAsterisk /></Label>
                <Textfield {...register('title', { required: true })} placeholder="e.g. Use Postgres for the billing service" />
                {formState.errors.title && <ErrorMessage>Give the decision a short title.</ErrorMessage>}
              </Stack>
              <Stack space="space.050">
                <Label labelFor={getFieldId('statement')}>What was decided <RequiredAsterisk /></Label>
                <TextArea {...register('statement', { required: true })} minimumRows={2} placeholder="One or two sentences a newcomer would understand." />
                {formState.errors.statement && <ErrorMessage>Describe what the team decided.</ErrorMessage>}
              </Stack>
              <Stack space="space.050">
                <Label labelFor={getFieldId('rationale')}>Why</Label>
                <TextArea {...register('rationale')} minimumRows={3} placeholder="The reasons, trade-offs and alternatives you ruled out." />
              </Stack>
              <Stack space="space.050">
                <Label labelFor={getFieldId('status')}>Status</Label>
                <Select {...register('status')} options={statusOptions} />
              </Stack>
              <Stack space="space.050">
                <Label labelFor={getFieldId('tags')}>Tags</Label>
                <Textfield {...register('tags')} placeholder="database, billing, auth" />
                <HelperMessage>Separate tags with commas. Tags help Precedent match this to future work.</HelperMessage>
              </Stack>
              <Stack space="space.050">
                <UserPicker {...register('owner')} label="Owner" placeholder="Who made or owns this decision?" />
                <HelperMessage>Leave empty to make yourself the owner.</HelperMessage>
              </Stack>
            </Stack>
          </ModalBody>
          <ModalFooter>
            <ButtonGroup>
              <Button appearance="subtle" onClick={onClose}>Cancel</Button>
              <LoadingButton appearance="primary" type="submit" isLoading={saving}>{submitLabel}</LoadingButton>
            </ButtonGroup>
          </ModalFooter>
        </Form>
      </Modal>
    </ModalTransition>
  );
};
