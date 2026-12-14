import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestTeamworkGraph = vi.fn();
const requestJira = vi.fn();
const runtime = { contextAri: 'ari:cloud:jira::site/a436116f-02ce-4520-8fbb-7301462a1674' };

vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestTeamworkGraph }), asApp: () => ({ requestJira }) },
  __getRuntime: () => runtime,
  route: (s: TemplateStringsArray, ...v: unknown[]) => s.reduce((a, p, i) => a + p + (i < v.length ? String(v[i]) : ''), ''),
}));

import {
  ISSUE_CONTEXT_QUERY, ISSUE_CONTEXT_QUERY_BASIC, cloudIdFromContextAri, getIssueGraphContext, getPeopleForIssues,
  mapIssueContext, peopleFromIssues, userTeamsQuery, withTeams, workItemAri,
} from '../src/integrations/twg';

const item = (key: string, summary: string, assignee?: { accountId: string; name: string }) => ({
  node: { __typename: 'JiraWorkItem', id: `ari:cloud:jira:site:issue/${key}`, key, summary,
    webUrl: `https://acme.atlassian.net/browse/${key}`, assignee: assignee ? { __typename: 'AtlassianUser', ...assignee } : null },
});

// Shape follows the curated-queries docs: Relay connections of union nodes, aliased per hierarchy kind.
const fixture = {
  parent: { edges: [item('ENG-1', 'Auth epic', { accountId: 'u-ada', name: 'Ada' })] },
  child: { edges: [] },
  blocks: { edges: [item('ENG-9', 'Ship SSO')] },
  blockedBy: { edges: [item('ENG-7', 'Pick IdP', { accountId: 'u-bob', name: 'Bob' }), item('ENG-1', 'Auth epic')] },
  linked: { edges: [item('ENG-42', 'self link'), null, { node: null }] },
  goals: { edges: [{ node: { __typename: 'AtlassianGoal', id: 'ari:cloud:townsquare:site:goal/G1', name: 'Enterprise ready', urlStr: 'https://home/goal/G1' } }] },
};

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });

beforeEach(() => {
  requestTeamworkGraph.mockReset();
  requestJira.mockReset();
  runtime.contextAri = 'ari:cloud:jira::site/a436116f-02ce-4520-8fbb-7301462a1674';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('ARIs', () => {
  it('builds work item and reads site id from the context ARI', () => {
    expect(cloudIdFromContextAri(runtime.contextAri)).toBe('a436116f-02ce-4520-8fbb-7301462a1674');
    expect(cloudIdFromContextAri(undefined)).toBeNull();
    expect(cloudIdFromContextAri('ari:cloud:ecosystem::installation/x')).toBeNull();
    expect(workItemAri('c1', '10042')).toBe('ari:cloud:jira:c1:issue/10042');
  });
});

describe('queries', () => {
  it('ask each hierarchy kind under its own alias, plus goals', () => {
    for (const k of ['PARENT', 'CHILD', 'BLOCKS', 'BLOCKED_BY', 'LINKED']) expect(ISSUE_CONTEXT_QUERY).toContain(`kinds: [${k}]`);
    expect(ISSUE_CONTEXT_QUERY).toContain('jiraWorkItemGoals(id: $id');
    expect(ISSUE_CONTEXT_QUERY).toContain('assignee');
    expect(ISSUE_CONTEXT_QUERY_BASIC).not.toContain('assignee');
    expect(userTeamsQuery(2)).toContain('u1: atlassianUserInTeams(userId: $u1');
  });
});

describe('mapIssueContext', () => {
  it('maps related work by priority, dedupes and drops the issue itself', () => {
    const ctx = mapIssueContext(fixture, 'eng-42');
    expect(ctx.relatedWork).toEqual([
      { key: 'ENG-7', title: 'Pick IdP', relation: 'blocked by', url: 'https://acme.atlassian.net/browse/ENG-7' },
      { key: 'ENG-1', title: 'Auth epic', relation: 'blocked by', url: 'https://acme.atlassian.net/browse/ENG-1' },
      { key: 'ENG-9', title: 'Ship SSO', relation: 'blocks', url: 'https://acme.atlassian.net/browse/ENG-9' },
    ]);
    expect(ctx.goals).toEqual([{ id: 'ari:cloud:townsquare:site:goal/G1', name: 'Enterprise ready', url: 'https://home/goal/G1' }]);
    expect(ctx.people).toEqual([{ accountId: 'u-bob', displayName: 'Bob', why: 'Assignee of ENG-7 (blocked by)' }]);
  });

  it('tolerates missing or partial data', () => {
    expect(mapIssueContext(null, 'X-1')).toEqual({ relatedWork: [], goals: [], people: [] });
    expect(mapIssueContext({ parent: null, goals: { edges: null } }, 'X-1').relatedWork).toEqual([]);
  });
});

describe('people helpers', () => {
  it('lists assignees before reporters without duplicates', () => {
    const people = peopleFromIssues([
      { id: '1', key: 'A-1', fields: { assignee: { accountId: 'a', displayName: 'Ann' }, reporter: { accountId: 'b' } } },
      { id: '2', key: 'A-2', fields: { assignee: { accountId: 'b' }, reporter: { accountId: 'a' } } },
    ]);
    expect(people).toEqual([
      { accountId: 'a', displayName: 'Ann', why: 'Assignee of A-1' },
      { accountId: 'b', why: 'Assignee of A-2' },
    ]);
  });

  it('appends team names in alias order', () => {
    const people = [{ accountId: 'a', why: 'Assignee of A-1' }, { accountId: 'b', why: 'Reporter of A-2' }];
    const data = { u0: { edges: [{ node: { __typename: 'AtlassianTeam', id: 't', displayName: 'Payments' } }] }, u1: { edges: [] } };
    expect(withTeams(people, ['a', 'b'], data)).toEqual([
      { accountId: 'a', why: 'Assignee of A-1; team Payments' },
      { accountId: 'b', why: 'Reporter of A-2' },
    ]);
  });
});

describe('getIssueGraphContext', () => {
  it('queries the work item ARI as the user and enriches people with teams', async () => {
    requestTeamworkGraph
      .mockResolvedValueOnce(ok({ data: fixture }))
      .mockResolvedValueOnce(ok({ data: { u0: { edges: [{ node: { displayName: 'Identity' } }] } } }));
    const ctx = await getIssueGraphContext('ENG-42', '10042');
    expect(requestTeamworkGraph.mock.calls[0][1]).toEqual({ id: 'ari:cloud:jira:a436116f-02ce-4520-8fbb-7301462a1674:issue/10042' });
    expect(requestTeamworkGraph.mock.calls[1][1]).toEqual({ u0: 'ari:cloud:identity::user/u-bob' });
    expect(ctx.relatedWork).toHaveLength(3);
    expect(ctx.people[0].why).toBe('Assignee of ENG-7 (blocked by); team Identity');
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('looks up the issue id when only the key is known', async () => {
    requestJira.mockResolvedValueOnce(ok({ id: '777' }));
    requestTeamworkGraph.mockResolvedValue(ok({ data: {} }));
    await getIssueGraphContext('ENG-5');
    expect(requestJira.mock.calls[0][0]).toBe('/rest/api/3/issue/ENG-5?fields=summary');
    expect(requestTeamworkGraph.mock.calls[0][1]).toEqual({ id: 'ari:cloud:jira:a436116f-02ce-4520-8fbb-7301462a1674:issue/777' });
  });

  it('retries without assignees when the full query is rejected', async () => {
    requestTeamworkGraph
      .mockResolvedValueOnce(ok({ errors: [{ message: 'Unknown field assignee' }] }))
      .mockResolvedValueOnce(ok({ data: { blocks: fixture.blocks } }));
    const ctx = await getIssueGraphContext('ENG-42', '1');
    expect(requestTeamworkGraph.mock.calls[1][0]).toBe(ISSUE_CONTEXT_QUERY_BASIC);
    expect(ctx.relatedWork.map((r) => r.key)).toEqual(['ENG-9']);
  });

  it('fails soft when there is no user context', async () => {
    requestTeamworkGraph.mockRejectedValue(new Error('NeedsAuthenticationError'));
    await expect(getIssueGraphContext('ENG-42', '1')).resolves.toEqual({ relatedWork: [], goals: [], people: [] });
  });

  it('fails soft without a site id', async () => {
    runtime.contextAri = '';
    await expect(getIssueGraphContext('ENG-42', '1')).resolves.toEqual({ relatedWork: [], goals: [], people: [] });
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
  });

  it('gives up after the time budget', async () => {
    vi.useFakeTimers();
    requestTeamworkGraph.mockReturnValue(new Promise(() => {}));
    const p = getIssueGraphContext('ENG-42', '1');
    await vi.advanceTimersByTimeAsync(3001);
    await expect(p).resolves.toEqual({ relatedWork: [], goals: [], people: [] });
    vi.useRealTimers();
  });
});

describe('getPeopleForIssues', () => {
  it('searches only well-formed keys and fails soft', async () => {
    requestJira.mockResolvedValueOnce(ok({ issues: [{ id: '1', key: 'A-1', fields: { assignee: { accountId: 'a' } } }] }));
    requestTeamworkGraph.mockResolvedValueOnce(ok({ data: { u0: { edges: [] } } }));
    expect(await getPeopleForIssues(['A-1', 'A-1', 'bad key)'])).toEqual([{ accountId: 'a', why: 'Assignee of A-1' }]);
    expect(JSON.parse(requestJira.mock.calls[0][1].body).jql).toBe('key in (A-1)');

    requestJira.mockRejectedValueOnce(new Error('boom'));
    expect(await getPeopleForIssues(['A-2'])).toEqual([]);
    expect(await getPeopleForIssues([])).toEqual([]);
  });
});
