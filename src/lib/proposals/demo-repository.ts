import { sortProposals, type ProposalRepository, type TaskProposal } from "@/core/proposal";
import { TaskSourceError } from "@/core/task-repository";
import type { DemoCookieJar } from "@/lib/tasks/demo-repository";

/**
 * Online demo inbox (DATA_PROVIDER=mock): the sample proposals are rebuilt on each visit, so the cookie only
 * keeps the ids the visitor has already accepted or rejected ("mail-m01,mail-m04"). Same legal basis as the demo tasks
 * cookie: first-party, strictly needed for the demo the visitor uses, never for tracking.
 */
export const DEMO_INBOX_COOKIE = "smart-board-demo-inbox";

const ID = /^[\w-]{1,40}$/;
const MAX_HANDLED = 50;

/** Reads the cookie back. Anything unexpected (edited by hand, damaged) is ignored: the inbox starts over. */
export function decodeHandledIds(value: string | undefined): Set<string> {
  if (!value) return new Set();
  const ids = value.split(",");
  if (ids.length > MAX_HANDLED || !ids.every((id) => ID.test(id))) return new Set();
  return new Set(ids);
}

export function encodeHandledIds(ids: Set<string>): string {
  return [...ids].join(",");
}

export function createDemoProposalRepository(jar: DemoCookieJar, samples: () => Promise<TaskProposal[]>): ProposalRepository {
  async function pending(): Promise<{ proposals: TaskProposal[]; handled: Set<string> }> {
    const handled = decodeHandledIds(await jar.read());
    const proposals = (await samples()).filter((proposal) => !handled.has(proposal.id));
    return { proposals, handled };
  }

  return {
    async list() {
      return sortProposals((await pending()).proposals);
    },
    async remove(id) {
      const { proposals, handled } = await pending();
      if (!proposals.some((proposal) => proposal.id === id)) {
        throw new TaskSourceError("La proposition n'a pas été retirée.", [`Aucune proposition avec l'id « ${id} ».`]);
      }
      handled.add(id);
      await jar.write(encodeHandledIds(handled));
    },
    async restore(id) {
      const { handled } = await pending();
      if (!handled.delete(id)) {
        throw new TaskSourceError("La proposition n'a pas été remise en attente.", [`Aucune proposition récente avec l'id « ${id} ».`]);
      }
      await jar.write(encodeHandledIds(handled));
    },
    async add() {
      // The demo inbox is the sample detector's answer, rebuilt on each visit: there is nothing to scan.
      throw new TaskSourceError("La démo ne relève pas de mails.");
    },
    async scannedMailIds() {
      return [];
    },
  };
}
