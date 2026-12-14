import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, SectionMessage, Spinner, Stack, Text, xcss } from '@forge/react';

export type Async<T> =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: T };

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): [Async<T>, () => void] {
  const [result, setResult] = useState<Async<T>>({ state: 'loading' });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let live = true;
    setResult((prev) => (prev.state === 'ready' ? prev : { state: 'loading' }));
    load().then(
      (data) => live && setResult({ state: 'ready', data }),
      (e) => live && setResult({ state: 'error', message: errorMessage(e) }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return [result, reload];
}

const centered = xcss({ padding: 'space.400' });

export const Loading = ({ label }: { label: string }) => (
  <Box xcss={centered}>
    <Stack space="space.100" alignInline="center" alignBlock="center">
      <Spinner size="large" label={label} />
      <Text color="color.text.subtlest">{label}</Text>
    </Stack>
  </Box>
);

export const ErrorState = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <SectionMessage appearance="error" title="Something went wrong">
    <Stack space="space.100">
      <Text>{message}</Text>
      <Box>
        <Button onClick={onRetry}>Try again</Button>
      </Box>
    </Stack>
  </SectionMessage>
);

export function AsyncView<T>({ value, label, onRetry, children }: {
  value: Async<T>; label: string; onRetry: () => void; children: (data: T) => React.ReactNode;
}) {
  if (value.state === 'loading') return <Loading label={label} />;
  if (value.state === 'error') return <ErrorState message={value.message} onRetry={onRetry} />;
  return <>{children(value.data)}</>;
}
