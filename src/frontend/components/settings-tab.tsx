import React, { useState } from 'react';
import {
  Box, Code, Heading, Inline, List, ListItem, LoadingButton, Lozenge, SectionMessage, Stack, Text,
  Toggle, xcss,
} from '@forge/react';
import { call, type Settings } from '../api';
import { AsyncView, errorMessage, useAsync } from './async';
import { formatDate } from './decision-bits';
import { DemoDataButton } from './demo';

const section = xcss({
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Box xcss={section}>
    <Stack space="space.150">
      <Heading size="small" as="h3">{title}</Heading>
      {children}
    </Stack>
  </Box>
);

export function appIdFromLocalId(localId: string | undefined): string | null {
  const m = localId?.match(/extension\/([0-9a-f-]{36})\//i);
  return m ? m[1] : null;
}

const HarvestToggle = ({ settings, onSaved }: { settings: Settings; onSaved: () => void }) => {
  const [on, setOn] = useState(settings.harvestEnabled);
  const [error, setError] = useState<string | null>(null);
  const change = async () => {
    const next = !on;
    setOn(next);
    setError(null);
    try {
      await call('setSettings', { harvestEnabled: next });
      onSaved();
    } catch (e) {
      setOn(!next);
      setError(errorMessage(e));
    }
  };
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Toggle id="harvest" isChecked={on} onChange={change} label="Suggest decisions from comments" />
        <Text weight="medium">Suggest decisions from new comments</Text>
      </Inline>
      <Text size="small" color="color.text.subtle">
        When on, Precedent reads new comments and adds likely decisions to the Inbox. Nothing is added to the log until someone accepts it.
      </Text>
      {error && <SectionMessage appearance="error"><Text>Couldn't save: {error}</Text></SectionMessage>}
    </Stack>
  );
};

const Backfill = ({ onDone }: { onDone: () => void }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ appearance: 'success' | 'error'; text: string } | null>(null);
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r = await call('backfill', {});
      setResult({ appearance: 'success', text: `Scanned ${r.scanned} work items and found ${r.suggestions} possible decisions. Review them in the Inbox.` });
      onDone();
    } catch (e) {
      setResult({ appearance: 'error', text: `The scan stopped: ${errorMessage(e)}` });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack space="space.100">
      <Text>Look through comments on work items updated in the last 90 days and suggest the decisions hidden in them.</Text>
      <Box><LoadingButton isLoading={busy} onClick={run}>Scan last 90 days</LoadingButton></Box>
      {result && <SectionMessage appearance={result.appearance}><Text>{result.text}</Text></SectionMessage>}
    </Stack>
  );
};

export const SettingsTab = ({ localId, onChanged }: { localId?: string; onChanged: () => void }) => {
  const [settings, reload] = useAsync(() => call('getSettings', {}), []);
  const appId = appIdFromLocalId(localId);
  const mcpUrl = `https://mcp.atlassian.com/forge/${appId ?? '<appId>'}`;
  return (
    <Stack space="space.200">
      <AsyncView value={settings} label="Loading settings" onRetry={reload}>
        {(s) => (
          <Stack space="space.200">
            <Section title="Harvest decisions from comments">
              <HarvestToggle settings={s} onSaved={reload} />
              <Backfill onDone={onChanged} />
            </Section>
            <Section title="Teamwork Graph">
              <Inline space="space.100" alignBlock="center">
                <Lozenge appearance={s.graphConnected ? 'success' : 'default'} isBold>
                  {s.graphConnected ? 'Connected' : 'Not connected'}
                </Lozenge>
                {s.lastSync && <Text size="small" color="color.text.subtle">Last synced {formatDate(s.lastSync)}</Text>}
              </Inline>
              <Text>
                When connected, every decision shows up in Rovo Search, Rovo Chat and Smart Links next to the work items it came from.
              </Text>
              {!s.graphConnected && (
                <Text>
                  An admin can turn this on in admin.atlassian.com: open Connected apps, choose Precedent, then open Connections and connect "Precedent decisions".
                </Text>
              )}
            </Section>
          </Stack>
        )}
      </AsyncView>
      <Section title="Demo data">
        <Text>Add a realistic sample set of decisions and suggestions so you can try Precedent straight away.</Text>
        <DemoDataButton onDone={() => { reload(); onChanged(); }} />
      </Section>
      <Section title="Use Precedent everywhere">
        <List type="unordered">
          <ListItem>
            <Text><Text as="strong">In Rovo Chat.</Text> Pick the Precedent agent and ask "Has anything been decided about ENG-42?"</Text>
          </ListItem>
          <ListItem>
            <Text><Text as="strong">In your editor.</Text> Add the MCP server <Code>{mcpUrl}</Code> to Claude Code, Cursor or Rovo Studio, then sign in with your Atlassian account.</Text>
          </ListItem>
          <ListItem>
            <Text><Text as="strong">With automation.</Text> Create a Jira rule that runs when a work item is assigned or labelled <Code>precedent-check</Code>, asks the Precedent agent to check it, and posts the reply as a comment.</Text>
          </ListItem>
        </List>
      </Section>
    </Stack>
  );
};
