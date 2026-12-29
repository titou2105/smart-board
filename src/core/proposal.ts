/**
 * Proposed tasks (US-7.1): tasks suggested from an email, waiting in the inbox for the user's approval.
 * Nothing enters the task list without it: the user accepts (as is or edited) or rejects each one.
 * Pure TypeScript (no Node or React import), so the mobile app can reuse it.
 */
import { MAX_FIELD_LENGTH } from "./assistant";
import { findMissingFields, isIsoDate, type TaskCategory, type TaskDraft } from "./task";
import type { NewTaskInput } from "./task-file";

/** The email a proposal comes from, so the user can check it before accepting. */
export interface ProposalOrigin {
  /** "Name <address>" or just the address, as in the mailbox. */
  from: string;
  subject: string;
  /** Link that opens the original email. */
  url: string;
  /** ISO 8601 date-time the email arrived. */
  receivedAt: string;
}

export interface TaskProposal {
  id: string;
  title: string;
  description: string;
  /** ISO date (YYYY-MM-DD), or "" when the email gives no deadline: the user picks one before accepting. */
  dueDate: string;
  origin: ProposalOrigin;
  /** ISO timestamp the proposal was made. */
  proposedAt: string;
}

/**
 * Where proposals wait (D32): a local file or Supabase for Thomas, the visitor's cookie for the demo.
 * Accepting is "add the task, then remove the proposal" (accept-proposal.ts); rejecting is only "remove the proposal".
 */
export interface ProposalRepository {
  /** Proposals still waiting, oldest email first. Throws a TaskSourceError if the source is broken. */
  list(): Promise<TaskProposal[]>;
  /** Removes one proposal (accepted or rejected). Throws a TaskSourceError if the id is unknown. */
  remove(id: string): Promise<void>;
  /** Undoes a recent `remove` (US-19.2): the proposal waits again. Throws a TaskSourceError if it cannot be found. */
  restore(id: string): Promise<void>;
  /**
   * Adds new proposals (US-7.2), already checked by buildProposalsFromMails. A proposal whose id is already
   * waiting is skipped. Returns how many were added. Throws a TaskSourceError where proposals cannot be saved (demo).
   * `scannedMailIds`: the emails this scan analysed, remembered so the next scan skips them (US-7.3).
   */
  add(proposals: TaskProposal[], scannedMailIds?: string[]): Promise<number>;
  /** Ids of the emails already analysed by a scan (US-7.3): they are not sent to the assistant again. */
  scannedMailIds(): Promise<string[]>;
}

/** Bump this number when the format changes in a way old files must be migrated. */
export const CURRENT_PROPOSAL_SCHEMA_VERSION = 1;

export interface ProposalFile {
  schemaVersion: number;
  proposals: TaskProposal[];
  /**
   * Ids of the proposals already accepted or rejected (US-7.2): scanning the emails again must not bring them back.
   * Optional, so older files stay valid. Only the most recent ones are kept.
   */
  handledIds?: string[];
  /**
   * Ids of the emails already analysed (US-7.3), whether they gave a proposal or not: an email with nothing to do
   * is not sent to the assistant again at each scan. Optional, so older files stay valid. Only the most recent are kept.
   */
  scannedMailIds?: string[];
  /** The last proposals accepted or rejected, kept whole so "Annuler" can bring one back (US-19.2). Optional too. */
  recentlyHandled?: TaskProposal[];
}

/** How many handled (or scanned) ids the file remembers: far more than the 20 emails read at each scan. */
export const MAX_HANDLED_IDS = 500;

/** How many handled proposals stay in the file for "Annuler": it is only offered for a few seconds. */
export const MAX_RECENTLY_HANDLED = 10;

export type ProposalFileResult = { ok: true; file: ProposalFile } | { ok: false; errors: string[] };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isTimestamp(value: unknown): boolean {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

/** Lists what is wrong with one proposal, prefixed by its position so the error is easy to find. */
function validateProposal(raw: unknown, index: number, seenIds: Set<string>): string[] {
  const where = `proposition n°${index + 1}`;
  if (!isObject(raw)) return [`${where} : ce n'est pas un objet.`];

  const errors: string[] = [];
  if (!isText(raw.id)) errors.push(`${where} : « id » manquant.`);
  else if (seenIds.has(raw.id)) errors.push(`${where} : l'id « ${raw.id} » existe déjà.`);
  else seenIds.add(raw.id);

  const label = isText(raw.id) ? `${where} (${raw.id})` : where;
  for (const field of ["title", "description"] as const) {
    const value = raw[field];
    // The description may be empty (US-19.6), never absent.
    if (typeof value !== "string") errors.push(`${label} : « ${field} » doit être un texte.`);
    else if (field === "title" && !value.trim()) errors.push(`${label} : « title » est obligatoire.`);
    else if (value.length > MAX_FIELD_LENGTH[field]) {
      errors.push(`${label} : « ${field} » dépasse ${MAX_FIELD_LENGTH[field]} caractères.`);
    }
  }
  // Empty when the email gives no deadline (US-7.2).
  if (typeof raw.dueDate !== "string" || (raw.dueDate !== "" && !isIsoDate(raw.dueDate))) {
    errors.push(`${label} : « dueDate » doit être une date AAAA-MM-JJ (ou vide).`);
  }
  if (!isTimestamp(raw.proposedAt)) errors.push(`${label} : « proposedAt » doit être une date ISO.`);

  const origin = raw.origin;
  if (!isObject(origin)) {
    errors.push(`${label} : « origin » manquant.`);
  } else {
    for (const field of ["from", "subject", "url"]) {
      if (!isText(origin[field])) errors.push(`${label} : « origin.${field} » est obligatoire.`);
    }
    // Only web links: the screen turns this into a clickable link.
    if (isText(origin.url) && !/^https?:\/\//.test(origin.url)) {
      errors.push(`${label} : « origin.url » doit commencer par http:// ou https://.`);
    }
    if (!isTimestamp(origin.receivedAt)) errors.push(`${label} : « origin.receivedAt » doit être une date ISO.`);
  }
  return errors;
}

/** Checks parsed JSON against the proposal file format (data/proposals.json). */
export function validateProposalFile(data: unknown): ProposalFileResult {
  if (!isObject(data)) return { ok: false, errors: ["Le fichier doit contenir un objet JSON."] };
  if (data.schemaVersion !== CURRENT_PROPOSAL_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [`« schemaVersion » doit valoir ${CURRENT_PROPOSAL_SCHEMA_VERSION} (reçu ${String(data.schemaVersion)}).`],
    };
  }
  if (!Array.isArray(data.proposals)) return { ok: false, errors: ["« proposals » doit être une liste."] };
  for (const field of ["handledIds", "scannedMailIds"] as const) {
    const ids = data[field];
    if (ids !== undefined && !(Array.isArray(ids) && ids.every(isText))) {
      return { ok: false, errors: [`« ${field} » doit être une liste de textes.`] };
    }
  }

  const seenIds = new Set<string>();
  const errors = data.proposals.flatMap((proposal, index) => validateProposal(proposal, index, seenIds));
  if (data.recentlyHandled !== undefined) {
    if (!Array.isArray(data.recentlyHandled)) return { ok: false, errors: ["« recentlyHandled » doit être une liste."] };
    // Checked like the others (a restored one goes back on screen), sharing the ids: none is both waiting and handled.
    errors.push(
      ...data.recentlyHandled.flatMap((proposal, index) =>
        validateProposal(proposal, index, seenIds).map((error) => `recentlyHandled, ${error}`),
      ),
    );
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, file: data as unknown as ProposalFile };
}

export function emptyProposalFile(): ProposalFile {
  return { schemaVersion: CURRENT_PROPOSAL_SCHEMA_VERSION, proposals: [] };
}

export type HandleProposalResult = { ok: true; file: ProposalFile } | { ok: false; errors: string[] };

/** Removes one proposal and remembers it was handled, without mutating the file. */
export function removeProposal(file: ProposalFile, id: string): HandleProposalResult {
  const removed = file.proposals.find((proposal) => proposal.id === id);
  if (!removed) {
    return { ok: false, errors: [`Aucune proposition avec l'id « ${id} ».`] };
  }
  const handledIds = [...(file.handledIds ?? []).filter((handled) => handled !== id), id].slice(-MAX_HANDLED_IDS);
  const recentlyHandled = [...(file.recentlyHandled ?? []), removed].slice(-MAX_RECENTLY_HANDLED);
  const proposals = file.proposals.filter((proposal) => proposal.id !== id);
  return { ok: true, file: { ...file, proposals, handledIds, recentlyHandled } };
}

/** Puts a recently handled proposal back in the inbox (US-19.2), without mutating the file. */
export function restoreProposal(file: ProposalFile, id: string): HandleProposalResult {
  const restored = file.recentlyHandled?.find((proposal) => proposal.id === id);
  if (!restored) return { ok: false, errors: [`Aucune proposition récente avec l'id « ${id} ».`] };
  return {
    ok: true,
    file: {
      ...file,
      proposals: [...file.proposals, restored],
      handledIds: (file.handledIds ?? []).filter((handled) => handled !== id),
      recentlyHandled: file.recentlyHandled?.filter((proposal) => proposal.id !== id),
    },
  };
}

/**
 * Adds proposals whose id is neither waiting nor already handled, and remembers the emails analysed (US-7.3),
 * without mutating the file. `changed` says whether there is anything to save.
 */
export function addProposals(
  file: ProposalFile,
  proposals: TaskProposal[],
  scannedMailIds: string[] = [],
): { file: ProposalFile; added: number; changed: boolean } {
  const known = new Set([...file.proposals.map((proposal) => proposal.id), ...(file.handledIds ?? [])]);
  const fresh = proposals.filter((proposal) => !known.has(proposal.id) && known.add(proposal.id));

  const alreadyScanned = new Set(file.scannedMailIds ?? []);
  const newlyScanned = [...new Set(scannedMailIds)].filter((id) => !alreadyScanned.has(id));
  const next: ProposalFile = { ...file, proposals: [...file.proposals, ...fresh] };
  if (newlyScanned.length > 0) {
    // Oldest first, so cutting from the start forgets the emails analysed longest ago.
    next.scannedMailIds = [...(file.scannedMailIds ?? []), ...newlyScanned].slice(-MAX_HANDLED_IDS);
  }
  return { file: next, added: fresh.length, changed: fresh.length > 0 || newlyScanned.length > 0 };
}

/** Oldest email first: what has waited longest comes first in the inbox. */
export function sortProposals(proposals: TaskProposal[]): TaskProposal[] {
  return [...proposals].sort((a, b) => a.origin.receivedAt.localeCompare(b.origin.receivedAt));
}

/**
 * The task created when a proposal is accepted: the user's edits (if any) win over what was proposed,
 * and its source is always "mail". Returns null if the result would be incomplete: nothing is saved then.
 */
export function proposalToTask(proposal: TaskProposal, edits: TaskDraft & { category?: TaskCategory } = {}): NewTaskInput | null {
  const draft = {
    title: (edits.title ?? proposal.title).trim(),
    description: (edits.description ?? proposal.description).trim(),
    dueDate: (edits.dueDate ?? proposal.dueDate).trim(),
  };
  if (findMissingFields(draft).length > 0) return null;
  return { ...draft, ...(edits.category && { category: edits.category }), source: "mail" };
}

/** "Cabinet dentaire du Parc <rdv@…>" → "Cabinet dentaire du Parc"; a bare address stays as is. */
export function senderName(from: string): string {
  const name = from.replace(/<[^>]*>/, "").trim().replace(/^"(.*)"$/, "$1");
  return name || from.trim();
}
