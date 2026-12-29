import { TaskSourceError, type TaskRepository } from "@/core/task-repository";
import { addTaskOnce, addTasks, deleteTask, updateTask, validateTaskFile, CURRENT_SCHEMA_VERSION, type TaskFile } from "@/core/task-file";
import type { Task } from "@/core/task";

/**
 * The few operations the repository needs on the "tasks" table.
 * Kept apart from the HTTP calls so the rules can be tested with an in-memory table.
 */
export interface TaskTable {
  listAll(): Promise<Task[]>;
  insert(tasks: Task[]): Promise<void>;
  /** Inserts the task unless its id is taken (the database decides, so two requests at once are safe). False if it was. */
  insertIfAbsent(task: Task): Promise<boolean>;
  replace(task: Task): Promise<void>;
  remove(id: string): Promise<void>;
}

/**
 * Tasks stored in Supabase (US-5.1). Same rules as the local file:
 * the whole list is loaded, the shared functions of src/core/task-file.ts decide (validation, ids),
 * and only the changed row is written.
 */
export function createSupabaseRepository(table: TaskTable): TaskRepository {
  async function load(): Promise<TaskFile> {
    const result = validateTaskFile({ schemaVersion: CURRENT_SCHEMA_VERSION, tasks: await table.listAll() });
    if (!result.ok) throw new TaskSourceError("Les tâches reçues de Supabase sont invalides.", result.errors);
    return result.file;
  }

  return {
    async list() {
      return (await load()).tasks;
    },

    async update(id, changes) {
      const result = updateTask(await load(), id, changes, new Date());
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été modifiée.", result.errors);
      await table.replace(result.after);
      return result.after;
    },

    async add(input) {
      const result = addTasks(await load(), [input], new Date());
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été ajoutée.", result.errors);
      await table.insert(result.added);
      return result.added[0];
    },

    async addOnce(id, input) {
      const result = addTaskOnce(await load(), id, input, new Date());
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été ajoutée.", result.errors);
      if (!result.created || (await table.insertIfAbsent(result.task))) return result.task;
      // Another tab added it since we read the list: that one is kept.
      const winner = (await load()).tasks.find((task) => task.id === id);
      if (!winner) throw new TaskSourceError("La tâche n'a pas été ajoutée.", [`La tâche « ${id} » vient d'être supprimée.`]);
      return winner;
    },

    async delete(id) {
      const result = deleteTask(await load(), id);
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été supprimée.", result.errors);
      await table.remove(id);
    },
  };
}
