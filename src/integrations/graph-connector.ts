// Teamwork Graph connector (unit D). Stub: replaced by the real implementation.
import type { Decision } from '../types';

export async function validateConnection(_req: unknown) { return { success: true }; }
export async function onConnectionChange(_req: unknown) { return; }

/** Upsert one decision into TWG as atlassian:document. Best effort, never throws. */
export async function syncDecision(_d: Decision): Promise<void> { return; }
/** Upsert many decisions. Returns how many were sent. Never throws. */
export async function syncDecisions(_ds: Decision[]): Promise<number> { return 0; }
export async function getConnectionStatus(): Promise<{ connected: boolean; lastSync?: string }> {
  return { connected: false };
}
