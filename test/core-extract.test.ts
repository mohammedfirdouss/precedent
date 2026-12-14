import { describe, expect, it } from 'vitest';
import { extractDecision } from '../src/core/extract';
import { DEMO_SUGGESTIONS } from '../src/demo';

type Label = 'DECIDED' | 'REJECTED' | 'SUPERSEDED' | null;

// Realistic Jira comment snippets. null = not a decision.
const LABELED: [string, Label][] = [
  ['We decided to use Postgres for the ledger service because we need multi-row transactions.', 'DECIDED'],
  ['Decision: all payment endpoints require an Idempotency-Key header.', 'DECIDED'],
  ['After the arch review we agreed to cap retries at 5 with exponential backoff.', 'DECIDED'],
  ["We'll go with LaunchDarkly for flags; env vars are too slow to roll back.", 'DECIDED'],
  ['Going forward we deploy migrations in a pre-deploy job, never on boot.', 'DECIDED'],
  ['We chose Kafka over RabbitMQ since we need replayable history.', 'DECIDED'],
  ["Let's standardise on OpenAPI 3.1 for every public endpoint.", 'DECIDED'],
  ['ADR-014 accepted: amounts are stored as integer minor units.', 'DECIDED'],
  ['The team has decided that dunning pauses subscriptions instead of cancelling them.', 'DECIDED'],
  ['Synced with Lena. We agreed to keep the dated version header approach.', 'DECIDED'],
  ['Final decision: OIDC for enterprise SSO, SAML later.', 'DECIDED'],
  ['Everyone agreed on the monorepo, Kenji will set up Turborepo.', 'DECIDED'],
  ['We went with EKS managed node groups rather than self-hosting the control plane.', 'DECIDED'],
  ['Consensus reached: refunds are capped at the original charge plus fees.', 'DECIDED'],
  ['We have decided to keep card data out of our systems entirely, tokenise via hosted fields.', 'DECIDED'],
  ['We decided against GraphQL for the public API because SDK users want REST.', 'REJECTED'],
  ['We rejected the in-house tax engine; rates change too often.', 'REJECTED'],
  ["We won't support SAML before Q3 because we can't staff certificate rotation.", 'REJECTED'],
  ['Not pursuing crypto payouts this year due to EU licensing.', 'REJECTED'],
  ['The arch review ruled out self-managed Kubernetes.', 'REJECTED'],
  ['We decided not to build our own PDF renderer.', 'REJECTED'],
  ['Rejected: storing PANs in our vault. Keeps us in SAQ-A.', 'REJECTED'],
  ['This supersedes the 60-second webhook retry decision from NWP-31.', 'SUPERSEDED'],
  ['Per-currency ledgers replace the earlier decision to settle from a single USD ledger.', 'SUPERSEDED'],
  // Not decisions.
  ['Should we decide on the retry policy before the sprint?', null],
  ['Proposal: move webhook retries to exponential backoff.', null],
  ['I propose we go with Kafka, thoughts?', null],
  ['What if we used GraphQL for the dashboard API?', null],
  ['We could standardise on OpenAPI, but it needs a spike first.', null],
  ["We haven't decided on the SSO protocol yet.", null],
  ['Once we decide on the datastore I will update the schema.', null],
  ['Maybe we should reject SAML for now?', null],
  ['The payment was rejected by the issuing bank with code 05.', null],
  ['PR rejected by CI: lint failed on refunds.ts.', null],
  ['Can someone confirm if we agreed on the cap for refunds?', null],
  ['Let\'s discuss the monorepo layout in Thursday\'s sync.', null],
  ['Deployed to staging, retries look good.', null],
  ['Blocked on NWP-77 until the dead-letter queue exists.', null],
  ['Decision pending: need input from finance on FX timing.', null],
  ['TBD whether we go with Okta or Entra first.', null],
  ['Fixed the flaky test in invoice_spec.', null],
  ['Suggestion: we could add idempotency keys to payouts too.', null],
  ['Not decided yet, still collecting numbers from support.', null],
  ['Do we want to go with EKS or ECS? Please weigh in.', null],
  ['Merged. Thanks for the review!', null],
  ['Has the team agreed on the dunning schedule?', null],
];

// Written after tuning and never tuned against: an honest estimate.
const HELD_OUT: [string, Label][] = [
  ['Ok, we agreed: invoices are immutable once finalised, corrections go through credit notes.', 'DECIDED'],
  ['After a lot of back and forth we settled on Redis for the rate limiter.', 'DECIDED'],
  ['We picked Stripe-style dated versions over URL versioning.', 'DECIDED'],
  ['Going forward, all new services are written in TypeScript.', 'DECIDED'],
  ['We are not going to add a mobile SDK this quarter because usage is under 2%.', 'REJECTED'],
  ['Team decided not to localise the dashboard until EU launch.', 'REJECTED'],
  ['Product vetoed the free tier, see the pricing doc.', 'REJECTED'],
  ['We decided the webhook signing secret rotates every 90 days.', 'DECIDED'],
  ['Superseded by NWP-151, which moves FX to settlement.', 'SUPERSEDED'],
  ['The plan is to use Kafka for this, pending load test.', null],
  ['Are we sure we agreed to drop SAML?', null],
  ['Proposed: refunds over $10k need a second approver.', null],
  ['I think we should go with Postgres here.', null],
  ['Card declined, customer rejected the 3DS challenge.', null],
  ['If we agree on the schema I can start tomorrow.', null],
  ['Leaning towards OIDC, will confirm after the call.', null],
  ['Customer asked whether we decided on data residency.', null],
  ['Decided to take Friday off, back Monday.', null],
];

function score(set: [string, Label][] = LABELED) {
  let tp = 0, fp = 0, fn = 0, tn = 0, statusOk = 0;
  const misses: string[] = [];
  for (const [text, label] of set) {
    const x = extractDecision(text);
    if (x.isDecision && label) { tp++; if (x.status === label) statusOk++; else misses.push(`status ${x.status} != ${label}: ${text}`); }
    else if (x.isDecision && !label) { fp++; misses.push(`FP: ${text}`); }
    else if (!x.isDecision && label) { fn++; misses.push(`FN: ${text}`); }
    else tn++;
  }
  return { tp, fp, fn, tn, statusOk, precision: tp / (tp + fp || 1), recall: tp / (tp + fn || 1), misses };
}

describe('extractDecision', () => {
  it(`labeled set (${LABELED.length} snippets): precision 1.0, recall >= 0.9, statuses right`, () => {
    const s = score();
    process.stderr.write(`extractor: n=${LABELED.length} tp=${s.tp} fp=${s.fp} fn=${s.fn} tn=${s.tn} precision=${s.precision.toFixed(3)} recall=${s.recall.toFixed(3)} status=${s.statusOk}/${s.tp}\n${s.misses.join('\n')}\n`);
    expect(LABELED.length).toBeGreaterThanOrEqual(40);
    expect(s.fp).toBe(0);
    expect(s.recall).toBeGreaterThanOrEqual(0.9);
    expect(s.statusOk).toBe(s.tp);
  });

  it(`held-out set (${HELD_OUT.length} snippets) reports honest precision and recall`, () => {
    const s = score(HELD_OUT);
    process.stderr.write(`extractor held-out: n=${HELD_OUT.length} tp=${s.tp} fp=${s.fp} fn=${s.fn} tn=${s.tn} precision=${s.precision.toFixed(3)} recall=${s.recall.toFixed(3)} status=${s.statusOk}/${s.tp}\n${s.misses.join('\n')}\n`);
    expect(s.precision).toBeGreaterThanOrEqual(0.85);
  });

  it('pulls the rationale sentence into the excerpt', () => {
    const x = extractDecision('We decided to drop the USD ledger. Because refunds created FX losses finance could not reconcile.');
    expect(x.isDecision).toBe(true);
    expect(x.excerpt).toMatch(/Because refunds/);
    expect(x.confidence).toBeGreaterThan(0.8);
  });

  it('finds the decision inside a longer comment', () => {
    const x = extractDecision('Thanks all for the input.\n\nDecision: rate limits are per API key.\n\nWill update the docs tomorrow.');
    expect(x.isDecision).toBe(true);
    expect(x.excerpt).toBe('Decision: rate limits are per API key.');
  });

  it('detects every demo suggestion', () => {
    for (const s of DEMO_SUGGESTIONS) expect(extractDecision(s.comment).isDecision, s.comment).toBe(true);
  });

  it('never throws and stays in range on junk', () => {
    const junk: unknown[] = [undefined, null, 1, {}, [], '', '   ', '?'.repeat(10000), 'decision:'.repeat(5000), '\u0000\ud800', 'we decided'.repeat(3000)];
    for (let i = 0; i < 200; i++) junk.push(Array.from({ length: 50 }, () => String.fromCharCode(32 + Math.floor(Math.random() * 95))).join(''));
    for (const j of junk) {
      const x = extractDecision(j);
      expect(x.confidence).toBeGreaterThanOrEqual(0);
      expect(x.confidence).toBeLessThanOrEqual(1);
      expect(x.excerpt.length).toBeLessThanOrEqual(280);
    }
  });
});
