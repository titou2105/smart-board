/**
 * Accepting a proposal without ever adding its task twice (US-17.1).
 * Pure TypeScript (no Node or React import), so the mobile app can reuse it.
 */
import { proposalToTask, type ProposalRepository } from "./proposal";
import type { Task, TaskCategory, TaskDraft } from "./task";
import type { TaskRepository } from "./task-repository";

/** The task of a proposal always has the same id: that is how a second acceptance finds the first one. */
export function taskIdForProposal(proposalId: string): string {
  return `t-${proposalId}`;
}

/** `removeError`: the task is saved, but its proposal could not be taken out of the inbox. */
export interface AcceptedProposal {
  task: Task;
  removeError?: unknown;
}

/**
 * Adds the task, then removes the proposal. The two steps cannot be done as one, so each can be run again safely:
 * - accepted twice (two tabs, even at the same time): the second one gets the task already added;
 * - stopped halfway (task added, proposal still waiting): accepting again only removes the proposal.
 * In both cases the task already there is kept as it is: it may have been changed or finished since.
 * Returns null when there is nothing to accept (unknown or rejected proposal, incomplete task).
 */
export async function acceptProposalOnce(
  tasks: TaskRepository,
  proposals: ProposalRepository,
  id: string,
  edits: TaskDraft & { category?: TaskCategory } = {},
): Promise<AcceptedProposal | null> {
  const taskId = taskIdForProposal(id);
  const proposal = (await proposals.list()).find((candidate) => candidate.id === id);
  if (!proposal) {
    // No longer waiting: accepted from another tab if its task is there, otherwise rejected.
    const task = (await tasks.list()).find((candidate) => candidate.id === taskId);
    return task ? { task } : null;
  }

  const input = proposalToTask(proposal, edits);
  if (!input) return null;
  const task = await tasks.addOnce(taskId, input);
  try {
    await proposals.remove(id);
  } catch (removeError) {
    return { task, removeError };
  }
  return { task };
}
