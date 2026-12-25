/**
 * Adds tasks validated by Thomas. Used by the /tache skill.
 * Reads a JSON array (or a single object) of tasks from standard input:
 *   [{ "title": "...", "description": "...", "dueDate": "YYYY-MM-DD", "category": "perso" }]
 * The description is optional (US-19.6): leave it out when there is none.
 * The id, status, source and timestamps are filled by the code (src/core/task-file.ts).
 * Writes where DATA_PROVIDER points (.env.local): Supabase if "supabase", otherwise data/tasks.json.
 * Run: npm run --silent tasks:add < tasks.json   (TASKS_FILE=... to target another file, e.g. in tests)
 */
import { existsSync } from "node:fs";
import { findMissingFields } from "../src/core/task";
import { TaskSourceError } from "../src/core/task-repository";
import type { NewTaskInput } from "../src/core/task-file";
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
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readStdin());
  } catch (error) {
    fail(`Entrée JSON illisible : ${(error as Error).message}`);
  }
  const inputs = (Array.isArray(parsed) ? parsed : [parsed]) as NewTaskInput[];

  // All tasks are checked before the first write: an incomplete one means nothing is added.
  const errors = inputs.flatMap((input, index) =>
    findMissingFields(input ?? {}).map((field) => `nouvelle tâche n°${index + 1} : « ${field} » manquant ou invalide.`),
  );
  if (errors.length > 0) fail("Rien n'a été ajouté :", errors);

  const provider = scriptStorageProvider(process.env);
  const where = storageLabel(provider, process.env);
  const repository = createStorageRepository(provider, process.env);
  try {
    const added = [];
    for (const input of inputs) added.push(await repository.add(input));
    const total = (await repository.list()).length;
    console.log(`✅ ${added.length} tâche(s) ajoutée(s) dans ${where} (${total} au total) :`);
    for (const task of added) console.log(`  - ${task.id} · ${task.dueDate} · ${task.title}`);
  } catch (error) {
    if (error instanceof TaskSourceError) fail(`${where} : ${error.message}`, error.details);
    throw error;
  }
}

main();
