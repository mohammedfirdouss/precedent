// Shared types. Owned by core; see docs/design.md.
export type DecisionStatus = 'DECIDED' | 'REJECTED' | 'SUPERSEDED' | 'PROPOSED';
export interface Decision { id: number; title: string; statement: string; rationale: string;
  status: DecisionStatus; tags: string[]; ownerAccountId: string | null; sourceType: string;
  sourceKey: string | null; sourceUrl: string | null; supersededBy: number | null;
  createdBy: string | null; createdAt: string; updatedAt: string; }
export interface DecisionInput { title: string; statement: string; rationale?: string;
  status?: DecisionStatus; tags?: string[]; ownerAccountId?: string | null;
  sourceType?: string; sourceKey?: string | null; sourceUrl?: string | null; }
export interface RankedDecision { decision: Decision; score: number; matchedTerms: string[];
  /** Readable forms of the matched words, for display. */ matchedWords?: string[];
  conflict: boolean; reason: string; }
export interface Person { accountId: string; displayName?: string; why: string; }
export interface RelatedWork { key: string; title: string; relation: string; url?: string; }
export interface Goal { id: string; name: string; url?: string; }
export interface PrecedentBrief { issueKey: string; summary: string; matches: RankedDecision[];
  conflicts: RankedDecision[]; people: Person[]; relatedWork: RelatedWork[]; goals: Goal[];
  verdict: 'CLEAR' | 'CHECK' | 'CONFLICT'; markdown: string; }
export interface Suggestion { id: number; issueKey: string; commentId: string | null;
  authorAccountId: string | null; excerpt: string; detectedStatus: DecisionStatus;
  confidence: number; state: 'NEW' | 'ACCEPTED' | 'DISMISSED'; createdAt: string; }
export interface Stats { total: number; byStatus: Record<DecisionStatus, number>;
  topTags: { tag: string; count: number }[]; perMonth: { month: string; count: number }[];
  checks: number; conflictsFlagged: number; openSuggestions: number; }
