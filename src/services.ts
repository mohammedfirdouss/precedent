// Service API (unit A). Stub with the contract from docs/design.md; replaced by the real implementation.
import type { Decision, DecisionInput, DecisionStatus, Person, PrecedentBrief, RankedDecision, Stats, Suggestion } from './types';
type Via = 'PANEL' | 'AGENT' | 'MCP' | 'AUTOMATION';
const ni = (): never => { throw new Error('not implemented'); };
export async function checkPrecedent(_issueKey: string, _via: Via): Promise<PrecedentBrief> { return ni(); }
export async function searchDecisions(_q: string, _o?: { status?: DecisionStatus; tag?: string; limit?: number }): Promise<RankedDecision[]> { return ni(); }
export async function getDecision(_id: number): Promise<Decision | null> { return ni(); }
export async function recordDecision(_i: DecisionInput, _actor: string): Promise<Decision> { return ni(); }
export async function updateDecisionStatus(_id: number, _s: DecisionStatus, _sup?: number | null): Promise<Decision> { return ni(); }
export async function whoKnows(_t: string): Promise<Person[]> { return ni(); }
export async function listDecisions(_o: { q?: string; status?: DecisionStatus; tag?: string; offset?: number; limit?: number }): Promise<{ items: Decision[]; total: number }> { return ni(); }
export async function listSuggestions(_state?: 'NEW'): Promise<Suggestion[]> { return ni(); }
export async function acceptSuggestion(_id: number, _e: Partial<DecisionInput>, _a: string): Promise<Decision> { return ni(); }
export async function dismissSuggestion(_id: number): Promise<void> { return ni(); }
export async function harvestIssue(_k: string): Promise<number> { return ni(); }
export async function backfill(_jql?: string, _max?: number): Promise<{ scanned: number; suggestions: number }> { return ni(); }
export async function getStats(): Promise<Stats> { return ni(); }
export async function getSettings(): Promise<{ harvestEnabled: boolean; graphConnected: boolean; lastSync?: string }> { return ni(); }
export async function setSettings(_s: { harvestEnabled?: boolean }): Promise<void> { return ni(); }
export async function seedDemo(): Promise<{ decisions: number; suggestions: number }> { return ni(); }
export async function runMigrations(): Promise<void> { return ni(); }
