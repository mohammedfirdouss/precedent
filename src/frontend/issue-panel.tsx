import React, { useState } from 'react';
import ForgeReconciler, {
  Button, ButtonGroup, Inline, SectionMessage, Stack, Text, useProductContext,
} from '@forge/react';
import { rovo } from '@forge/bridge';
import { call } from './api';
import type { PrecedentBrief } from '../types';
import { AsyncView, errorMessage, useAsync } from './components/async';
import {
  ConflictCard, PeopleList, RelatedDecision, RelatedWorkList, SectionHeading, VerdictHeader,
} from './components/brief';
import { DecisionFormModal } from './components/decision-form';
import { decisionRef } from './components/decision-bits';
import { EmptyLog } from './components/demo';

interface PanelData { brief: PrecedentBrief; logSize: number }

const App = () => {
  const context = useProductContext();
  const issueKey: string | undefined = context?.extension?.issue?.key;
  const siteUrl = context?.siteUrl;
  const [data, reload] = useAsync<PanelData>(async () => {
    const [brief, page] = await Promise.all([
      call('getBrief', { issueKey }),
      call('listDecisions', { limit: 1 }),
    ]);
    return { brief, logSize: page.total };
  }, [issueKey]);
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState<{ appearance: 'success' | 'warning'; text: string } | null>(null);

  if (!context) return <AsyncView value={{ state: 'loading' }} label="Checking for precedent" onRetry={reload}>{() => null}</AsyncView>;

  const askRovo = async () => {
    try {
      await rovo.open({
        type: 'forge', agentKey: 'precedent-agent', agentName: 'Precedent',
        prompt: `Check ${issueKey ?? 'this work item'} for precedent`,
      });
    } catch (e) {
      setNotice({ appearance: 'warning', text: `Rovo isn't available here yet (${errorMessage(e)}). You can still ask the Precedent agent from Rovo Chat.` });
    }
  };

  return (
    <Stack space="space.200">
      {notice && <SectionMessage appearance={notice.appearance}><Text>{notice.text}</Text></SectionMessage>}
      <AsyncView value={data} label="Checking for precedent" onRetry={reload}>
        {({ brief, logSize }) => logSize === 0
          ? <EmptyLog onSeeded={reload} onRecord={() => setRecording(true)} />
          : <BriefView brief={brief} siteUrl={siteUrl} />}
      </AsyncView>
      <Inline space="space.100">
        <ButtonGroup>
          <Button appearance="primary" iconBefore="add" onClick={() => setRecording(true)}>Record decision</Button>
          <Button iconBefore="lightbulb" onClick={askRovo}>Ask Precedent</Button>
          <Button appearance="subtle" iconBefore="refresh" onClick={reload}>Refresh</Button>
        </ButtonGroup>
      </Inline>
      {recording && (
        <DecisionFormModal
          heading="Record a decision"
          submitLabel="Save decision"
          intro={issueKey ? `This decision will link back to ${issueKey}.` : undefined}
          initial={{
            status: 'DECIDED',
            sourceType: 'JIRA_ISSUE',
            sourceKey: issueKey ?? null,
            sourceUrl: issueKey && siteUrl ? `${siteUrl}/browse/${issueKey}` : null,
          }}
          onClose={() => setRecording(false)}
          onSubmit={async (input) => {
            const saved = await call('recordDecision', input);
            setRecording(false);
            setNotice({ appearance: 'success', text: `Saved as ${decisionRef(saved.id)}. Future work that touches it will be flagged.` });
            reload();
          }}
        />
      )}
    </Stack>
  );
};

const BriefView = ({ brief, siteUrl }: { brief: PrecedentBrief; siteUrl?: string }) => {
  const conflictIds = new Set(brief.conflicts.map((c) => c.decision.id));
  const related = brief.matches.filter((m) => !conflictIds.has(m.decision.id)).slice(0, 5);
  const topScore = Math.max(0, ...brief.matches.map((m) => m.score));
  return (
    <Stack space="space.250">
      <VerdictHeader brief={brief} />
      {brief.conflicts.length > 0 && (
        <Stack space="space.100">
          <SectionHeading hint="Earlier decisions this work appears to go against.">Conflicts</SectionHeading>
          {brief.conflicts.map((c) => <ConflictCard key={c.decision.id} match={c} siteUrl={siteUrl} />)}
        </Stack>
      )}
      <Stack space="space.100">
        <SectionHeading hint="Ranked by how closely they match this work item.">Related decisions</SectionHeading>
        {related.length
          ? related.map((m) => <RelatedDecision key={m.decision.id} match={m} topScore={topScore} siteUrl={siteUrl} />)
          : <Text color="color.text.subtlest">No other decisions match this work item.</Text>}
      </Stack>
      {brief.people.length > 0 && (
        <Stack space="space.100">
          <SectionHeading hint="People who made related decisions or work on related items.">Loop in</SectionHeading>
          <PeopleList people={brief.people} />
        </Stack>
      )}
      {(brief.relatedWork.length > 0 || brief.goals.length > 0) && (
        <Stack space="space.100">
          <SectionHeading hint="From the Teamwork Graph.">Related work and goals</SectionHeading>
          <RelatedWorkList work={brief.relatedWork} goals={brief.goals} siteUrl={siteUrl} />
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
