// BM25 ranking of decisions against an issue, plus explainable conflict detection. Pure.
import type { Decision, PrecedentBrief, RankedDecision } from '../types';
import { realSourceKey } from './source';
import { surfaceWords, terms, tokenize, words } from './text';

export interface IssueQuery {
  key?: string | null;
  text: string;
  labels?: string[];
  components?: string[];
  linkedKeys?: string[];
}

export interface RankOptions {
  now?: Date;
  limit?: number;
  minScore?: number;
}

const FIELD_WEIGHTS = { title: 3, tags: 2, statement: 1.5, rationale: 1 } as const;
const K1 = 1.2;
const B = 0.75;
const TAG_BOOST = 2;
const SOURCE_BOOST = 3;
const HALF_LIFE_DAYS = 365;
const SUPERSEDED_FACTOR = 0.4;
const SCALE = 10;
// One incidental shared word is weak evidence; full credit needs three distinct matched words.
const FULL_EVIDENCE_TERMS = 3;
export const MATCH_THRESHOLD = 0.35;
export const CONFLICT_THRESHOLD = 0.35;

// Mutually exclusive choices. A decision that picks one member conflicts with an issue that reaches for another.
const CHOICE_GROUPS: { name: string; members: string[] }[] = [
  { name: 'database', members: ['postgres', 'mysql', 'mongo', 'dynamo', 'cassandra', 'sqlite', 'mariadb', 'cockroachdb', 'redis'] },
  { name: 'API style', members: ['rest', 'graphql', 'grpc', 'soap', 'trpc'] },
  { name: 'SSO protocol', members: ['saml', 'oidc'] },
  { name: 'cloud', members: ['aws', 'gcp', 'azure'] },
  { name: 'message broker', members: ['kafka', 'rabbitmq', 'sqs', 'nats', 'pubsub'] },
  { name: 'frontend framework', members: ['react', 'vue', 'angular', 'svelte'] },
  { name: 'repository layout', members: ['monorepo', 'polyrepo'] },
  { name: 'language', members: ['typescript', 'javascript', 'python', 'golang', 'java', 'kotlin', 'rust', 'ruby'] },
];

// Issue verbs that undo or route around an existing decision.
const UNDO_CUES = ['remove', 'drop', 'disable', 'skip', 'bypass', 'revert', 'rip', 'deprecate', 'replace', 'without', 'away', 'switch', 'migrate', 'abandon', 'turn off', 'get rid'];
const PROHIBITIVE = /\b(?:do not|don't|dont|must not|mustn't|should not|shouldn't|never|no longer|won't|will not|not allowed|avoid|ban(?:ned)?|forbid(?:den)?|stop using|instead of|rather than|over)\b/i;

interface Indexed {
  d: Decision;
  tf: Map<string, number>;
  len: number;
  titleTerms: Set<string>;
  allTerms: Set<string>;
}

function index(d: Decision): Indexed {
  const tf = new Map<string, number>();
  let len = 0;
  const add = (text: string, w: number) => {
    for (const t of terms(text)) { tf.set(t, (tf.get(t) ?? 0) + w); len += w; }
  };
  add(d.title, FIELD_WEIGHTS.title);
  add((d.tags ?? []).join(' '), FIELD_WEIGHTS.tags);
  add(d.statement, FIELD_WEIGHTS.statement);
  add(d.rationale ?? '', FIELD_WEIGHTS.rationale);
  return { d, tf, len, titleTerms: new Set(terms(d.title)), allTerms: new Set(tf.keys()) };
}

function daysBetween(a: Date, b: Date): number {
  return Math.abs(a.getTime() - b.getTime()) / 86_400_000;
}

function parseDate(s: string): Date | null {
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t) : null;
}

function norm(s: string): string {
  return s.trim().toLowerCase();
}

const NEGATING = new Set(['over', 'instead', 'not', 'no', 'reject', 'rejected', 'against', 'than', 'avoid', 'never', 'without', 'replace', 'replacing', 'drop', 'dropping', 'remove', 'removing']);
const MOVE_VERBS = new Set(['migrate', 'migrating', 'move', 'moving', 'switch', 'switching', 'away', 'port', 'porting']);
// "migrate from X to Y", "replace X with Y": the word after the pivot is the new pick.
const RESUME: Record<string, Set<string>> = {
  to: MOVE_VERBS, onto: MOVE_VERBS, with: new Set(['replace', 'replacing']), for: new Set(['drop', 'dropping', 'remove', 'removing']),
};

/** The choice-group members a text names, split into the ones it picks and the ones it sets aside. */
export function choicesIn(text: string): { picked: Set<string>; setAside: Set<string> } {
  const picked = new Set<string>();
  const setAside = new Set<string>();
  for (const sentence of text.split(/[.;!?\n]+/)) {
    const ws = words(sentence);
    let negated = false;
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      const prev = ws[i - 1] ?? '';
      if (NEGATING.has(w)) negated = true;
      else if (w === 'from' && MOVE_VERBS.has(prev)) negated = true;
      else if (negated && RESUME[w] && ws.slice(0, i).some((x) => RESUME[w].has(x))) negated = false;
      const stemmed = tokenize(w)[0] ?? w;
      if (CHOICE_GROUPS.some((g) => g.members.includes(stemmed))) (negated ? setAside : picked).add(stemmed);
    }
  }
  for (const p of picked) setAside.delete(p);
  return { picked, setAside };
}

function groupOf(member: string) {
  return CHOICE_GROUPS.find((g) => g.members.includes(member));
}

function label(s: string): string {
  const special: Record<string, string> = { postgres: 'Postgres', mongo: 'MongoDB', graphql: 'GraphQL', grpc: 'gRPC', rest: 'REST', saml: 'SAML', oidc: 'OIDC', mysql: 'MySQL', dynamo: 'DynamoDB', aws: 'AWS', gcp: 'GCP' };
  return special[s] ?? s;
}

/** Explainable conflict test for one decision against the issue. Returns the reason, or null. */
export function detectConflict(d: Decision, issueText: string, score: number, matched: string[]): string | null {
  const ref = `DEC-${d.id}`;
  if (d.status === 'SUPERSEDED' || d.status === 'PROPOSED') return null;
  const shown = matched.filter((t) => !t.includes('_')).slice(0, 3).map((t) => `"${t}"`).join(', ');

  if (d.status === 'REJECTED') {
    if (score < CONFLICT_THRESHOLD || matched.length === 0) return null;
    // The rejected subject is the title. If it names a concrete choice (SAML, GraphQL), the issue must name it too.
    const subject = choicesIn(d.title).picked;
    const issueChoices = choicesIn(issueText);
    const named = [...subject].find((c) => issueChoices.picked.has(c));
    if (named) return `${ref} rejected ${label(named)}; this issue asks for it.`;
    if (subject.size) return null;
    const titleToks = [...new Set(tokenize(d.title))];
    const issueToks = new Set(tokenize(issueText));
    const covered = titleToks.filter((t) => issueToks.has(t));
    if (titleToks.length && covered.length / titleToks.length >= 0.5) {
      return `${ref} rejected this direction; the issue matches ${covered.slice(0, 3).map((t) => `"${t}"`).join(', ')}.`;
    }
    return null;
  }

  // DECIDED: alternative from the same choice group.
  const dec = choicesIn(`${d.title}. ${d.statement}`);
  const iss = choicesIn(issueText);
  const issueMentions = new Set([...iss.picked, ...iss.setAside]);
  for (const chosen of dec.picked) {
    const g = groupOf(chosen);
    if (!g) continue;
    for (const alt of iss.picked) {
      if (alt !== chosen && g.members.includes(alt) && !dec.picked.has(alt)) {
        return `${ref} chose ${label(chosen)} as the ${g.name}; this issue reaches for ${label(alt)}.`;
      }
    }
    if (iss.setAside.has(chosen) && [...issueMentions].some((m) => m !== chosen && g.members.includes(m))) {
      return `${ref} chose ${label(chosen)} as the ${g.name}; this issue moves away from it.`;
    }
  }
  // DECIDED with a prohibition: issue asks for the prohibited thing.
  if (score < CONFLICT_THRESHOLD || matched.length === 0) return null;
  for (const away of dec.setAside) {
    if (iss.picked.has(away)) return `${ref} decided against ${label(away)}; this issue asks for it.`;
  }
  const lowerIssue = issueText.toLowerCase();
  const strong = matched.filter((t) => !t.includes('_'));
  if (PROHIBITIVE.test(d.statement) && /\b(?:do not|don't|dont|must not|never|no longer|not allowed|avoid|ban|forbid|stop using)\b/i.test(d.statement) && strong.length >= 2) {
    return `${ref} rules this out ("${firstClause(d.statement)}"); the issue matches ${shown}.`;
  }
  // DECIDED requirement: issue wants to undo it near a decision key term.
  const issueWords = words(lowerIssue);
  for (let i = 0; i < issueWords.length; i++) {
    const w = issueWords[i];
    const two = `${w} ${issueWords[i + 1] ?? ''}`;
    if (!UNDO_CUES.includes(w) && !UNDO_CUES.includes(two)) continue;
    const window = tokenize(issueWords.slice(i + 1, i + 7).join(' '));
    const hit = window.find((t) => strong.includes(t) && d.statement && tokenize(`${d.title} ${d.statement}`).includes(t));
    if (hit) return `${ref} requires "${hit}"; this issue wants to ${w} it.`;
  }
  return null;
}

function firstClause(s: string): string {
  const c = s.split(/[.;\n]/)[0].trim();
  return c.length > 80 ? `${c.slice(0, 77)}...` : c;
}

/** Rank decisions for an issue (or a free-text query). Highest score first. */
export function rankDecisions(decisions: Decision[], q: IssueQuery, opts: RankOptions = {}): RankedDecision[] {
  const now = opts.now ?? new Date();
  const minScore = opts.minScore ?? 0.05;
  const docs = decisions.map(index);
  if (!docs.length) return [];
  const N = docs.length;
  const avgLen = docs.reduce((s, x) => s + x.len, 0) / N || 1;
  const df = new Map<string, number>();
  for (const x of docs) for (const t of x.allTerms) df.set(t, (df.get(t) ?? 0) + 1);

  const labels = new Set([...(q.labels ?? []), ...(q.components ?? [])].map(norm).filter(Boolean));
  const qTerms = [...new Set([...terms(q.text), ...[...labels].flatMap((l) => tokenize(l))])];
  const linked = new Set([q.key, ...(q.linkedKeys ?? [])].filter((k): k is string => !!k).map((k) => k.toUpperCase()));

  const out: RankedDecision[] = [];
  for (const x of docs) {
    let lexical = 0;
    const matched: string[] = [];
    for (const t of qTerms) {
      const f = x.tf.get(t);
      if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      lexical += idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * x.len) / avgLen)));
      matched.push(t);
    }
    const why: string[] = [];
    let boost = 0;
    const tagHits = (x.d.tags ?? []).filter((t) => labels.has(norm(t)));
    if (tagHits.length) { boost += TAG_BOOST; why.push(`tag ${tagHits.map((t) => `#${t}`).join(', ')}`); }
    const source = realSourceKey(x.d);
    if (source && linked.has(source.toUpperCase())) {
      boost += SOURCE_BOOST;
      why.push(source.toUpperCase() === (q.key ?? '').toUpperCase() ? 'recorded on this issue' : `from linked issue ${source}`);
    }
    if (lexical === 0 && boost === 0) continue;

    const created = parseDate(x.d.createdAt);
    const decay = created ? Math.pow(0.5, daysBetween(now, created) / HALF_LIFE_DAYS) : 1;
    const distinct = matched.filter((t) => !t.includes('_')).length;
    let raw = (lexical * Math.min(1, distinct / FULL_EVIDENCE_TERMS) + boost) * (0.5 + 0.5 * decay);
    if (x.d.status === 'SUPERSEDED') raw *= SUPERSEDED_FACTOR;
    const score = Math.round((1 - Math.exp(-raw / SCALE)) * 1000) / 1000;
    if (score < minScore) continue;

    const surface = surfaceWords(`${q.text} ${x.d.title} ${x.d.statement} ${(x.d.tags ?? []).join(' ')}`);
    const plain = matched.filter((t) => !t.includes('_')).map((t) => surface.get(t) ?? t);
    if (plain.length) why.unshift(`matches ${plain.slice(0, 4).map((t) => `"${t}"`).join(', ')}`);
    if (x.d.status === 'SUPERSEDED') why.push(x.d.supersededBy ? `superseded by DEC-${x.d.supersededBy}` : 'superseded');

    const conflictReason = detectConflict(x.d, q.text, score, matched);
    out.push({
      decision: x.d,
      score,
      matchedTerms: matched,
      matchedWords: plain,
      conflict: conflictReason !== null,
      reason: conflictReason ?? (why.join('; ') || 'related'),
    });
  }
  out.sort((a, b) => b.score - a.score || b.decision.id - a.decision.id);
  return opts.limit ? out.slice(0, opts.limit) : out;
}

export function verdictOf(ranked: RankedDecision[]): PrecedentBrief['verdict'] {
  if (ranked.some((r) => r.conflict)) return 'CONFLICT';
  if (ranked.some((r) => r.score >= MATCH_THRESHOLD)) return 'CHECK';
  return 'CLEAR';
}
