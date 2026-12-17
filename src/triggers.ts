// Product and scheduled triggers. Neither ever throws: a thrown trigger is retried by the platform.
import { resyncDecisions } from './integrations/graph-connector';
import * as services from './services';

interface CommentedEvent {
  selfGenerated?: boolean;
  issue?: { id?: string; key?: string };
  comment?: { id?: string; body?: unknown };
}

/** Plain text of a comment body, which arrives as a string or as ADF. Pure. */
export function commentText(body: unknown): string {
  if (typeof body === 'string') return body;
  if (!body || typeof body !== 'object') return '';
  const n = body as { text?: unknown; content?: unknown };
  const own = typeof n.text === 'string' ? n.text : '';
  const kids = Array.isArray(n.content) ? n.content.map(commentText).join(' ') : '';
  return `${own} ${kids}`.trim();
}

// A loose superset of the extractor's cues, used only to skip harvesting obviously unrelated comments.
const DECISION_CUE = /\b(decid|decision|agreed|agree to|go(ing)? with|going forward|won'?t|will not|reject|not doing|adr\b|chose|choose|standardi[sz]e|supersed)/i;

/** True when the comment might hold a decision, or when its text is unavailable. Pure. */
export function mightHoldDecision(body: unknown): boolean {
  const text = commentText(body);
  return !text || DECISION_CUE.test(text);
}

export async function onIssueCommented(event: unknown): Promise<void> {
  const e = (event ?? {}) as CommentedEvent;
  const key = e.issue?.key;
  if (!key || e.selfGenerated || !mightHoldDecision(e.comment?.body)) return;
  try {
    if (!(await services.getSettings()).harvestEnabled) return;
    const found = await services.harvestIssue(key);
    if (found) console.log(`[harvest] ${key}: ${found} suggestion(s)`);
  } catch (err) {
    console.warn(`[harvest] ${key} failed: ${String(err)}`);
  }
}

/** Sets up the database as soon as the app is installed, before anyone opens it. */
export async function onInstalled(_event: unknown): Promise<void> {
  try {
    await services.runMigrations();
    console.log('[installed] database ready');
  } catch (err) {
    console.warn(`[installed] migrations failed: ${String(err)}`);
  }
}

export async function onScheduled(_event: unknown): Promise<void> {
  try {
    await services.runMigrations();
  } catch (err) {
    console.warn(`[scheduled] migrations failed: ${String(err)}`);
  }
  const sent = await resyncDecisions();
  if (sent) console.log(`[scheduled] synced ${sent} decision(s) to Teamwork Graph`);
}
