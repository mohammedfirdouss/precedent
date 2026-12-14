// Teamwork Graph reads through curated queries. Every export fails soft to empty results.
import api, { __getRuntime, route } from '@forge/api';
import type { Goal, Person, RelatedWork } from '../types';

export interface IssueGraphContext { relatedWork: RelatedWork[]; goals: Goal[]; people: Person[] }

const EMPTY: IssueGraphContext = { relatedWork: [], goals: [], people: [] };
const BUDGET_MS = 3000;
const MAX_PEOPLE = 10;
const MAX_TEAM_LOOKUPS = 5;

// Order is priority: when an item appears under several kinds, the first kind wins.
const HIERARCHY = [
  { alias: 'blockedBy', kind: 'BLOCKED_BY', relation: 'blocked by' },
  { alias: 'blocks', kind: 'BLOCKS', relation: 'blocks' },
  { alias: 'parent', kind: 'PARENT', relation: 'parent' },
  { alias: 'child', kind: 'CHILD', relation: 'child' },
  { alias: 'linked', kind: 'LINKED', relation: 'linked' },
] as const;

const WORK_ITEM_FIELDS = 'id key summary webUrl';
const ASSIGNEE_FIELDS = 'assignee { __typename ... on AtlassianUser { accountId name } }';

function issueContextQuery(withAssignee: boolean): string {
  const node = `__typename ... on JiraWorkItem { ${WORK_ITEM_FIELDS}${withAssignee ? ` ${ASSIGNEE_FIELDS}` : ''} }`;
  const hierarchy = HIERARCHY.map(
    (h) => `${h.alias}: jiraWorkItemHierarchy(id: $id, kinds: [${h.kind}], first: 25) { edges { node { ${node} } } }`,
  ).join('\n  ');
  return `query precedent_issueGraphContext($id: ID!) {
  ${hierarchy}
  goals: jiraWorkItemGoals(id: $id, first: 25) { edges { node { __typename ... on AtlassianGoal { id name urlStr: url } } } }
}`;
}

/** The full query asks for assignees; the basic one drops them in case that selection is rejected. */
export const ISSUE_CONTEXT_QUERY = issueContextQuery(true);
export const ISSUE_CONTEXT_QUERY_BASIC = issueContextQuery(false);

export function userTeamsQuery(count: number): string {
  const vars = Array.from({ length: count }, (_, i) => `$u${i}: ID!`).join(', ');
  const fields = Array.from(
    { length: count },
    (_, i) => `u${i}: atlassianUserInTeams(userId: $u${i}, first: 5) { edges { node { __typename ... on AtlassianTeam { id displayName } } } }`,
  ).join('\n  ');
  return `query precedent_userTeams(${vars}) {\n  ${fields}\n}`;
}

interface Edge<N> { node?: N | null }
interface Connection<N> { edges?: (Edge<N> | null)[] | null }
interface TwgWorkItem { __typename?: string; id?: string; key?: string | null; summary?: string | null;
  webUrl?: string | null; assignee?: { accountId?: string | null; name?: string | null } | null }
interface TwgGoal { __typename?: string; id?: string; name?: string | null; urlStr?: string | null }
interface TwgTeam { __typename?: string; id?: string; displayName?: string | null }
export type IssueContextData = Partial<Record<(typeof HIERARCHY)[number]['alias'], Connection<TwgWorkItem> | null>>
  & { goals?: Connection<TwgGoal> | null };
export type UserTeamsData = Record<string, Connection<TwgTeam> | null | undefined>;

const nodes = <N>(c: Connection<N> | null | undefined): N[] =>
  (c?.edges ?? []).map((e) => e?.node).filter((n): n is N => !!n);

export const workItemAri = (cloudId: string, issueId: string) => `ari:cloud:jira:${cloudId}:issue/${issueId}`;
export const userAri = (accountId: string) => `ari:cloud:identity::user/${accountId}`;

/** Cloud id from the invocation's context ARI, e.g. `ari:cloud:jira::site/<cloudId>`. */
export function cloudIdFromContextAri(contextAri: string | undefined): string | null {
  const m = /^ari:cloud:[a-z]+::site\/([0-9a-f-]+)$/i.exec(contextAri ?? '');
  return m ? m[1] : null;
}

/** Maps the curated-query response to the brief's related work, goals and people. Pure. */
export function mapIssueContext(data: IssueContextData | null | undefined, selfKey: string): IssueGraphContext {
  if (!data) return { relatedWork: [], goals: [], people: [] };
  const relatedWork: RelatedWork[] = [];
  const people: Person[] = [];
  const seenKeys = new Set([selfKey.toUpperCase()]);
  const seenPeople = new Set<string>();
  for (const h of HIERARCHY) {
    for (const item of nodes(data[h.alias])) {
      if (!item.key || seenKeys.has(item.key.toUpperCase())) continue;
      seenKeys.add(item.key.toUpperCase());
      relatedWork.push({ key: item.key, title: item.summary ?? item.key, relation: h.relation,
        ...(item.webUrl ? { url: item.webUrl } : {}) });
      const a = item.assignee;
      if (a?.accountId && !seenPeople.has(a.accountId) && people.length < MAX_PEOPLE) {
        seenPeople.add(a.accountId);
        people.push({ accountId: a.accountId, ...(a.name ? { displayName: a.name } : {}),
          why: `Assignee of ${item.key} (${h.relation})` });
      }
    }
  }
  const goals: Goal[] = nodes(data.goals)
    .filter((g): g is TwgGoal & { id: string } => !!g.id)
    .map((g) => ({ id: g.id, name: g.name ?? g.id, ...(g.urlStr ? { url: g.urlStr } : {}) }));
  return { relatedWork, goals, people };
}

/** Appends team names from `atlassianUserInTeams` (aliased u0..uN in `accountIds` order) to each person's why. Pure. */
export function withTeams(people: Person[], accountIds: string[], data: UserTeamsData | null | undefined): Person[] {
  if (!data) return people;
  const teamsBy = new Map(accountIds.map((id, i) => [id,
    nodes(data[`u${i}`]).map((t) => t.displayName).filter((n): n is string => !!n)]));
  return people.map((p) => {
    const teams = teamsBy.get(p.accountId) ?? [];
    return teams.length ? { ...p, why: `${p.why}; team ${teams.slice(0, 2).join(', ')}` } : p;
  });
}

interface JiraSearchIssue { id: string; key: string; fields?: {
  assignee?: { accountId?: string; displayName?: string } | null;
  reporter?: { accountId?: string; displayName?: string } | null } }

/** Assignees then reporters of the given issues, deduped. Pure. */
export function peopleFromIssues(issues: JiraSearchIssue[]): Person[] {
  const out: Person[] = [];
  const seen = new Set<string>();
  const add = (u: { accountId?: string; displayName?: string } | null | undefined, why: string) => {
    if (!u?.accountId || seen.has(u.accountId) || out.length >= MAX_PEOPLE) return;
    seen.add(u.accountId);
    out.push({ accountId: u.accountId, ...(u.displayName ? { displayName: u.displayName } : {}), why });
  };
  for (const i of issues) add(i.fields?.assignee, `Assignee of ${i.key}`);
  for (const i of issues) add(i.fields?.reporter, `Reporter of ${i.key}`);
  return out;
}

class TwgError extends Error {}

async function twg<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const op = /query\s+(\w+)/.exec(query)?.[1];
  const res = await api.asUser().requestTeamworkGraph(query, variables, op);
  if (!res.ok) throw new TwgError(`TWG HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { data?: T | null; errors?: { message?: string }[] };
  if (json.errors?.length) {
    const msg = json.errors.map((e) => `${(e as { path?: unknown[] }).path?.join('.') ?? '?'}: ${(e.message ?? "").slice(0, 80)}`).join('; ').slice(0, 600);
    if (!json.data) throw new TwgError(`TWG errors: ${msg}`);
    const nulls = Object.entries(json.data as Record<string, unknown>).filter(([, v]) => v == null).map(([k]) => k);
    console.warn(`[twg] ${op ?? 'query'} partial errors (null: ${nulls.join(',') || 'none'}): ${msg}`);
  }
  return (json.data ?? {}) as T;
}

async function withDeadline<T>(work: Promise<T>, ms: number, fallback: T, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => { console.warn(`[twg] ${label} exceeded ${ms}ms`); resolve(fallback); }, ms);
  });
  try {
    return await Promise.race([work.catch((e: unknown) => {
      console.warn(`[twg] ${label} failed: ${e instanceof Error ? e.message : String(e)}`);
      return fallback;
    }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function cloudId(): string | null {
  try { return cloudIdFromContextAri(__getRuntime().contextAri); } catch { return null; }
}

async function issueIdFor(issueKey: string): Promise<string> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
  if (!res.ok) throw new TwgError(`issue ${issueKey} lookup HTTP ${res.status}`);
  return ((await res.json()) as { id: string }).id;
}

async function teamsFor(people: Person[]): Promise<Person[]> {
  const ids = people.slice(0, MAX_TEAM_LOOKUPS).map((p) => p.accountId);
  if (!ids.length) return people;
  const vars = Object.fromEntries(ids.map((id, i) => [`u${i}`, userAri(id)]));
  return withTeams(people, ids, await twg<UserTeamsData>(userTeamsQuery(ids.length), vars));
}

async function loadIssueContext(issueKey: string, issueId?: string): Promise<IssueGraphContext> {
  const site = cloudId();
  if (!site) { console.warn('[twg] no site cloud id in context'); return EMPTY; }
  const id = workItemAri(site, issueId ?? (await issueIdFor(issueKey)));
  let data: IssueContextData;
  try {
    data = await twg<IssueContextData>(ISSUE_CONTEXT_QUERY, { id });
  } catch (e) {
    if (!(e instanceof TwgError)) throw e;
    console.warn(`[twg] full context query failed, retrying without assignees: ${e.message}`);
    data = await twg<IssueContextData>(ISSUE_CONTEXT_QUERY_BASIC, { id });
  }
  // TWG intermittently returns null for single hierarchy aliases ("In evaluation not implemented yet"); one retry fills most gaps.
  const missing = HIERARCHY.filter((h) => data[h.alias] == null);
  if (missing.length) {
    const again = await twg<IssueContextData>(ISSUE_CONTEXT_QUERY_BASIC, { id }).catch(() => ({} as IssueContextData));
    for (const h of missing) if (again[h.alias] != null) data = { ...data, [h.alias]: again[h.alias] };
  }
  const ctx = mapIssueContext(data, issueKey);
  return { ...ctx, people: await teamsFor(ctx.people).catch(() => ctx.people) };
}

/** Related work, goals and people for one work item, from TWG curated queries. Never throws. */
export async function getIssueGraphContext(issueKey: string, issueId?: string): Promise<IssueGraphContext> {
  return withDeadline(loadIssueContext(issueKey, issueId), BUDGET_MS, EMPTY, `context ${issueKey}`);
}

async function loadPeople(issueKeys: string[]): Promise<Person[]> {
  const keys = [...new Set(issueKeys.filter((k) => /^[A-Z][A-Z0-9_]*-\d+$/i.test(k)))].slice(0, 20);
  if (!keys.length) return [];
  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ jql: `key in (${keys.join(',')})`, fields: ['assignee', 'reporter'], maxResults: keys.length }),
  });
  if (!res.ok) throw new TwgError(`issue search HTTP ${res.status}`);
  const people = peopleFromIssues(((await res.json()) as { issues?: JiraSearchIssue[] }).issues ?? []);
  return teamsFor(people).catch(() => people);
}

/** People connected to a set of work items (assignees/teams via TWG). Never throws. */
export async function getPeopleForIssues(issueKeys: string[]): Promise<Person[]> {
  return withDeadline(loadPeople(issueKeys), BUDGET_MS, [], `people for ${issueKeys.length} issues`);
}
