import { APP_TIME_ZONE } from "./due-groups";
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

/** The last successful daily scan (US-17.3): a date and numbers, never an email's content. */
export interface LastMailScan extends MailScanReport {
  /** ISO date and time. */
  scannedAt: string;
}

/** Where the last successful daily scan is kept, one per account. */
export interface MailScanLog {
  /** null when no scan was saved yet. */
  load(): Promise<LastMailScan | null>;
  /** Replaces the previous one. */
  save(scan: LastMailScan): Promise<void>;
}

/** The scan runs once a day: beyond a day and a half, one was missed. */
export const STALE_SCAN_HOURS = 36;

export function isScanStale(scannedAt: string, now: Date): boolean {
  return now.getTime() - new Date(scannedAt).getTime() > STALE_SCAN_HOURS * 3_600_000;
}

/** "lundi 28 décembre à 06:03", always at Paris time: the servers run in UTC. */
export function scanDateLabel(scannedAt: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  }).format(new Date(scannedAt));
}
