// Decision-language detector for Jira comments. Pure. Tuned for precision: questions,
// proposals and conditionals never fire.
import type { DecisionStatus } from '../types';

export interface Extraction {
  isDecision: boolean;
  status: DecisionStatus;
  confidence: number;
  excerpt: string;
}

interface Rule { re: RegExp; status: DecisionStatus; weight: number }

const RULES: Rule[] = [
  { re: /\b(?:we|team|everyone|arch(?:itecture)? review|the group)\b[^.?!]{0,40}\b(?:decided|agreed) (?:not to|against)\b/i, status: 'REJECTED', weight: 0.85 },
  { re: /\bdecided against\b/i, status: 'REJECTED', weight: 0.8 },
  { re: /\b(?:we|team|everyone|arch(?:itecture)? review|leads?|cab)\b[^.?!]{0,30}\b(?:rejected|ruled out|vetoed)\b/i, status: 'REJECTED', weight: 0.8 },
  { re: /\b(?:rejected|ruled out)\s*:/i, status: 'REJECTED', weight: 0.75 },
  { re: /\b(?:won'?t|will not|are not going to|aren'?t going to|not going to)\s+(?:do|be doing|support|add|adopt|use|build|pursue|ship)\b[^.?!]*\bbecause\b/i, status: 'REJECTED', weight: 0.75 },
  { re: /\bnot (?:doing|pursuing|adopting|going ahead with)\b[^.?!]*\b(?:because|since|due to)\b/i, status: 'REJECTED', weight: 0.75 },
  { re: /\b(?:supersedes?|superseded by|replac(?:es|e|ed|ing) (?:the |our )?(?:earlier|previous|old|prior) decision)\b/i, status: 'SUPERSEDED', weight: 0.75 },
  { re: /\b(?:we(?:'ve| have)?|team(?: has)?|everyone|arch(?:itecture)? review)\s+(?:\w+\s+)?(?:decided|agreed)\b/i, status: 'DECIDED', weight: 0.8 },
  { re: /^\s*(?:\*\*)?(?:final )?decision(?:\*\*)?\s*[:\-]\s*\S/im, status: 'DECIDED', weight: 0.85 },
  { re: /\bagreed to\b/i, status: 'DECIDED', weight: 0.65 },
  { re: /\bwe(?:'ll| will| are going to|'re going to) go with\b/i, status: 'DECIDED', weight: 0.75 },
  { re: /\bgoing forward,? (?:we|all|every|teams?)\b/i, status: 'DECIDED', weight: 0.7 },
  { re: /\b(?:chose|chosen|picked|selected|opted for|went with)\b[^.?!]{1,60}\b(?:over|instead of|rather than)\b/i, status: 'DECIDED', weight: 0.8 },
  { re: /\blet'?s standardi[sz]e on\b|\bwe(?:'re| are) standardi[sz]ing on\b|\bstandardi[sz]ed on\b/i, status: 'DECIDED', weight: 0.75 },
  { re: /\bADR[- ]?\d+\b[^.?!]*\b(?:accepted|approved|decided)\b|\b(?:accepted|approved)\b[^.?!]*\bADR[- ]?\d+\b/i, status: 'DECIDED', weight: 0.8 },
  { re: /\b(?:settled on|consensus (?:is|was|reached)|final call)\b/i, status: 'DECIDED', weight: 0.7 },
];

const RATIONALE = /\b(?:because|since|due to|so that|given that|as it|reason)\b/i;

// Any of these in the sentence means it is not a settled decision.
const BLOCKERS: RegExp[] = [
  /\?\s*$/,
  /^\s*(?:should|shall|could|can|do|does|did|are|is|would|will|have|has|what|why|how|which)\b[^.!]*\b(?:we|you|they|it|the team)\b/i,
  /\b(?:maybe|perhaps|might|possibly|probably|tentative(?:ly)?)\b/i,
  /\b(?:what about|how about|we could|we can(?!['’]t|not)|could we|should we|shall we|do we want|we should probably)\b/i,
  /\b(?:if|once|until|unless|whether|before|when) (?:we|the team|they|you) (?:\w+ )?(?:decide|agree|reject)/i,
  /\b(?:not (?:yet )?(?:decided|agreed)|haven'?t (?:yet )?(?:decided|agreed)|have not (?:yet )?(?:decided|agreed)|undecided|to be decided|tbd|tbc|pending decision|need(?:s)? (?:a |to )?decid|needs? a decision|still deciding|yet to decide)\b/i,
  /\b(?:let'?s discuss|to discuss|discuss (?:this|it)|for discussion|vote on|poll)\b/i,
  /\bplease (?:decide|confirm|weigh in|review)\b/i,
];

// Proposal nouns block a sentence unless it also reports a settled outcome ("we rejected the proposal").
const PROPOSAL = /\b(?:proposal|proposed|propose|proposing|suggest(?:ion|ed|ing)?|rfc|thoughts|considering|consider|brainstorm|straw ?man|open question)\b/i;
const SETTLED = /\b(?:decided|agreed|rejected|ruled out|vetoed|chose|accepted|approved)\b/i;

/** Split a comment into sentences, keeping list items and "Decision:" lines intact. */
export function sentences(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9*"'(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function clip(s: string, n = 280): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t;
}

const NONE: Extraction = { isDecision: false, status: 'PROPOSED', confidence: 0, excerpt: '' };

/** Detect whether a comment records a decision. Never throws. */
export function extractDecision(input: unknown): Extraction {
  if (typeof input !== 'string') return NONE;
  const text = input.slice(0, 20_000);
  if (!text.trim()) return NONE;
  const sents = sentences(text);
  let best: { i: number; rule: Rule; hits: number } | null = null;
  for (let i = 0; i < sents.length; i++) {
    const s = sents[i];
    if (BLOCKERS.some((b) => b.test(s))) continue;
    if (PROPOSAL.test(s) && !SETTLED.test(s)) continue;
    const hits = RULES.filter((r) => r.re.test(s));
    if (!hits.length) continue;
    const rule = hits.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.status === 'REJECTED') ? b : a));
    // A rejection rule in the same sentence wins over "we decided".
    const rejected = hits.find((h) => h.status === 'REJECTED');
    const chosen = rejected && rule.status === 'DECIDED' && rejected.weight >= 0.75 ? rejected : rule;
    if (!best || chosen.weight + hits.length * 0.02 > best.rule.weight + best.hits * 0.02) best = { i, rule: chosen, hits: hits.length };
  }
  if (!best) return NONE;
  const s = sents[best.i];
  const next = sents[best.i + 1] ?? '';
  const withWhy = !RATIONALE.test(s) && /^(?:because|since|reason|rationale|this is because|the reason)\b/i.test(next) ? `${s} ${next}` : s;
  let confidence = best.rule.weight + Math.min(0.08, (best.hits - 1) * 0.04);
  if (RATIONALE.test(withWhy) || /\brationale\b/i.test(text)) confidence += 0.08;
  confidence = Math.min(0.98, Math.round(confidence * 100) / 100);
  return { isDecision: confidence >= 0.6, status: best.rule.status, confidence, excerpt: clip(withWhy) };
}

/** Turn a suggestion's excerpt into a short decision title. */
export function titleFrom(excerpt: string): string {
  const core = excerpt
    .replace(/^\s*(?:\*\*)?(?:final )?decision(?:\*\*)?\s*[:\-]\s*/i, '')
    .replace(/^.*?\b(?:we(?:'ve| have)? (?:\w+ )?(?:decided|agreed)(?: to| that| on)?|agreed to|going forward,? we|decided against|let'?s standardi[sz]e on)\s+/i, '')
    .split(/(?:,|\.|;|\bbecause\b|\bsince\b)/i)[0]
    .trim();
  const t = core || excerpt.trim();
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return cap.length > 90 ? `${cap.slice(0, 87).trimEnd()}...` : cap;
}
