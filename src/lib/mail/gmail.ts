import { DEFAULT_MAIL_LIMIT, MailAccessError, type Mail, type MailReader } from "@/core/mail";

// Gmail implementation of MailReader, read-only, with plain fetch on the Gmail REST API.

const API = "https://gmail.googleapis.com/gmail/v1/users/me/messages";

/** The parts of a Gmail message we ask for (format=metadata: headers and snippet, never the full body). */
export interface GmailMessage {
  id: string;
  threadId?: string;
  snippet?: string;
  /** Arrival date, in milliseconds since 1970, as a string. */
  internalDate?: string;
  payload?: { headers?: { name: string; value: string }[] };
}

/** Gmail returns the snippet with HTML entities ("l&#39;agenda"): turn them back into plain text. */
export function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (entity, code: string) => characterOf(Number(code)) ?? entity)
    .replace(/&#x([0-9a-f]+);/gi, (entity, code: string) => characterOf(parseInt(code, 16)) ?? entity)
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Null for a number that is no character: String.fromCodePoint would throw, and one odd email would stop the whole scan. */
function characterOf(code: number): string | null {
  return code <= 0x10ffff ? String.fromCodePoint(code) : null;
}

/** Converts a Gmail message into the app's Mail shape. */
export function toMail(message: GmailMessage): Mail {
  const header = (name: string) =>
    message.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
  return {
    id: message.id,
    from: header("From") || "(expéditeur inconnu)",
    subject: header("Subject") || "(sans objet)",
    receivedAt: new Date(Number(message.internalDate ?? 0)).toISOString(),
    snippet: decodeEntities(message.snippet ?? ""),
    url: `https://mail.google.com/mail/u/0/#all/${message.threadId ?? message.id}`,
  };
}

/** Gmail answered 404: the email no longer exists. */
class MailNotFoundError extends Error {}

export function createGmailMailReader(
  getAccessToken: () => Promise<string>,
  fetchFn: typeof fetch = fetch,
): MailReader {
  async function get<T>(url: string, accessToken: string): Promise<T> {
    const response = await fetchFn(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    // 401: the access was revoked on Google's side while the saved token still looked valid.
    if (response.status === 401) {
      throw new MailAccessError("Gmail a refusé l'accès (connexion révoquée ou expirée). Relance : npm run mail:connect");
    }
    if (!response.ok) {
      const message = `Gmail a répondu ${response.status} : ${await response.text()}`;
      throw response.status === 404 ? new MailNotFoundError(message) : new Error(message);
    }
    return (await response.json()) as T;
  }

  /** One email of the list, or null when it was deleted since the list was read: the others are still worth reading. */
  async function getMessage(url: string, accessToken: string): Promise<GmailMessage | null> {
    try {
      return await get<GmailMessage>(url, accessToken);
    } catch (error) {
      if (error instanceof MailNotFoundError) return null;
      throw error;
    }
  }

  return {
    async listRecent(limit = DEFAULT_MAIL_LIMIT, { unreadOnly = false } = {}): Promise<Mail[]> {
      if (limit <= 0) return [];
      const accessToken = await getAccessToken();
      // Step 1: the ids of the latest emails in the inbox (Gmail gives ids only).
      const search = new URLSearchParams({ maxResults: String(limit), labelIds: "INBOX" });
      // Several labels: Gmail only returns the emails that have them all.
      if (unreadOnly) search.append("labelIds", "UNREAD");
      const list = await get<{ messages?: { id: string }[] }>(`${API}?${search}`, accessToken);
      // Step 2: sender, subject, date and snippet of each one, fetched in parallel.
      const query = new URLSearchParams({ format: "metadata" });
      query.append("metadataHeaders", "From");
      query.append("metadataHeaders", "Subject");
      const messages = await Promise.all(
        (list.messages ?? []).map(({ id }) => getMessage(`${API}/${id}?${query}`, accessToken)),
      );
      return messages
        .filter((message) => message !== null)
        .map(toMail)
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    },
  };
}
