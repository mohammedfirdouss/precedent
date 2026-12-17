// UI Kit resolvers. Payloads are validated here; failures throw so `invoke` rejects in the UI.
import Resolver from '@forge/resolver';
import { needsConsent } from './errors';
import * as svc from './services';
import type { DecisionInput, DecisionStatus } from './types';

const STATUSES: DecisionStatus[] = ['DECIDED', 'REJECTED', 'SUPERSEDED', 'PROPOSED'];

export class BadRequest extends Error {}

const obj = (p: unknown): Record<string, unknown> => (p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : {});

function str(v: unknown, name: string, max = 4000): string {
  if (typeof v !== 'string' || !v.trim()) throw new BadRequest(`${name} is required`);
  if (v.length > max) throw new BadRequest(`${name} is too long (max ${max})`);
  return v.trim();
}
function optStr(v: unknown, max = 4000): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
}
function id(v: unknown, name = 'id'): number {
  const n = typeof v === 'string' ? Number(v.replace(/^DEC-/i, '')) : v;
  if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0) throw new BadRequest(`${name} must be a positive integer`);
  return n;
}
function status(v: unknown, required = false): DecisionStatus | undefined {
  if (v == null || v === '') { if (required) throw new BadRequest('status is required'); return undefined; }
  const s = String(v).toUpperCase();
  if (!(STATUSES as string[]).includes(s)) throw new BadRequest(`status must be one of ${STATUSES.join(', ')}`);
  return s as DecisionStatus;
}
function int(v: unknown, def: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.floor(n) : def;
}
function tags(v: unknown): string[] | undefined {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string') return v.split(',');
  return undefined;
}

export function parseDecisionInput(p: unknown, partial: true): Partial<DecisionInput>;
export function parseDecisionInput(p: unknown, partial?: false): DecisionInput;
export function parseDecisionInput(p: unknown, partial = false): Partial<DecisionInput> {
  const o = obj(p);
  const out: Partial<DecisionInput> = {
    title: partial ? optStr(o.title, 255) : str(o.title, 'title', 255),
    statement: partial ? optStr(o.statement, 8000) : str(o.statement, 'statement', 8000),
    rationale: optStr(o.rationale, 8000),
    status: status(o.status),
    tags: tags(o.tags),
    ownerAccountId: optStr(o.ownerAccountId, 128) ?? null,
    sourceType: optStr(o.sourceType, 16),
    sourceKey: optStr(o.sourceKey, 64) ?? null,
    sourceUrl: optStr(o.sourceUrl, 1024) ?? null,
  };
  for (const k of Object.keys(out) as (keyof DecisionInput)[]) if (out[k] === undefined) delete out[k];
  return out;
}

type Ctx = { accountId?: string; extension?: { issue?: { key?: string } } };

const resolver = new Resolver();

function def(name: string, fn: (payload: Record<string, unknown>, ctx: Ctx) => Promise<unknown>) {
  resolver.define(name, async ({ payload, context }) => {
    try {
      const out = await fn(obj(payload), (context ?? {}) as Ctx);
      return JSON.parse(JSON.stringify(out ?? null));
    } catch (e) {
      if (needsConsent(e)) throw e;
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`resolver ${name} failed: ${msg}`);
      throw new Error(msg);
    }
  });
}

function actor(ctx: Ctx): string {
  if (!ctx.accountId) throw new Error('No signed-in user');
  return ctx.accountId;
}

def('getBrief', async (p, ctx) => {
  const key = optStr(p.issueKey, 64) ?? ctx.extension?.issue?.key;
  if (!key) throw new BadRequest('issueKey is required');
  return svc.checkPrecedent(key, 'PANEL', ctx.accountId);
});
def('recordDecision', async (p, ctx) => svc.recordDecision(parseDecisionInput(p), actor(ctx)));
def('listDecisions', async (p) => svc.listDecisions({
  q: optStr(p.q, 500), status: status(p.status), tag: optStr(p.tag, 64), offset: Math.max(0, int(p.offset, 0)), limit: int(p.limit, 25),
}));
def('getDecision', async (p) => {
  const d = await svc.getDecision(id(p.id));
  if (!d) throw new Error(`DEC-${p.id} not found`);
  return d;
});
def('updateStatus', async (p) => svc.updateDecisionStatus(id(p.id), status(p.status, true) as DecisionStatus, p.supersededBy == null || p.supersededBy === '' ? null : id(p.supersededBy, 'supersededBy')));
def('getStats', async (_p, ctx) => svc.getStats(ctx.accountId));
def('listSuggestions', async (p, ctx) => svc.listSuggestions(p.state === 'ALL' ? undefined : 'NEW', ctx.accountId));
def('acceptSuggestion', async (p, ctx) => svc.acceptSuggestion(id(p.id), parseDecisionInput(p.edits, true), actor(ctx)));
def('dismissSuggestion', async (p, ctx) => { await svc.dismissSuggestion(id(p.id), ctx.accountId); return { ok: true }; });
def('backfill', async (_p, ctx) => svc.backfill(ctx.accountId));
def('getSettings', async () => svc.getSettings());
def('setSettings', async (p) => {
  if (p.harvestEnabled !== undefined && typeof p.harvestEnabled !== 'boolean') throw new BadRequest('harvestEnabled must be a boolean');
  await svc.setSettings({ harvestEnabled: p.harvestEnabled as boolean | undefined });
  return svc.getSettings();
});
def('seedDemo', async () => svc.seedDemo());
def('whoKnows', async (p, ctx) => {
  const topic = optStr(p.topic, 500) ?? optStr(p.issueKey, 64) ?? ctx.extension?.issue?.key;
  if (!topic) throw new BadRequest('topic is required');
  return svc.whoKnows(topic, ctx.accountId);
});

export const resolverHandler = resolver.getDefinitions();
