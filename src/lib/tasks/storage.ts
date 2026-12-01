import type { TaskRepository } from "@/core/task-repository";
import { createFileRepository } from "./file-repository";
import { createSupabaseRepository } from "./supabase-repository";
import { createSupabaseTable, readSupabaseConfig } from "./supabase-table";

/**
 * Where Thomas's real tasks live: the local file (M1-M2) or Supabase (US-5.1).
 * No Next.js import here, so the /tache scripts (tsx) use exactly the same choice as the app.
 */
export type StorageProvider = "file" | "supabase";

type Env = Record<string, string | undefined>;

export function createStorageRepository(provider: StorageProvider, env: Env): TaskRepository {
  if (provider === "supabase") return createSupabaseRepository(createSupabaseTable(readSupabaseConfig(env)));
  return createFileRepository(env.TASKS_FILE ?? "data/tasks.json");
}

/**
 * The storage used by the /tache scripts: Supabase when DATA_PROVIDER=supabase, otherwise the local file.
 * The scripts never write into the demo (mock): it only lives in each visitor's browser.
 */
export function scriptStorageProvider(env: Env): StorageProvider {
  return env.DATA_PROVIDER === "supabase" ? "supabase" : "file";
}

/** Human label for the scripts' messages, e.g. "Supabase" or "data/tasks.json". */
export function storageLabel(provider: StorageProvider, env: Env): string {
  return provider === "supabase" ? "Supabase" : (env.TASKS_FILE ?? "data/tasks.json");
}
