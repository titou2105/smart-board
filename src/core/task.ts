/**
 * Business model of a task.
 * Pure TypeScript, no React or Next.js import: this folder will be reused as-is
 * by the future mobile app (Expo).
 */

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Where the task came from. "mail": proposed from an email, then accepted (US-7.1). */
export const TASK_SOURCES = ["claude-code", "manual", "mail"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

export interface Task {
  id: string;
  title: string;
  /** Optional since US-19.6 (D36): "" when there is none, never absent. */
  description: string;
  /** ISO date (YYYY-MM-DD). */
  dueDate: string;
  status: TaskStatus;
  source: TaskSource;
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
  /** Optional free label, e.g. "perso" or "pro". Optional fields can be added later without breaking old tasks. */
  category?: string;
}

/** Categories offered by the add form and the list filters. Other labels written by /tache stay allowed. */
export const TASK_CATEGORIES = ["perso", "pro"] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export function isTaskCategory(value: string): value is TaskCategory {
  return (TASK_CATEGORIES as readonly string[]).includes(value);
}

/** A task being built by the assistant: every field may still be missing. */
export type TaskDraft = Partial<Pick<Task, "title" | "description" | "dueDate">>;

/** Text fields of a card, in the order they are shown. The assistant may fill any of them. */
export const CARD_FIELDS = ["title", "description", "dueDate"] as const;
export type CardField = (typeof CARD_FIELDS)[number];

/** Fields the assistant must collect before a task can be created. The description is optional (D36). */
export const REQUIRED_FIELDS = ["title", "dueDate"] as const satisfies readonly CardField[];
export type RequiredField = (typeof REQUIRED_FIELDS)[number];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date in YYYY-MM-DD format (rejects 2026-02-30). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Returns the required fields that are still empty or invalid, in the order they should be asked. */
export function findMissingFields(draft: TaskDraft): RequiredField[] {
  return REQUIRED_FIELDS.filter((field) => {
    const value = draft[field]?.trim();
    if (!value) return true;
    // A date that is not a real YYYY-MM-DD date counts as missing: the assistant must ask again.
    if (field === "dueDate") return !isIsoDate(value);
    return false;
  });
}

export function isDraftComplete(draft: TaskDraft): boolean {
  return findMissingFields(draft).length === 0;
}
