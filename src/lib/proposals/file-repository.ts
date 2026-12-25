import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  addProposals,
  emptyProposalFile,
  removeProposal,
  restoreProposal,
  sortProposals,
  validateProposalFile,
  type ProposalFile,
  type ProposalRepository,
} from "@/core/proposal";
import { TaskSourceError } from "@/core/task-repository";

/**
 * The proposals waiting in data/proposals.json (D30, server side only).
 * A missing file simply means "nothing to validate"; an invalid file is an error worth showing.
 */
export function createFileProposalRepository(path: string): ProposalRepository {
  async function load(): Promise<ProposalFile> {
    let text: string;
    try {
      text = await readFile(path, "utf-8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyProposalFile();
      throw new TaskSourceError(`Impossible de lire ${path}.`);
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new TaskSourceError(`${path} n'est pas un JSON valide.`);
    }
    const result = validateProposalFile(data);
    if (!result.ok) throw new TaskSourceError(`${path} est invalide.`, result.errors);
    return result.file;
  }

  return {
    async list() {
      return sortProposals((await load()).proposals);
    },
    async remove(id) {
      const result = removeProposal(await load(), id);
      if (!result.ok) throw new TaskSourceError("La proposition n'a pas été retirée.", result.errors);
      await saveProposalFile(path, result.file);
    },
    async restore(id) {
      const result = restoreProposal(await load(), id);
      if (!result.ok) throw new TaskSourceError("La proposition n'a pas été remise en attente.", result.errors);
      await saveProposalFile(path, result.file);
    },
    async add(proposals, scannedMailIds = []) {
      const { file, added, changed } = addProposals(await load(), proposals, scannedMailIds);
      if (!changed) return 0;
      // Checked again before writing: a broken proposal must never make the whole inbox unreadable.
      const checked = validateProposalFile(file);
      if (!checked.ok) throw new TaskSourceError("Les propositions n'ont pas été ajoutées.", checked.errors);
      await saveProposalFile(path, checked.file);
      return added;
    },
    async scannedMailIds() {
      return (await load()).scannedMailIds ?? [];
    },
  };
}

/** Writes the whole file (also used by `npm run proposals:seed`). */
export async function saveProposalFile(path: string, file: ProposalFile): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(file, null, 2) + "\n", "utf-8");
}
