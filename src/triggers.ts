// Product and scheduled triggers. Neither ever throws: a thrown trigger is retried by the platform.
import { extractDecision } from './core/extract';
import { resyncDecisions } from './integrations/graph-connector';
import { adfToText } from './integrations/jira';
import * as services from './services';

interface CommentedEvent {
  selfGenerated?: boolean;
  issue?: { id?: string; key?: string };
  comment?: { id?: string; body?: unknown };
}

/** True when the comment holds a decision, or when its text is unavailable. Uses the harvest's own detector. Pure. */
export function mightHoldDecision(body: unknown): boolean {
  const text = adfToText(body, true);
  return !text || extractDecision(text).isDecision;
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
