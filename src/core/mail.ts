/**
 * One email, reduced to what the app needs to spot a task in it.
 * Read-only: the app never sends, moves or deletes an email.
 */
export interface Mail {
  /** Stable id given by the mailbox (or by the sample data). */
  id: string;
  /** Who sent it, as shown in a mailbox: "Name <address>" or just the address. */
  from: string;
  subject: string;
  /** When it arrived, as an ISO 8601 date-time (e.g. "2026-11-30T08:15:00.000Z"). */
  receivedAt: string;
  /** The first lines of the body, as plain text. */
  snippet: string;
  /** Link that opens the original email in its mailbox. */
  url: string;
}

/**
 * Where emails are read from. The app only knows this interface; the implementation
 * (sample emails today, Gmail in US-8.2, Yahoo in US-8.4) is picked by MAIL_PROVIDER.
 */
export interface MailReader {
  /** The most recent emails, newest first, at most `limit` of them; only the unread ones if asked (US-7.7). */
  listRecent(limit?: number, options?: { unreadOnly?: boolean }): Promise<Mail[]>;
}

/** How many emails listRecent returns when no limit is given. */
export const DEFAULT_MAIL_LIMIT = 20;

/**
 * The mailbox cannot be read because its connection is missing, expired or revoked (US-7.3):
 * for Gmail in "Testing" mode, Google cuts it after 7 days. The fix is on the user's side (npm run mail:connect),
 * so the screen says so instead of a vague "try again".
 */
export class MailAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailAccessError";
  }
}
