// Teamwork Graph connector: ingests decisions as atlassian:document objects.
import api, { getAppContext, route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { graph, types } from '@forge/teamwork-graph';
import { realSourceKey } from '../core/source';
import * as services from '../services';
import type { Decision } from '../types';

const CONNECTION_KEY = 'twg:connectionId';
/** Raise this when toDocument changes, so the next hourly sync sends every decision again. */
const MAPPING_VERSION = 2;
/** Watermark: every decision updated before this instant has been sent. Only full sweeps advance it. */
const LAST_SYNC_KEY = `twg:lastSync:v${MAPPING_VERSION}`;
const SET_OBJECTS_MAX = 100;
const PAGE_SIZE = 100;
const MAX_PAGES = 50;

export interface DocumentLinks { siteUrl?: string; decisionLogUrl?: string }
interface ConnectionChange { action?: 'CREATED' | 'UPDATED' | 'DELETED'; connectionId?: string }

/** MySQL DATETIME strings carry no zone; the app stores UTC, so read them as UTC. */
export function toIso(ts: string): string {
  const s = ts.includes('T') ? ts : ts.replace(' ', 'T');
  const zoned = /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`;
  const ms = Date.parse(zoned);
  return Number.isNaN(ms) ? new Date(0).toISOString() : new Date(ms).toISOString();
}

export const externalId = (id: number) => `precedent-dec-${id}`;

export function decisionText(d: Decision): string {
  const source = realSourceKey(d);
  return [
    `DEC-${d.id}: ${d.title}`,
    `Status: ${d.status}${d.supersededBy ? ` (superseded by DEC-${d.supersededBy})` : ''}`,
    `Decision: ${d.statement}`,
    d.rationale ? `Rationale: ${d.rationale}` : '',
    d.tags.length ? `Tags: ${d.tags.join(', ')}` : '',
    d.ownerAccountId ? `Owner: ${d.ownerAccountId}` : '',
    source ? `Source work item: ${source}` : '',
  ].filter(Boolean).join('\n');
}

export function decisionUrl(d: Decision, links: DocumentLinks): string {
  if (d.sourceUrl) return d.sourceUrl;
  const source = realSourceKey(d);
  if (source && links.siteUrl) return `${links.siteUrl}/browse/${encodeURIComponent(source)}`;
  return links.decisionLogUrl ?? links.siteUrl ?? `https://precedent.invalid/decisions/${d.id}`;
}

/** Decision to a Teamwork Graph `atlassian:document`. Pure. */
export function toDocument(d: Decision, links: DocumentLinks): types.DocumentObject {
  const updatedAt = toIso(d.updatedAt);
  const text = decisionText(d);
  const source = realSourceKey(d);
  return {
    schemaVersion: '1.0',
    id: externalId(d.id),
    updateSequenceNumber: Date.parse(updatedAt) + MAPPING_VERSION,
    displayName: `DEC-${d.id}: ${d.title}`,
    description: `${d.status}: ${d.statement}`.slice(0, 255),
    url: decisionUrl(d, links),
    createdAt: toIso(d.createdAt),
    lastUpdatedAt: updatedAt,
    permissions: [{ accessControls: [{ principals: [{ type: 'EVERYONE' }] }] }],
    ...(source
      ? { associations: { lastUpdatedAt: updatedAt, set: [{ associationType: 'issueIdOrKeys', values: [source] }] } }
      : {}),
    'atlassian:document': {
      type: { category: 'DOCUMENT', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text },
      ...(d.tags.length ? { labels: d.tags } : {}),
    },
  };
}

export function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** Jira global page URL: `<site>/jira/apps/<appId>/<environmentId>`. Pure. */
export function decisionLogUrl(siteUrl: string, appAri: string, environmentAri: string): string | undefined {
  const appId = /app\/([0-9a-f-]+)$/i.exec(appAri)?.[1];
  const envId = /environment\/[0-9a-f-]+\/([0-9a-f-]+)$/i.exec(environmentAri)?.[1];
  return appId && envId ? `${siteUrl}/jira/apps/${appId}/${envId}` : undefined;
}

async function resolveLinks(): Promise<DocumentLinks> {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
    if (!res.ok) return {};
    const siteUrl = ((await res.json()) as { baseUrl?: string }).baseUrl?.replace(/\/$/, '');
    if (!siteUrl) return {};
    const ctx = getAppContext();
    return { siteUrl, decisionLogUrl: decisionLogUrl(siteUrl, String(ctx.appAri), String(ctx.environmentAri)) };
  } catch (e) {
    console.warn(`[graph] could not resolve site links: ${String(e)}`);
    return {};
  }
}

async function connectionId(): Promise<string | undefined> {
  try { return await kvs.getSecret<string>(CONNECTION_KEY); } catch { return undefined; }
}

/** Sends documents in SDK-sized batches. Returns how many were accepted, and whether every batch succeeded. */
async function send(ds: Decision[], connId: string): Promise<{ sent: number; complete: boolean }> {
  const links = await resolveLinks();
  let sent = 0;
  let complete = true;
  for (const batch of chunk(ds, SET_OBJECTS_MAX)) {
    try {
      const res = await graph.setObjects({ objects: batch.map((d) => toDocument(d, links)), connectionId: connId });
      if (!res.success) {
        complete = false;
        console.warn(`[graph] setObjects failed: ${res.error}`);
        continue;
      }
      const rejected = res.results?.rejected ?? [];
      if (rejected.length) {
        complete = false;
        console.warn(`[graph] ${rejected.length} rejected: ${JSON.stringify(rejected.slice(0, 3))}`);
      }
      sent += res.results?.accepted?.length ?? batch.length - rejected.length;
    } catch (e) {
      complete = false;
      console.warn(`[graph] setObjects threw: ${String(e)}`);
    }
  }
  return { sent, complete };
}

/** Upsert one decision into TWG as atlassian:document. Best effort, never throws. */
export async function syncDecision(d: Decision): Promise<void> {
  await syncDecisions([d]);
}

/** Upsert many decisions. Returns how many were sent. Never throws. */
export async function syncDecisions(ds: Decision[]): Promise<number> {
  if (!ds.length) return 0;
  const connId = await connectionId();
  if (!connId) return 0;
  return (await send(ds, connId)).sent;
}

async function allDecisions(): Promise<Decision[]> {
  const out: Decision[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { items, total } = await services.listDecisions({ offset: page * PAGE_SIZE, limit: PAGE_SIZE });
    out.push(...items);
    if (!items.length || out.length >= total) break;
  }
  return out;
}

/**
 * Sends every decision updated after the watermark (all of them when `full`), then advances the
 * watermark to this sweep's start only if every batch landed. Never throws.
 */
export async function resyncDecisions(full = false): Promise<number> {
  try {
    const connId = await connectionId();
    if (!connId) return 0;
    const startedAt = new Date().toISOString();
    const since = full ? undefined : await kvs.get<string>(LAST_SYNC_KEY);
    const changed = (await allDecisions()).filter((d) => !since || toIso(d.updatedAt) > since);
    const { sent, complete } = await send(changed, connId);
    if (complete) await kvs.set(LAST_SYNC_KEY, startedAt);
    return sent;
  } catch (e) {
    console.warn(`[graph] resync failed: ${String(e)}`);
    return 0;
  }
}

/** No credentials to check: decisions already live in this site. */
export async function validateConnection(_req: unknown): Promise<types.ValidateConnectionResponse> {
  return { success: true };
}

export async function onConnectionChange(req: unknown): Promise<void> {
  const { action, connectionId: id } = (req ?? {}) as ConnectionChange;
  try {
    if (action === 'DELETED') {
      await kvs.deleteSecret(CONNECTION_KEY);
      await kvs.delete(LAST_SYNC_KEY);
      return;
    }
    if (!id) { console.warn(`[graph] ${action ?? 'unknown'} change without connectionId`); return; }
    await kvs.setSecret(CONNECTION_KEY, id);
    if (action === 'CREATED') console.log(`[graph] initial sync sent ${await resyncDecisions(true)} decisions`);
  } catch (e) {
    console.warn(`[graph] onConnectionChange ${action} failed: ${String(e)}`);
  }
}

export async function getConnectionStatus(): Promise<{ connected: boolean; lastSync?: string }> {
  const connected = !!(await connectionId());
  if (!connected) return { connected };
  try {
    const lastSync = await kvs.get<string>(LAST_SYNC_KEY);
    return lastSync ? { connected, lastSync } : { connected };
  } catch {
    return { connected };
  }
}
