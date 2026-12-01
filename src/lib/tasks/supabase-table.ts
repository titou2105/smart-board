import { TaskSourceError } from "@/core/task-repository";
import type { Task, TaskSource, TaskStatus } from "@/core/task";
import type { TaskTable } from "./supabase-repository";

/**
 * The "tasks" table reached through Supabase's REST API with plain fetch (no supabase-js package:
 * four HTTP calls do not justify a dependency, same reasoning as Gmail in docs/decisions.md).
 * Server side only: the secret key bypasses the table's security rules.
 */

export interface SupabaseConfig {
  url: string;
  secretKey: string;
}

/** Reads SUPABASE_URL and SUPABASE_SECRET_KEY, with an error that says what to do when they are missing. */
export function readSupabaseConfig(env: Record<string, string | undefined>): SupabaseConfig {
  const url = env.SUPABASE_URL?.trim();
  const secretKey = env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secretKey) {
    throw new TaskSourceError(
      "DATA_PROVIDER=supabase demande SUPABASE_URL et SUPABASE_SECRET_KEY dans .env.local (voir docs/supabase.md).",
    );
  }
  // The public key would see an empty table (security rules), which looks like "all my tasks are gone".
  if (secretKey.startsWith("sb_publishable_")) {
    throw new TaskSourceError("SUPABASE_SECRET_KEY contient la clé publique : il faut la clé secrète (sb_secret_…).");
  }
  return { url: url.replace(/\/+$/, ""), secretKey };
}

/** A row as stored in Postgres (snake_case columns, see supabase/schema.sql). */
interface TaskRow {
  id: string;
  title: string;
  description: string;
  due_date: string;
  status: TaskStatus;
  source: TaskSource;
  category: string | null;
  created_at: string;
  updated_at: string;
}

export function toRow(task: Task): TaskRow {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    due_date: task.dueDate,
    status: task.status,
    source: task.source,
    category: task.category ?? null,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
  };
}

export function fromRow(row: TaskRow): Task {
  const task: Task = {
    id: row.id,
    title: row.title,
    description: row.description,
    dueDate: row.due_date,
    status: row.status,
    source: row.source,
    // Postgres answers "2026-11-15T10:00:00+00:00": back to the app's format ("…Z").
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
  if (row.category) task.category = row.category;
  return task;
}

export function createSupabaseTable(config: SupabaseConfig, fetchFn: typeof fetch = fetch): TaskTable {
  const endpoint = `${config.url}/rest/v1/tasks`;

  async function call(query: string, init: RequestInit = {}): Promise<Response> {
    const headers: Record<string, string> = {
      apikey: config.secretKey,
      "Content-Type": "application/json",
      Prefer: "return=minimal", // we already know what we wrote: no need to get it back
    };
    // Older "service_role" keys are JWTs (they start with "eyJ") and must also be sent as a Bearer token.
    if (config.secretKey.startsWith("eyJ")) headers.Authorization = `Bearer ${config.secretKey}`;

    let response: Response;
    try {
      response = await fetchFn(endpoint + query, { ...init, headers, cache: "no-store" });
    } catch {
      throw new TaskSourceError("Impossible de joindre Supabase : vérifie ta connexion et SUPABASE_URL.");
    }
    if (!response.ok) {
      const body = await response.text();
      const reason = extractMessage(body);
      throw new TaskSourceError(`Supabase a refusé la demande (erreur ${response.status}).`, reason ? [reason] : []);
    }
    return response;
  }

  const byId = (id: string) => `?id=eq.${encodeURIComponent(id)}`;

  return {
    async listAll() {
      const response = await call("?select=*&order=created_at.asc,id.asc");
      return ((await response.json()) as TaskRow[]).map(fromRow);
    },
    async insert(tasks) {
      if (tasks.length === 0) return;
      await call("", { method: "POST", body: JSON.stringify(tasks.map(toRow)) });
    },
    async replace(task) {
      const { id, ...fields } = toRow(task);
      await call(byId(id), { method: "PATCH", body: JSON.stringify(fields) });
    },
    async remove(id) {
      await call(byId(id), { method: "DELETE" });
    },
  };
}

/** Supabase errors are JSON like { "message": "…" }; keep only that sentence. */
function extractMessage(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { message?: unknown };
    return typeof parsed.message === "string" ? parsed.message : undefined;
  } catch {
    return body.trim().slice(0, 200) || undefined;
  }
}
