import type { MailReader } from "./mail";
import { buildProposalsFromMails, selectUnscannedMails, type MailTaskDetector } from "./mail-detection";
import type { ProposalRepository } from "./proposal";

/** What a scan did, in numbers only: safe to write in a log (never an email's content). */
export interface MailScanReport {
  /** Emails read in the mailbox. */
  read: number;
  /** Among them, those never analysed before, sent to the assistant. */
  analysed: number;
  /** New proposals dropped in the inbox. */
  added: number;
}

/**
 * One scan of the mailbox, shared by the "Chercher dans mes mails" button (US-7.2) and the daily scan (US-7.7):
 * reads the emails, sends only the new ones to the assistant, saves one proposal per email that asks for an action.
 */
export async function scanMailbox(options: {
  reader: MailReader;
  proposals: ProposalRepository;
  detector: MailTaskDetector;
  now: Date;
  /** The daily scan only looks at unread emails; the button reads the recent ones, opened or not. */
  unreadOnly?: boolean;
}): Promise<MailScanReport> {
  const { reader, proposals, detector, now, unreadOnly = false } = options;
  const recent = await reader.listRecent(undefined, { unreadOnly });
  // Only the emails never analysed go to the assistant (US-7.3); none new: no call at all.
  const mails = selectUnscannedMails(recent, await proposals.scannedMailIds());
  if (mails.length === 0) return { read: recent.length, analysed: 0, added: 0 };
  const detected = await detector.detect(mails);
  // The emails are marked as analysed only now: if the assistant failed, the next scan tries them again.
  const added = await proposals.add(
    buildProposalsFromMails(mails, detected, now),
    mails.map((mail) => mail.id),
  );
  return { read: recent.length, analysed: mails.length, added };
}
