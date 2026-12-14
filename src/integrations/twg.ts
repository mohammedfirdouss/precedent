// Teamwork Graph reads (unit D). Stub: replaced by the real implementation.
import type { Goal, Person, RelatedWork } from '../types';

export interface IssueGraphContext { relatedWork: RelatedWork[]; goals: Goal[]; people: Person[] }

/** Related work, goals and people for one work item, from TWG curated queries. Never throws. */
export async function getIssueGraphContext(_issueKey: string, _issueId?: string): Promise<IssueGraphContext> {
  return { relatedWork: [], goals: [], people: [] };
}

/** People connected to a set of work items (assignees/teams via TWG). Never throws. */
export async function getPeopleForIssues(_issueKeys: string[]): Promise<Person[]> {
  return [];
}
