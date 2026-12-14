import React, { useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, Stack, Tab, TabList, TabPanel, Tabs, Text, useProductContext, xcss,
} from '@forge/react';
import { call } from './api';
import { AsyncView, useAsync } from './components/async';
import { DecisionFormModal } from './components/decision-form';
import { DecisionsTab } from './components/decisions-tab';
import { InboxTab } from './components/inbox-tab';
import { InsightsTab } from './components/insights-tab';
import { SettingsTab } from './components/settings-tab';

const page = xcss({ padding: 'space.300' });
const tabBody = xcss({ paddingBlockStart: 'space.200' });

const App = () => {
  const context = useProductContext();
  const [stats, reloadStats] = useAsync(() => call('getStats', {}), []);
  const [version, setVersion] = useState(0);
  const [recording, setRecording] = useState(false);
  const changed = () => { reloadStats(); setVersion((v) => v + 1); };
  const tags = stats.state === 'ready' ? stats.data.topTags.map((t) => t.tag) : [];
  const inboxCount = stats.state === 'ready' ? stats.data.openSuggestions : 0;

  return (
    <Box xcss={page}>
      <Stack space="space.200">
        <Inline spread="space-between" alignBlock="center" shouldWrap space="space.200">
          <Stack space="space.050">
            <Heading size="large" as="h1">Decision Log</Heading>
            <Text color="color.text.subtle">What your team decided, why, and who to ask. Precedent checks new work against it.</Text>
          </Stack>
          <Button appearance="primary" iconBefore="add" onClick={() => setRecording(true)}>Record decision</Button>
        </Inline>
        <Tabs id="precedent-log">
          <TabList>
            <Tab>Decisions</Tab>
            <Tab>Insights</Tab>
            <Tab>{inboxCount > 0 ? `Inbox (${inboxCount})` : 'Inbox'}</Tab>
            <Tab>Settings</Tab>
          </TabList>
          <TabPanel>
            <Box xcss={tabBody}>
              <DecisionsTab version={version} tags={tags} siteUrl={context?.siteUrl} onChanged={changed} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={tabBody}>
              <AsyncView value={stats} label="Crunching the numbers" onRetry={reloadStats}>
                {(s) => <InsightsTab stats={s} />}
              </AsyncView>
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={tabBody}>
              <InboxTab version={version} siteUrl={context?.siteUrl} onChanged={changed} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={tabBody}>
              <SettingsTab localId={context?.localId} onChanged={changed} />
            </Box>
          </TabPanel>
        </Tabs>
      </Stack>
      {recording && (
        <DecisionFormModal
          heading="Record a decision"
          submitLabel="Save decision"
          initial={{ status: 'DECIDED', sourceType: 'MANUAL' }}
          onClose={() => setRecording(false)}
          onSubmit={async (input) => {
            await call('recordDecision', input);
            setRecording(false);
            changed();
          }}
        />
      )}
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
