import type { Task } from "./task";
import type { NewTaskInput, TaskChanges } from "./task-file";

/**
 * Where tasks are stored. The screens only know this interface; the implementation
 * (local file today, browser storage for the demo, Supabase at M3) is picked by DATA_PROVIDER.
 */
export interface TaskRepository {
  /** All tasks. Throws a TaskSourceError with a readable message if the source is broken. */
  list(): Promise<Task[]>;
  /** Changes one task and returns it updated. Throws a TaskSourceError if the change is refused. */
  update(id: string, changes: TaskChanges): Promise<Task>;
  /** Creates one task (id, status "todo" and timestamps are filled in). Throws a TaskSourceError if it is incomplete. */
  add(input: NewTaskInput): Promise<Task>;
  /**
   * Creates one task under the given id, or returns the one already there, untouched (US-17.1).
   * Asking twice, even at the same time, never creates two tasks.
   */
  addOnce(id: string, input: NewTaskInput): Promise<Task>;
  /** Removes one task for good (US-4.1). Throws a TaskSourceError if the id is unknown. */
  delete(id: string): Promise<void>;
}

/** An error whose message can be shown as-is to the user. */
export class TaskSourceError extends Error {
  constructor(message: string, readonly details: string[] = []) {
    super(message);
    this.name = "TaskSourceError";
  }
}

/** The tasks need a signed-in user and there is none (no session, or it expired): show the login page (US-5.2). */
export class AuthRequiredError extends TaskSourceError {
  constructor() {
    super("Connecte-toi pour voir tes tâches.");
    this.name = "AuthRequiredError";
  }
}
