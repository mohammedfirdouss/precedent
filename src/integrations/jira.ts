// Jira REST via api.asApp(). adfToText is pure and tested.
import api, { route } from '@forge/api';

export interface IssueInfo {
  id: string;
  key: string;
  summary: string;
  description: string;
  labels: string[];
  components: string[];
  linkedKeys: string[];
  url: string | null;
}

export interface CommentInfo {
  id: string;
  authorAccountId: string | null;
  body: string;
  created: string;
}

type Adf = { type?: string; text?: string; content?: Adf[]; attrs?: Record<string, unknown> };

const BLOCKS = new Set(['paragraph', 'heading', 'blockquote', 'listItem', 'codeBlock', 'rule', 'panel', 'tableRow', 'decisionItem', 'taskItem', 'mediaSingle']);

/** Atlassian Document Format to plain text. Accepts a plain string too. Never throws. */
export function adfToText(node: unknown): string {
  if (typeof node === 'string') return node;
  const out: string[] = [];
  const walk = (n: Adf | undefined, depth: number) => {
    if (!n || typeof n !== 'object' || depth > 100) return;
    switch (n.type) {
      case 'text': out.push(typeof n.text === 'string' ? n.text : ''); return;
      case 'hardBreak': out.push('\n'); return;
      case 'mention': out.push(String(n.attrs?.text ?? '@user')); return;
      case 'emoji': out.push(String(n.attrs?.text ?? n.attrs?.shortName ?? '')); return;
      case 'inlineCard': out.push(String(n.attrs?.url ?? '')); return;
      case 'status': out.push(String(n.attrs?.text ?? '')); return;
      case 'date': {
        const ts = Number(n.attrs?.timestamp);
        out.push(Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : '');
        return;
      }
    }
    if (n.type === 'listItem' || n.type === 'taskItem' || n.type === 'decisionItem') out.push(n.type === 'decisionItem' ? 'Decision: ' : '- ');
    if (Array.isArray(n.content)) for (const c of n.content) walk(c, depth + 1);
    if (n.type && BLOCKS.has(n.type)) out.push('\n');
    else if (n.type === 'tableCell' || n.type === 'tableHeader') out.push(' | ');
  };
  try { walk(node as Adf, 0); } catch { return ''; }
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

async function getJson<T>(res: { ok: boolean; status: number; json: () => Promise<unknown>; text: () => Promise<string> }, what: string): Promise<T> {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Jira ${what} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

let siteBase: string | null | undefined;
async function baseUrl(): Promise<string | null> {
  if (siteBase !== undefined) return siteBase;
  try {
    const r = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
    siteBase = r.ok ? ((await r.json()) as { baseUrl?: string }).baseUrl ?? null : null;
  } catch { siteBase = null; }
  return siteBase;
}

export async function issueUrl(key: string): Promise<string | null> {
  const b = await baseUrl();
  return b ? `${b}/browse/${key}` : null;
}

export async function getIssue(issueKey: string): Promise<IssueInfo> {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,labels,components,issuelinks`);
  const j = await getJson<{ id: string; key: string; fields: any }>(res, `issue ${issueKey}`);
  const f = j.fields ?? {};
  const linkedKeys: string[] = (f.issuelinks ?? [])
    .map((l: any) => l?.outwardIssue?.key ?? l?.inwardIssue?.key)
    .filter((k: unknown): k is string => typeof k === 'string');
  return {
    id: String(j.id),
    key: j.key,
    summary: String(f.summary ?? ''),
    description: adfToText(f.description),
    labels: Array.isArray(f.labels) ? f.labels.map(String) : [],
    components: Array.isArray(f.components) ? f.components.map((c: any) => String(c?.name ?? '')).filter(Boolean) : [],
    linkedKeys,
    url: await issueUrl(j.key),
  };
}

/** All comments on an issue, paged, capped. */
export async function getComments(issueKey: string, cap = 500): Promise<CommentInfo[]> {
  const out: CommentInfo[] = [];
  let startAt = 0;
  while (out.length < cap) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment?startAt=${startAt}&maxResults=100&orderBy=created`);
    const j = await getJson<{ comments?: any[]; total?: number }>(res, `comments ${issueKey}`);
    const page = j.comments ?? [];
    for (const c of page) {
      out.push({ id: String(c.id), authorAccountId: c.author?.accountId ?? null, body: adfToText(c.body), created: String(c.created ?? '') });
    }
    startAt += page.length;
    if (!page.length || startAt >= (j.total ?? 0)) break;
  }
  return out.slice(0, cap);
}

/** Issue keys matching a JQL query (enhanced search endpoint), capped. */
export async function searchIssueKeys(jql: string, max = 50): Promise<string[]> {
  const keys: string[] = [];
  let nextPageToken: string | undefined;
  while (keys.length < max) {
    const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql, maxResults: Math.min(100, max - keys.length), fields: ['key'], ...(nextPageToken ? { nextPageToken } : {}) }),
    });
    const j = await getJson<{ issues?: { key: string }[]; nextPageToken?: string; isLast?: boolean }>(res, 'JQL search');
    for (const i of j.issues ?? []) if (i?.key) keys.push(i.key);
    nextPageToken = j.nextPageToken;
    if (!nextPageToken || j.isLast || !(j.issues ?? []).length) break;
  }
  return keys.slice(0, max);
}

const nameCache = new Map<string, string | null>();

/** Display name for an accountId, cached per invocation. Never throws. */
export async function getDisplayName(accountId: string): Promise<string | null> {
  if (nameCache.has(accountId)) return nameCache.get(accountId) ?? null;
  let name: string | null = null;
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`);
    if (res.ok) name = ((await res.json()) as { displayName?: string }).displayName ?? null;
  } catch { name = null; }
  nameCache.set(accountId, name);
  return name;
}

export async function getDisplayNames(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))].slice(0, 20);
  const pairs = await Promise.all(uniq.map(async (id) => [id, await getDisplayName(id)] as const));
  const out: Record<string, string> = {};
  for (const [id, n] of pairs) if (n) out[id] = n;
  return out;
}
