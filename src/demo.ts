// Demo ledger for "Northwind Pay", a fictional billing platform. Used by seedDemo for judges and the video.
import type { DecisionInput } from './types';

/** Fictional teammates. Their ids are not real Atlassian accounts, so names resolve from here. */
export const DEMO_PEOPLE: Record<string, string> = {
  'demo-ada': 'Ada Okafor',
  'demo-priya': 'Priya Raman',
  'demo-marcus': 'Marcus Lindqvist',
  'demo-sofia': 'Sofia Mendes',
  'demo-kenji': 'Kenji Watanabe',
  'demo-lena': 'Lena Fischer',
};

export interface DemoDecision extends DecisionInput {
  /** Days before seeding that the decision was made. */
  ageDays: number;
  /** Title of the decision that replaced this one. */
  supersededByTitle?: string;
}

export const DEMO_DECISIONS: DemoDecision[] = [
  {
    title: 'Postgres over MongoDB as the primary datastore',
    statement: 'All transactional services use Postgres. We chose Postgres over MongoDB for the ledger, invoices and subscriptions.',
    rationale: 'Double-entry ledger needs multi-row ACID transactions and strict constraints. Mongo multi-document transactions added latency and we lost a day reconciling a partial write in the spike.',
    status: 'DECIDED', tags: ['database', 'postgres', 'architecture'], ownerAccountId: 'demo-ada', sourceKey: 'NWP-12', ageDays: 410,
  },
  {
    title: 'Amounts are stored as integer minor units',
    statement: 'Money is stored as BIGINT minor units (cents) plus an ISO 4217 currency code. Never use floats or DECIMAL for amounts in code paths.',
    rationale: 'Float rounding caused a 1-cent drift in the 2025 invoice audit. Integer minor units match the processor APIs exactly.',
    status: 'DECIDED', tags: ['payments', 'money', 'database'], ownerAccountId: 'demo-ada', sourceKey: 'NWP-19', ageDays: 395,
  },
  {
    title: 'Idempotency keys required on payment APIs',
    statement: 'Every payment-mutating endpoint (charges, refunds, payouts) requires an Idempotency-Key header. Keys are stored for 24 hours and replays return the original response.',
    rationale: 'Mobile clients retry on flaky networks. Two double-charge incidents in Q1 traced back to retried POSTs without a key.',
    status: 'DECIDED', tags: ['payments', 'api', 'idempotency', 'reliability'], ownerAccountId: 'demo-priya', sourceKey: 'NWP-48', ageDays: 300,
  },
  {
    title: 'Retry failed webhooks every 60 seconds until delivered',
    statement: 'Webhook deliveries that fail are retried every 60 seconds with no attempt limit.',
    rationale: 'Simplest thing that guarantees delivery for the launch.',
    status: 'SUPERSEDED', tags: ['webhooks', 'retries', 'reliability'], ownerAccountId: 'demo-marcus', sourceKey: 'NWP-31', ageDays: 380,
    supersededByTitle: 'Retry policy: exponential backoff with jitter, max 5 attempts',
  },
  {
    title: 'Retry policy: exponential backoff with jitter, max 5 attempts',
    statement: 'Outbound calls and webhook deliveries retry with exponential backoff and full jitter, starting at 2s, capped at 5 attempts. After that the event goes to the dead-letter queue and the merchant sees it in the dashboard.',
    rationale: 'Fixed 60s retries hammered a merchant endpoint during their outage and got our IPs blocked. Five attempts covers 99.2% of transient failures in our logs.',
    status: 'DECIDED', tags: ['reliability', 'retries', 'webhooks'], ownerAccountId: 'demo-marcus', sourceKey: 'NWP-77', ageDays: 210,
  },
  {
    title: 'SAML SSO for enterprise tenants',
    statement: 'We will not build SAML SSO before Q3. Enterprise single sign-on ships through OIDC first.',
    rationale: 'SAML needs per-tenant certificate rotation and XML signature handling we cannot staff this half. Every enterprise prospect in the pipeline supports OIDC via Okta, Entra ID or Google.',
    status: 'REJECTED', tags: ['auth', 'sso', 'saml', 'enterprise'], ownerAccountId: 'demo-sofia', sourceKey: 'NWP-102', ageDays: 120,
  },
  {
    title: 'OIDC is the enterprise SSO protocol',
    statement: 'Enterprise SSO uses OIDC with per-tenant issuer configuration. Just-in-time provisioning maps IdP groups to Northwind roles.',
    rationale: 'One protocol, one code path, and the identity team already runs an OIDC provider for the dashboard.',
    status: 'DECIDED', tags: ['auth', 'sso', 'oidc', 'enterprise'], ownerAccountId: 'demo-sofia', sourceKey: 'NWP-103', ageDays: 118,
  },
  {
    title: 'No feature flags via environment variables',
    statement: 'Do not gate features with environment variables. All feature flags go through the flag service (LaunchDarkly-style) with per-tenant targeting and an audit log.',
    rationale: 'An env-var flag needed a redeploy to roll back the new dunning flow, which turned a 2-minute rollback into 40 minutes. Env flags are also invisible to support.',
    status: 'DECIDED', tags: ['feature-flags', 'release', 'platform'], ownerAccountId: 'demo-kenji', sourceKey: 'NWP-88', ageDays: 160,
  },
  {
    title: 'One monorepo for services and the web app',
    statement: 'Backend services, the merchant dashboard and shared packages live in one monorepo with Turborepo and CODEOWNERS.',
    rationale: 'Ledger schema changes kept breaking the API and dashboard in separate repos. Atomic commits and shared TypeScript types remove that class of bug.',
    status: 'DECIDED', tags: ['monorepo', 'repository', 'tooling'], ownerAccountId: 'demo-kenji', sourceKey: 'NWP-5', ageDays: 430,
  },
  {
    title: 'GraphQL for the public API',
    statement: 'The public API stays REST with an OpenAPI spec. We are not offering GraphQL to merchants.',
    rationale: 'Merchants integrate through generated SDKs and copy-paste curl. GraphQL complicates rate limiting, caching and idempotency per operation. Revisit only if three or more enterprise customers ask.',
    status: 'REJECTED', tags: ['api', 'graphql', 'public-api'], ownerAccountId: 'demo-priya', sourceKey: 'NWP-64', ageDays: 240,
  },
  {
    title: 'Public API versioning by dated header',
    statement: 'Breaking changes ship behind a dated Northwind-Version header pinned per merchant account. No /v2 URL prefixes.',
    rationale: 'Merchants upgrade on their own schedule and we keep one codebase with version transforms at the edge.',
    status: 'DECIDED', tags: ['api', 'versioning', 'public-api'], ownerAccountId: 'demo-priya', sourceKey: 'NWP-66', ageDays: 235,
  },
  {
    title: 'Kafka for ledger events',
    statement: 'Ledger and billing events are published to Kafka. We chose Kafka over RabbitMQ.',
    rationale: 'We need ordered, replayable event history per account for reconciliation and for rebuilding read models.',
    status: 'DECIDED', tags: ['events', 'kafka', 'ledger'], ownerAccountId: 'demo-marcus', sourceKey: 'NWP-140', ageDays: 90,
  },
  {
    title: 'Never store card numbers',
    statement: 'Northwind never stores or logs PANs. Cards are tokenised by the processor through hosted fields, which keeps us in PCI SAQ-A scope.',
    rationale: 'SAQ-D scope would need a dedicated security engineer and quarterly ASV scans we cannot fund.',
    status: 'DECIDED', tags: ['pci', 'security', 'payments'], ownerAccountId: 'demo-lena', sourceKey: 'NWP-21', ageDays: 390,
  },
  {
    title: 'Single USD ledger for multi-currency settlement',
    statement: 'All balances convert to USD at charge time and settle from one USD ledger.',
    rationale: 'Fastest path to launch EUR and GBP pricing.',
    status: 'SUPERSEDED', tags: ['ledger', 'fx', 'multi-currency'], ownerAccountId: 'demo-ada', sourceKey: 'NWP-55', ageDays: 330,
    supersededByTitle: 'Per-currency ledgers with FX at settlement',
  },
  {
    title: 'Per-currency ledgers with FX at settlement',
    statement: 'Each currency has its own ledger. FX conversion happens once, at payout, with the rate recorded on the payout.',
    rationale: 'Converting at charge time created FX gains and losses on refunds that finance could not reconcile.',
    status: 'DECIDED', tags: ['ledger', 'fx', 'multi-currency'], ownerAccountId: 'demo-ada', sourceKey: 'NWP-151', ageDays: 70,
  },
  {
    title: 'In-house tax calculation engine',
    statement: 'We are not building our own sales tax and VAT engine. Tax is calculated by an external tax provider.',
    rationale: 'Rates and nexus rules change weekly across 12,000+ US jurisdictions. A provider is cheaper than one engineer maintaining tables.',
    status: 'REJECTED', tags: ['tax', 'invoicing', 'build-vs-buy'], ownerAccountId: 'demo-lena', sourceKey: 'NWP-118', ageDays: 150,
  },
  {
    title: 'Managed EKS instead of self-managed Kubernetes',
    statement: 'Services run on AWS EKS with managed node groups. We do not operate our own Kubernetes control plane.',
    rationale: 'Two platform engineers cannot own control-plane upgrades and etcd backups alongside the payments roadmap.',
    status: 'DECIDED', tags: ['infrastructure', 'kubernetes', 'aws'], ownerAccountId: 'demo-kenji', sourceKey: 'NWP-9', ageDays: 420,
  },
  {
    title: 'GDPR erasure: soft delete, then hard delete after 30 days',
    statement: 'Customer erasure requests soft-delete immediately and hard-delete personal data after 30 days. Ledger entries are kept but pseudonymised.',
    rationale: 'Financial records must be retained for 7 years, but personal data must not. Pseudonymising ledger rows satisfies both.',
    status: 'DECIDED', tags: ['gdpr', 'privacy', 'data-retention'], ownerAccountId: 'demo-lena', sourceKey: 'NWP-133', ageDays: 45,
  },
  {
    title: 'Dunning emails retry on days 1, 3, 7 and 14',
    statement: 'Failed subscription renewals trigger dunning emails and card retries on days 1, 3, 7 and 14, then the subscription is paused, not cancelled.',
    rationale: 'Our cohort data shows 38% recovery by day 14. Pausing keeps the customer record and avoids re-onboarding.',
    status: 'DECIDED', tags: ['billing', 'dunning', 'subscriptions'], ownerAccountId: 'demo-sofia', sourceKey: 'NWP-160', ageDays: 20,
  },
];

export interface DemoSuggestion {
  issueKey: string;
  commentId: string;
  authorAccountId: string;
  comment: string;
  ageDays: number;
}

/** Raw comments; seedDemo runs them through the extractor so status and confidence are real. */
export const DEMO_SUGGESTIONS: DemoSuggestion[] = [
  {
    issueKey: 'NWP-171', commentId: 'demo-c1', authorAccountId: 'demo-priya', ageDays: 3,
    comment: 'Synced with Lena and Marcus. We agreed to cap refund amounts at the original charge plus fees, because partial chargebacks were creating negative balances.',
  },
  {
    issueKey: 'NWP-168', commentId: 'demo-c2', authorAccountId: 'demo-marcus', ageDays: 5,
    comment: 'Decision: rate limits are enforced per merchant API key, not per IP. Shared NAT at large merchants made IP limits useless.',
  },
  {
    issueKey: 'NWP-165', commentId: 'demo-c3', authorAccountId: 'demo-sofia', ageDays: 8,
    comment: "We decided against offering crypto payouts this year because the licensing work in the EU isn't staffed.",
  },
  {
    issueKey: 'NWP-174', commentId: 'demo-c4', authorAccountId: 'demo-kenji', ageDays: 1,
    comment: "Going forward we run database migrations in a separate pre-deploy job, never on app boot. Yesterday's lock on invoices was the last straw.",
  },
];
