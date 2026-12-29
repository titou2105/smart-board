import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TaskSourceError, type TaskRepository } from "@/core/task-repository";
import { addTaskOnce, addTasks, deleteTask, emptyTaskFile, updateTask, validateTaskFile, type TaskFile } from "@/core/task-file";

/**
 * Reads and updates the tasks written by /tache in data/tasks.json (server side only).
 * A missing file simply means "no task yet"; an invalid file is an error worth showing.
 */
export function createFileRepository(path: string): TaskRepository {
  async function load(): Promise<TaskFile> {
    let text: string;
    try {
      text = await readFile(path, "utf-8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyTaskFile();
      throw new TaskSourceError(`Impossible de lire ${path}.`);
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new TaskSourceError(`${path} n'est pas un JSON valide.`);
    }
    const result = validateTaskFile(data);
    if (!result.ok) throw new TaskSourceError(`${path} est invalide.`, result.errors);
    return result.file;
  }

  async function save(file: TaskFile): Promise<void> {
    await mkdir(dirname(path), { recursive: true }); // the first /tache creates data/
    await writeFile(path, JSON.stringify(file, null, 2) + "\n", "utf-8");
  }

  return {
    async list() {
      return (await load()).tasks;
    },

    async update(id, changes) {
      // Same rules as /tache (npm run tasks:update): nothing is written if the change is invalid.
      const result = updateTask(await load(), id, changes, new Date());
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été modifiée.", result.errors);
      await save(result.file);
      return result.after;
    },

    async add(input) {
      // Same rules as /tache (npm run tasks:add): an incomplete task is never written.
      const result = addTasks(await load(), [input], new Date());
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été ajoutée.", result.errors);
      await save(result.file);
      return result.added[0];
    },

    async addOnce(id, input) {
      const result = addTaskOnce(await load(), id, input, new Date());
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été ajoutée.", result.errors);
      if (result.created) await save(result.file);
      return result.task;
    },

    async delete(id) {
      const result = deleteTask(await load(), id);
      if (!result.ok) throw new TaskSourceError("La tâche n'a pas été supprimée.", result.errors);
      await save(result.file);
    },
  };
}
