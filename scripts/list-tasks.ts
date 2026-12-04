/**
 * Prints all tasks as JSON, from where DATA_PROVIDER points (.env.local): Supabase or data/tasks.json.
 * Used by the /tache skill to spot duplicates and find the task to update.
 * Run: npm run --silent tasks:list
 */
import { existsSync } from "node:fs";
import { TaskSourceError } from "../src/core/task-repository";
import { createStorageRepository, scriptStorageProvider, storageLabel } from "../src/lib/tasks/storage";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const provider = scriptStorageProvider(process.env);
  try {
    const tasks = await createStorageRepository(provider, process.env).list();
    console.log(JSON.stringify(tasks, null, 2));
  } catch (error) {
    if (error instanceof TaskSourceError) {
      console.error(`❌ ${storageLabel(provider, process.env)} : ${error.message}`);
      for (const detail of error.details) console.error(`  - ${detail}`);
      process.exit(1);
    }
    throw error;
  }
}

main();
