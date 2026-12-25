/**
 * Spotting the emails that ask for an action (US-7.2): each one becomes a proposal in the inbox.
 * The detector (sample rules for the demo, Claude Code on the computer) only says *which* emails and *what* to do;
 * this file checks its answer and builds the proposals. Pure TypeScript, so the mobile app can reuse it.
 */
import { InvalidAssistantReplyError, parseAssistantDraft } from "./assistant";
import type { Mail } from "./mail";
import type { TaskProposal } from "./proposal";

/** What the detector found in one email: a task, in the words it will be proposed with. */
export interface DetectedTask {
  /** The id of the email it comes from (Mail.id). */
  mailId: string;
  title: string;
  /** A short summary of what to do: never the email itself. */
  description: string;
  /** YYYY-MM-DD when the email gives a deadline; empty or absent otherwise. */
  dueDate?: string;
}

/**
 * Reads emails and returns one task per email that asks the reader to do something; nothing for the others.
 * The app only knows this interface; the implementation is picked by LLM_PROVIDER.
 */
export interface MailTaskDetector {
  detect(mails: Mail[]): Promise<DetectedTask[]>;
}

/**
 * The emails a scan still has to analyse (US-7.3): those never analysed before. An email with nothing to do
 * is thus sent to the assistant once, not at each scan (faster, and no task invented on a second reading).
 */
export function selectUnscannedMails(mails: Mail[], scannedMailIds: Iterable<string>): Mail[] {
  const scanned = new Set(scannedMailIds);
  return mails.filter((mail) => !scanned.has(mail.id));
}

/** Longest sender or subject kept on a proposal. */
const MAX_ORIGIN_LENGTH = 300;

/** One email gives at most one proposal, always with the same id: scanning twice never adds it twice. */
export function proposalIdForMail(mailId: string): string {
  // Kept short and simple: the demo cookie only stores ids made of letters, digits, "_" and "-".
  return `mail-${mailId.replace(/[^\w-]/g, "").slice(0, 34)}`;
}

/**
 * Checks what an AI returned before anything is saved: it comes from outside, so it is not trusted.
 * - not { tasks: [...] }: the whole answer is refused (error);
 * - a task about an email that was not sent, or a second task for the same email: ignored;
 * - each task goes through the same rules as a card (text trimmed and cut to a sane length, bad date dropped);
 *   a task left without a title is ignored; its description may be empty (US-19.6).
 */
export function parseDetectedTasks(raw: unknown, mails: Mail[]): DetectedTask[] {
  if (typeof raw !== "object" || raw === null || !Array.isArray((raw as { tasks?: unknown }).tasks)) {
    throw new InvalidAssistantReplyError("la liste des tâches est absente");
  }
  const known = new Set(mails.map((mail) => mail.id));
  const seen = new Set<string>();
  const tasks: DetectedTask[] = [];
  for (const item of (raw as { tasks: unknown[] }).tasks) {
    if (typeof item !== "object" || item === null) continue;
    const mailId = (item as { mailId?: unknown }).mailId;
    if (typeof mailId !== "string" || !known.has(mailId) || seen.has(mailId)) continue;
    let draft;
    try {
      draft = parseAssistantDraft(item);
    } catch {
      continue; // one broken task does not sink the others
    }
    if (!draft.title) continue;
    seen.add(mailId);
    tasks.push({ mailId, title: draft.title, description: draft.description ?? "", dueDate: draft.dueDate ?? "" });
  }
  return tasks;
}

/**
 * Turns detected tasks into proposals. Only the task's own words and a link to the email are kept:
 * the body of the email is never copied (US-7.2). Runs the same checks again, so a detector that
 * skipped parseDetectedTasks (the sample one) cannot write a broken proposal either.
 */
export function buildProposalsFromMails(mails: Mail[], detected: DetectedTask[], now: Date): TaskProposal[] {
  const checked = parseDetectedTasks({ tasks: detected }, mails);
  const byId = new Map(mails.map((mail) => [mail.id, mail]));
  return checked.map((task) => {
    const mail = byId.get(task.mailId)!; // parseDetectedTasks only keeps known emails
    return {
      id: proposalIdForMail(mail.id),
      title: task.title,
      description: task.description,
      dueDate: task.dueDate ?? "",
      // Cut like the task's own words: these come from outside too, and a huge subject must not swell the inbox.
      origin: {
        from: mail.from.slice(0, MAX_ORIGIN_LENGTH),
        subject: mail.subject.slice(0, MAX_ORIGIN_LENGTH),
        url: mail.url,
        receivedAt: mail.receivedAt,
      },
      proposedAt: now.toISOString(),
    };
  });
}
