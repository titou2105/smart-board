/**
 * Copies the tasks of data/tasks.json into Supabase, once, when switching to the cloud (US-5.1).
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local (see docs/supabase.md); DATA_PROVIDER does not matter.
 * Running it again is safe: tasks already in Supabase (same id) are skipped, never overwritten.
 * The local file is left as it is (a backup). Run: npm run tasks:import
 */
import { existsSync } from "node:fs";
import { TaskSourceError } from "../src/core/task-repository";
import { createFileRepository } from "../src/lib/tasks/file-repository";
import { createSupabaseTable, readSupabaseConfig } from "../src/lib/tasks/supabase-table";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const path = process.env.TASKS_FILE ?? "data/tasks.json";

async function main() {
  try {
    const local = await createFileRepository(path).list();
    if (local.length === 0) {
      console.log(`ℹ️ Aucune tâche dans ${path} : rien à importer.`);
      return;
    }
    const table = createSupabaseTable(readSupabaseConfig(process.env));
    const remoteIds = new Set((await table.listAll()).map((task) => task.id));
    const missing = local.filter((task) => !remoteIds.has(task.id));

    await table.insert(missing);
    console.log(`✅ ${missing.length} tâche(s) importée(s) dans Supabase, ${local.length - missing.length} déjà présente(s).`);
    for (const task of missing) console.log(`  - ${task.id} · ${task.dueDate} · ${task.title}`);
    console.log(`Ton fichier ${path} n'a pas bougé : garde-le comme sauvegarde.`);
  } catch (error) {
    if (error instanceof TaskSourceError) {
      console.error(`❌ ${error.message}`);
      for (const detail of error.details) console.error(`  - ${detail}`);
      process.exit(1);
    }
    throw error;
  }
}

main();
