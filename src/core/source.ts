// Sample data cites made-up work items, so it must never be linked or matched to real ones. Pure.
import type { Decision, Suggestion } from '../types';

/** The Jira work item a decision came from, or null for sample decisions. */
export function realSourceKey(d: Pick<Decision, 'sourceKey' | 'sourceType'>): string | null {
  return d.sourceType === 'DEMO' ? null : d.sourceKey;
}

export const isDemo = (s: Pick<Suggestion, 'commentId'>): boolean => !!s.commentId?.startsWith('demo-');
