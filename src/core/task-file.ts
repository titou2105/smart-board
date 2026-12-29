/**
 * Format of data/tasks.json, shared by Claude Code (/tache) and the app.
 * Pure TypeScript (no Node or React import), so it also runs on mobile.
 */
import {
  REQUIRED_FIELDS,
  TASK_SOURCES,
  TASK_STATUSES,
  findMissingFields,
  isIsoDate,
  type Task,
  type TaskSource,
} from "./task";

/** Bump this number when the format changes in a way old files must be migrated. */
export const CURRENT_SCHEMA_VERSION = 1;

export interface TaskFile {
  schemaVersion: number;
  tasks: Task[];
}

export type TaskFileResult = { ok: true; file: TaskFile } | { ok: false; errors: string[] };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): boolean {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

/** Lists what is wrong with one task, prefixed by its position so the error is easy to find. */
function validateTask(raw: unknown, index: number, seenIds: Set<string>): string[] {
  const where = `tâche n°${index + 1}`;
  if (!isObject(raw)) return [`${where} : ce n'est pas un objet.`];

  const errors: string[] = [];
  const id = raw.id;
  if (typeof id !== "string" || !id.trim()) errors.push(`${where} : « id » manquant.`);
  else if (seenIds.has(id)) errors.push(`${where} : l'id « ${id} » existe déjà.`);
  else seenIds.add(id);

  const label = typeof id === "string" ? `${where} (${id})` : where;
  for (const field of REQUIRED_FIELDS) {
    const value = raw[field];
    if (typeof value !== "string" || !value.trim()) errors.push(`${label} : « ${field} » est obligatoire.`);
  }
  if (typeof raw.description !== "string") errors.push(`${label} : « description » doit être un texte (vide si besoin).`);
  if (typeof raw.dueDate === "string" && raw.dueDate.trim() && !isIsoDate(raw.dueDate)) {
    errors.push(`${label} : « dueDate » doit être une date AAAA-MM-JJ (reçu « ${raw.dueDate} »).`);
  }
  if (!TASK_STATUSES.includes(raw.status as never)) {
    errors.push(`${label} : « status » doit valoir ${TASK_STATUSES.join(", ")}.`);
  }
  if (!TASK_SOURCES.includes(raw.source as never)) {
    errors.push(`${label} : « source » doit valoir ${TASK_SOURCES.join(", ")}.`);
  }
  for (const field of ["createdAt", "updatedAt"]) {
    if (!isTimestamp(raw[field])) errors.push(`${label} : « ${field} » doit être une date ISO.`);
  }
  if (raw.category !== undefined && typeof raw.category !== "string") {
    errors.push(`${label} : « category » doit être un texte.`);
  }
  return errors;
}

/**
 * Checks parsed JSON against the task file format.
 * Unknown fields are kept as-is: this is what lets us add optional fields later
 * without breaking existing files.
 */
export function validateTaskFile(data: unknown): TaskFileResult {
  if (!isObject(data)) return { ok: false, errors: ["Le fichier doit contenir un objet JSON."] };
  if (data.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    return { ok: false, errors: [`« schemaVersion » doit valoir ${CURRENT_SCHEMA_VERSION} (reçu ${String(data.schemaVersion)}).`] };
  }
  if (!Array.isArray(data.tasks)) return { ok: false, errors: ["« tasks » doit être une liste."] };

  const seenIds = new Set<string>();
  const errors = data.tasks.flatMap((task, index) => validateTask(task, index, seenIds));
  return errors.length > 0 ? { ok: false, errors } : { ok: true, file: data as unknown as TaskFile };
}

export function emptyTaskFile(): TaskFile {
  return { schemaVersion: CURRENT_SCHEMA_VERSION, tasks: [] };
}

/** What Claude Code (or a form) provides: the mechanical fields are filled by addTasks. */
export interface NewTaskInput {
  title: string;
  /** Optional (US-19.6): saved as "" when absent. */
  description?: string;
  dueDate: string;
  category?: string;
  source?: TaskSource;
}

export type AddTasksResult = { ok: true; file: TaskFile; added: Task[] } | { ok: false; errors: string[] };

/** Ids look like t-20261115-1: the creation day plus a counter, readable and unique. */
function nextId(existingIds: Set<string>, day: string): string {
  const prefix = `t-${day.replaceAll("-", "")}-`;
  let counter = 1;
  while (existingIds.has(prefix + counter)) counter++;
  return prefix + counter;
}

function buildTask(id: string, input: NewTaskInput, timestamp: string): Task {
  const task: Task = {
    id,
    title: input.title.trim(),
    description: input.description?.trim() ?? "",
    dueDate: input.dueDate.trim(),
    status: "todo",
    source: input.source ?? "claude-code",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  if (input.category?.trim()) task.category = input.category.trim();
  return task;
}

/**
 * Adds new tasks to a file, without mutating it.
 * The code handles the mechanical part (id, status, timestamps); the caller only
 * brings what the user said. Nothing is added if a single task is incomplete.
 */
export function addTasks(file: TaskFile, inputs: NewTaskInput[], now: Date): AddTasksResult {
  const errors = inputs.flatMap((input, index) =>
    findMissingFields(input).map((field) => `nouvelle tâche n°${index + 1} : « ${field} » manquant ou invalide.`),
  );
  if (errors.length > 0) return { ok: false, errors };

  const timestamp = now.toISOString();
  const day = timestamp.slice(0, 10);
  const existingIds = new Set(file.tasks.map((task) => task.id));

  const added: Task[] = inputs.map((input) => {
    const id = nextId(existingIds, day);
    existingIds.add(id);
    return buildTask(id, input, timestamp);
  });

  // Final safety net: the whole file must still be valid after the addition.
  const result = validateTaskFile({ ...file, tasks: [...file.tasks, ...added] });
  return result.ok ? { ok: true, file: result.file, added } : result;
}

export type AddTaskOnceResult = { ok: true; file: TaskFile; task: Task; created: boolean } | { ok: false; errors: string[] };

/**
 * Adds one task under an id chosen by the caller, without mutating the file (US-17.1).
 * If that id is already there, the task is left exactly as it is: the same request made twice adds one task.
 */
export function addTaskOnce(file: TaskFile, id: string, input: NewTaskInput, now: Date): AddTaskOnceResult {
  const existing = file.tasks.find((task) => task.id === id);
  if (existing) return { ok: true, file, task: existing, created: false };

  const missing = findMissingFields(input);
  if (missing.length > 0) return { ok: false, errors: missing.map((field) => `nouvelle tâche : « ${field} » manquant ou invalide.`) };

  const task = buildTask(id, input, now.toISOString());
  const result = validateTaskFile({ ...file, tasks: [...file.tasks, task] });
  return result.ok ? { ok: true, file: result.file, task, created: true } : result;
}

/** Fields that can be changed on an existing task (id, source and creation date never change). An empty category removes it (US-19.3). */
export type TaskChanges = Partial<Pick<Task, "title" | "description" | "dueDate" | "status" | "category">>;

export type UpdateTaskResult = { ok: true; file: TaskFile; before: Task; after: Task } | { ok: false; errors: string[] };

/**
 * Applies changes to one task, without mutating the file.
 * The whole file is validated again: an invalid change (e.g. "lundi" as a date) changes nothing.
 */
export function updateTask(file: TaskFile, id: string, changes: TaskChanges, now: Date): UpdateTaskResult {
  const index = file.tasks.findIndex((task) => task.id === id);
  if (index === -1) return { ok: false, errors: [`Aucune tâche avec l'id « ${id} ».`] };
  if (Object.keys(changes).length === 0) return { ok: false, errors: ["Aucun changement demandé."] };

  const before = file.tasks[index];
  const after: Task = { ...before, ...changes, updatedAt: now.toISOString() };
  // A blank description is saved as "", like when adding (US-19.6).
  if (typeof after.description === "string") after.description = after.description.trim();
  // Not a text (JSON from a script): left as is, validation below refuses it with a clear message.
  if (typeof after.category === "string" && !after.category.trim()) delete after.category; // "no category" is an absent field, not an empty text
  const tasks = file.tasks.map((task, i) => (i === index ? after : task));

  const result = validateTaskFile({ ...file, tasks });
  return result.ok ? { ok: true, file: result.file, before, after } : result;
}

export type DeleteTaskResult = { ok: true; file: TaskFile; deleted: Task } | { ok: false; errors: string[] };

/**
 * Removes one task for good, without mutating the file (US-4.1).
 * The screen asks for a confirmation first: there is no undo.
 */
export function deleteTask(file: TaskFile, id: string): DeleteTaskResult {
  const deleted = file.tasks.find((task) => task.id === id);
  if (!deleted) return { ok: false, errors: [`Aucune tâche avec l'id « ${id} ».`] };
  return { ok: true, file: { ...file, tasks: file.tasks.filter((task) => task.id !== id) }, deleted };
}
