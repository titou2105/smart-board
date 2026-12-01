/**
 * Applies a change validated by Thomas to one task. Used by the /tache skill.
 * Reads from standard input: { "id": "t-20261114-1", "changes": { "status": "done" } }
 * Allowed changes: title, description, dueDate (YYYY-MM-DD), status (todo | in_progress | done), category.
 * Writes where DATA_PROVIDER points (.env.local): Supabase if "supabase", otherwise data/tasks.json.
 * Run: npm run --silent tasks:update < change.json   (TASKS_FILE=... to target another file, e.g. in tests)
 */
import { existsSync } from "node:fs";
import { TaskSourceError } from "../src/core/task-repository";
import type { TaskChanges } from "../src/core/task-file";
import { createStorageRepository, scriptStorageProvider, storageLabel } from "../src/lib/tasks/storage";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function fail(message: string, details: string[] = []): never {
  console.error(`❌ ${message}`);
  for (const detail of details) console.error(`  - ${detail}`);
  process.exit(1);
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf-8");
}

async function main() {
  let input: { id?: string; changes?: TaskChanges };
  try {
    input = JSON.parse(await readStdin());
  } catch (error) {
    fail(`Entrée JSON illisible : ${(error as Error).message}`);
  }
  if (!input.id || !input.changes) fail('Entrée attendue : { "id": "…", "changes": { … } }');
  const { id, changes } = input;

  const provider = scriptStorageProvider(process.env);
  const where = storageLabel(provider, process.env);
  const repository = createStorageRepository(provider, process.env);
  try {
    const before = (await repository.list()).find((task) => task.id === id);
    if (!before) fail(`${where} : aucune tâche avec l'id « ${id} », rien n'a été modifié.`);
    const after = await repository.update(id, changes);
    console.log(`✅ Tâche ${after.id} · ${after.title} mise à jour dans ${where} :`);
    for (const key of Object.keys(changes) as (keyof TaskChanges)[]) {
      console.log(`  - ${key} : ${String(before[key] ?? "—")} → ${String(after[key] ?? "—")}`);
    }
  } catch (error) {
    if (error instanceof TaskSourceError) fail(`${where} : ${error.message}`, error.details);
    throw error;
  }
}

main();
