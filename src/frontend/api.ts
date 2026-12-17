import { invoke } from '@forge/bridge';
import type {
  Decision, DecisionInput, DecisionStatus, Person, PrecedentBrief, Stats, Suggestion,
} from '../types';

export interface Settings { harvestEnabled: boolean; graphConnected: boolean; lastSync?: string }
export interface ListQuery { q?: string; status?: DecisionStatus; tag?: string; offset?: number; limit?: number }

interface Resolvers {
  getBrief: [{ issueKey?: string }, PrecedentBrief];
  recordDecision: [DecisionInput, Decision];
  listDecisions: [ListQuery, { items: Decision[]; total: number }];
  getDecision: [{ id: number }, Decision];
  updateStatus: [{ id: number; status: DecisionStatus; supersededBy?: number | null }, Decision];
  getStats: [Record<string, never>, Stats];
  listSuggestions: [Record<string, never>, Suggestion[]];
  acceptSuggestion: [{ id: number; edits: Partial<DecisionInput> }, Decision];
  dismissSuggestion: [{ id: number }, { ok: true }];
  backfill: [Record<string, never>, { scanned: number; suggestions: number }];
  getSettings: [Record<string, never>, Settings];
  setSettings: [{ harvestEnabled: boolean }, Settings];
  seedDemo: [Record<string, never>, { decisions: number; suggestions: number }];
  whoKnows: [{ topic: string }, Person[]];
}

export type ResolverName = keyof Resolvers;

export function call<K extends ResolverName>(name: K, payload: Resolvers[K][0]): Promise<Resolvers[K][1]> {
  return invoke(name, payload as never) as Promise<Resolvers[K][1]>;
}
