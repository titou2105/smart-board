import {
  CURRENT_PROPOSAL_SCHEMA_VERSION,
  MAX_HANDLED_IDS,
  sortProposals,
  validateProposalFile,
  type ProposalRepository,
  type TaskProposal,
} from "@/core/proposal";
import { TaskSourceError } from "@/core/task-repository";
import { createSupabaseRest, type SupabaseConfig } from "@/lib/tasks/supabase-table";

/**
 * The proposals kept in Supabase (US-7.5), so the inbox works online, on the phone.
 * Two tables (supabase/migrations/004-proposals.sql), each row belonging to one account (RLS):
 * - proposals: an accepted or rejected proposal is marked (handled_at), not deleted, so a new scan skips it;
 * - scanned_mails: the emails already analysed (US-7.3).
 * The database ignores duplicates itself, so two scans at the same time never add a proposal twice.
 */

/** A row as stored in Postgres (snake_case columns). */
interface ProposalRow {
  id: string;
  title: string;
  description: string;
  due_date: string;
  origin_from: string;
  origin_subject: string;
  origin_url: string;
  origin_received_at: string;
  proposed_at: string;
}

const COLUMNS = "id,title,description,due_date,origin_from,origin_subject,origin_url,origin_received_at,proposed_at";

export function toProposalRow(proposal: TaskProposal): ProposalRow {
  return {
    id: proposal.id,
    title: proposal.title,
    description: proposal.description,
    due_date: proposal.dueDate,
    origin_from: proposal.origin.from,
    origin_subject: proposal.origin.subject,
    origin_url: proposal.origin.url,
    origin_received_at: proposal.origin.receivedAt,
    proposed_at: proposal.proposedAt,
  };
}

export function fromProposalRow(row: ProposalRow): TaskProposal {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    dueDate: row.due_date,
    origin: {
      from: row.origin_from,
      subject: row.origin_subject,
      url: row.origin_url,
      // Postgres answers "2026-12-14T08:00:00+00:00": back to the app's format ("…Z").
      receivedAt: new Date(row.origin_received_at).toISOString(),
    },
    proposedAt: new Date(row.proposed_at).toISOString(),
  };
}

export function createSupabaseProposalRepository(config: SupabaseConfig, fetchFn: typeof fetch = fetch): ProposalRepository {
  const proposals = createSupabaseRest(config, "proposals", fetchFn);
  const scanned = createSupabaseRest(config, "scanned_mails", fetchFn);
  // With the secret key (no signed-in user), new rows are stamped with the owner by hand; otherwise auth.uid() does it.
  const owner = config.access.kind === "owner" ? { user_id: config.access.ownerId } : {};
  // Rows already there (same account, same id) are skipped, and only the new ones come back.
  const insertNew = "resolution=ignore-duplicates,return=representation";

  /** Same checks as the local file: a broken proposal is an error worth showing, never a silent gap. */
  function checked(list: TaskProposal[], message: string): TaskProposal[] {
    const result = validateProposalFile({ schemaVersion: CURRENT_PROPOSAL_SCHEMA_VERSION, proposals: list });
    if (!result.ok) throw new TaskSourceError(message, result.errors);
    return result.file.proposals;
  }

  return {
    async list() {
      const response = await proposals.call(`?select=${COLUMNS}&handled_at=is.null${proposals.ownerFilter}`);
      const rows = (await response.json()) as ProposalRow[];
      return sortProposals(checked(rows.map(fromProposalRow), "Les propositions reçues de Supabase sont invalides."));
    },

    async remove(id) {
      // Only a proposal still waiting can be handled: a second click (or another tab) finds nothing.
      const response = await proposals.call(
        `?id=eq.${encodeURIComponent(id)}&handled_at=is.null${proposals.ownerFilter}&select=id`,
        { method: "PATCH", body: JSON.stringify({ handled_at: new Date().toISOString() }) },
        "return=representation",
      );
      if (((await response.json()) as unknown[]).length === 0) {
        throw new TaskSourceError("La proposition n'a pas été retirée.", [`Aucune proposition avec l'id « ${id} ».`]);
      }
    },

    async restore(id) {
      const response = await proposals.call(
        `?id=eq.${encodeURIComponent(id)}&handled_at=not.is.null${proposals.ownerFilter}&select=id`,
        { method: "PATCH", body: JSON.stringify({ handled_at: null }) },
        "return=representation",
      );
      if (((await response.json()) as unknown[]).length === 0) {
        throw new TaskSourceError("La proposition n'a pas été remise en attente.", [`Aucune proposition récente avec l'id « ${id} ».`]);
      }
    },

    async add(list, scannedMailIds = []) {
      let added = 0;
      if (list.length > 0) {
        const rows = checked(list, "Les propositions n'ont pas été ajoutées.").map((p) => ({ ...toProposalRow(p), ...owner }));
        const response = await proposals.call(
          "?on_conflict=user_id,id&select=id",
          { method: "POST", body: JSON.stringify(rows) },
          insertNew,
        );
        added = ((await response.json()) as unknown[]).length;
      }
      // Marked as analysed only once the proposals are saved: if that failed, the next scan tries these emails again.
      const mailIds = [...new Set(scannedMailIds)];
      if (mailIds.length > 0) {
        await scanned.call(
          "?on_conflict=user_id,mail_id",
          { method: "POST", body: JSON.stringify(mailIds.map((mail_id) => ({ mail_id, ...owner }))) },
          "resolution=ignore-duplicates,return=minimal",
        );
      }
      return added;
    },

    async scannedMailIds() {
      // The most recent ones, as the local file keeps: far more than the 20 emails read at each scan.
      const response = await scanned.call(`?select=mail_id&order=scanned_at.desc&limit=${MAX_HANDLED_IDS}${scanned.ownerFilter}`);
      return ((await response.json()) as { mail_id: string }[]).map((row) => row.mail_id);
    },
  };
}
