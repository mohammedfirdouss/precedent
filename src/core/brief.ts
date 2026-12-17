// Builds a PrecedentBrief and its markdown (shown by the Rovo agent and the automation comment). Pure.
import type { Goal, Person, PrecedentBrief, RankedDecision, RelatedWork } from '../types';
import { verdictOf } from './rank';

const MIN_SHOWN = 0.2;

export interface BriefInput {
  issueKey: string;
  summary: string;
  ranked: RankedDecision[];
  people?: Person[];
  relatedWork?: RelatedWork[];
  goals?: Goal[];
  /** accountId -> display name, for owners. */
  names?: Record<string, string>;
  maxMatches?: number;
}

const VERDICT_LINE: Record<PrecedentBrief['verdict'], string> = {
  CONFLICT: '⚠ **Conflict.** This work goes against an earlier decision. Resolve it before building.',
  CHECK: '🔎 **Check.** Related decisions exist. Read them before you start.',
  CLEAR: '✅ **Clear.** No recorded decision covers this work.',
};

function day(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : iso;
}

function oneLine(s: string, n = 160): string {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t;
}

function escapeMd(s: string): string {
  return s.replace(/([\\`*_[\]<>|])/g, '\\$1');
}

function ownerName(r: RankedDecision, names: Record<string, string>): string {
  const id = r.decision.ownerAccountId;
  if (!id) return 'no owner';
  return names[id] ?? 'owner on file';
}

function line(r: RankedDecision, names: Record<string, string>): string {
  const d = r.decision;
  const src = d.sourceType === 'DEMO' ? ' · sample data' : d.sourceKey ? (d.sourceUrl ? ` · [${d.sourceKey}](${d.sourceUrl})` : ` · ${d.sourceKey}`) : '';
  return `**DEC-${d.id} · ${escapeMd(d.title)}** — ${d.status}, ${escapeMd(ownerName(r, names))} / ${day(d.createdAt)}${src}`;
}

/** Merge people lists, deduped by accountId; the first `why` wins and later ones are appended. */
export function mergePeople(...lists: (Person[] | undefined)[]): Person[] {
  const byId = new Map<string, Person>();
  for (const list of lists) {
    for (const p of list ?? []) {
      if (!p?.accountId) continue;
      const prev = byId.get(p.accountId);
      if (!prev) { byId.set(p.accountId, { ...p }); continue; }
      if (!prev.displayName && p.displayName) prev.displayName = p.displayName;
      // Compared whole, so "owns DEC-1" is not taken for part of "owns DEC-10".
      prev.why = [...new Set([prev.why, p.why].filter(Boolean).flatMap((w) => w.split('; ')))].join('; ');
    }
  }
  return [...byId.values()];
}

/** Owners of the ranked decisions as people to loop in, conflicts first. */
export function ownersAsPeople(ranked: RankedDecision[], names: Record<string, string> = {}): Person[] {
  const ordered = [...ranked.filter((r) => r.conflict), ...ranked.filter((r) => !r.conflict)];
  return mergePeople(
    ordered
      .filter((r) => r.decision.ownerAccountId)
      .map((r) => ({
        accountId: r.decision.ownerAccountId as string,
        displayName: names[r.decision.ownerAccountId as string],
        why: `owns DEC-${r.decision.id}${r.conflict ? ' (conflict)' : ''}`,
      })),
  );
}

export function buildBrief(input: BriefInput): PrecedentBrief {
  const names = input.names ?? {};
  const maxMatches = input.maxMatches ?? 5;
  const conflicts = input.ranked.filter((r) => r.conflict);
  const matches = input.ranked.filter((r) => !r.conflict && r.score >= MIN_SHOWN).slice(0, maxMatches);
  const verdict = verdictOf(input.ranked);
  const shown = [...conflicts, ...matches];
  const people = mergePeople(ownersAsPeople(shown, names), input.people).slice(0, 8);
  const relatedWork = input.relatedWork ?? [];
  const goals = input.goals ?? [];

  const md: string[] = [];
  md.push(`### Precedent · ${escapeMd(input.issueKey)}${input.summary ? ` · ${escapeMd(oneLine(input.summary, 90))}` : ''}`);
  md.push(VERDICT_LINE[verdict]);

  if (conflicts.length) {
    md.push('', '**Conflicts**');
    for (const r of conflicts) {
      md.push(`- ⚠ ${line(r, names)}`, `  ${escapeMd(r.reason)}`);
      if (r.decision.rationale) md.push(`  _Why it was decided:_ ${escapeMd(oneLine(r.decision.rationale))}`);
    }
  }
  const strong = shown.filter((r) => !r.conflict);
  if (strong.length) {
    md.push('', conflicts.length ? '**Also related**' : '**Related decisions**');
    for (const r of strong) md.push(`- ${line(r, names)}`, `  ${escapeMd(oneLine(r.decision.statement, 140))} _(${escapeMd(r.reason)})_`);
  }
  if (people.length) {
    md.push('', '**Loop in**');
    for (const p of people) md.push(`- ${escapeMd(p.displayName ?? 'Teammate')}: ${escapeMd(p.why)}`);
  }
  if (relatedWork.length) {
    md.push('', '**Related work**');
    for (const w of relatedWork.slice(0, 6)) md.push(`- ${w.url ? `[${w.key}](${w.url})` : w.key} ${escapeMd(oneLine(w.title, 80))} (${escapeMd(w.relation)})`);
  }
  if (goals.length) {
    md.push('', '**Goals**');
    for (const g of goals.slice(0, 4)) md.push(`- ${g.url ? `[${escapeMd(g.name)}](${g.url})` : escapeMd(g.name)}`);
  }
  if (verdict === 'CLEAR') md.push('', '_If this work settles a question, record it as a decision so the next person finds it._');

  return { issueKey: input.issueKey, summary: input.summary, matches, conflicts, people, relatedWork, goals, verdict, markdown: md.join('\n') };
}
