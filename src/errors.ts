/** Work item or suggestion that is missing or hidden from the user. The message must not say which. */
export class NotFoundError extends Error {}

export const issueNotFound = (key: string) => new NotFoundError(`${key} does not exist or you do not have permission to see it.`);

/** Forge throws this when a user has not granted the app access yet. It must reach the platform unchanged so the consent prompt appears. */
export const needsConsent = (e: unknown): boolean => (e as { name?: string } | null)?.name === 'NEEDS_AUTHENTICATION_ERR';
