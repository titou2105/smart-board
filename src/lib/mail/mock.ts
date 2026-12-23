import { DEFAULT_MAIL_LIMIT, type Mail, type MailReader } from "@/core/mail";
import { buildSampleMails } from "@/mocks/mails";

/**
 * Sample mailbox: about twenty made-up emails, free and with no account.
 * `now` is a parameter so the tests get the same dates every time.
 */
export function createMockMailReader(now: () => Date = () => new Date()): MailReader {
  return {
    async listRecent(limit = DEFAULT_MAIL_LIMIT, { unreadOnly = false } = {}): Promise<Mail[]> {
      // Only keep the fields of the interface: the "needsAction" and "read" flags stay in the sample data.
      return buildSampleMails(now())
        .filter((mail) => !unreadOnly || !mail.read)
        .slice(0, Math.max(0, limit))
        .map(({ id, from, subject, receivedAt, snippet, url }) => ({ id, from, subject, receivedAt, snippet, url }));
    },
  };
}
