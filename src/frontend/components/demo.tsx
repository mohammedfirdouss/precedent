import React, { useState } from 'react';
import { Button, EmptyState, LoadingButton, Stack, Text } from '@forge/react';
import { call } from '../api';
import { errorMessage } from './async';

export function useSeedDemo(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const seed = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await call('seedDemo', {});
      setNote(`Added ${r.decisions} decisions and ${r.suggestions} suggestions.`);
      onDone();
    } catch (e) {
      setNote(`Couldn't load demo data: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return { busy, note, seed };
}

export const DemoDataButton = ({ onDone, appearance = 'default' }: {
  onDone: () => void; appearance?: 'default' | 'primary';
}) => {
  const { busy, note, seed } = useSeedDemo(onDone);
  return (
    <Stack space="space.100">
      <LoadingButton appearance={appearance} isLoading={busy} onClick={seed}>Load demo data</LoadingButton>
      {note && <Text size="small" color="color.text.subtle">{note}</Text>}
    </Stack>
  );
};

export const EmptyLog = ({ onSeeded, onRecord }: { onSeeded: () => void; onRecord?: () => void }) => {
  const { busy, note, seed } = useSeedDemo(onSeeded);
  return (
    <Stack space="space.100">
      <EmptyState
        header="Your decision log is empty"
        description="Precedent remembers what your team decided and why, then flags new work that goes against it. Record your first decision, or load a sample set to see how it works."
        primaryAction={<LoadingButton appearance="primary" isLoading={busy} onClick={seed}>Load demo data</LoadingButton>}
        secondaryAction={onRecord ? <Button onClick={onRecord}>Record a decision</Button> : undefined}
      />
      {note && <Text size="small" color="color.text.subtle">{note}</Text>}
    </Stack>
  );
};
