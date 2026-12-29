import { AuthRequiredError, TaskSourceError } from "@/core/task-repository";
import type { Task, TaskSource, TaskStatus } from "@/core/task";
import type { TaskTable } from "./supabase-repository";

/**
 * The "tasks" table reached through Supabase's REST API with plain fetch (no supabase-js package:
 * four HTTP calls do not justify a dependency, same reasoning as Gmail in docs/decisions.md).
 *
 * Two ways in (US-5.2):
 * - "user" (the app): the publishable key plus the signed-in user's token. Postgres sees that user and its
 *   security rules (RLS) only let them reach their own rows. The app never uses the secret key.
 * - "owner" (the /tache scripts, which have no browser to sign in): the secret key, which bypasses RLS,
 *   so every call is pinned to one owner (SUPABASE_OWNER_ID) by hand.
 */

export type SupabaseAccess =
  | { kind: "owner"; secretKey: string; ownerId: string }
  | { kind: "user"; publishableKey: string; getAccessToken: () => Promise<string | undefined> };

export interface SupabaseConfig {
  url: string;
  access: SupabaseAccess;
}

type Env = Record<string, string | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** SUPABASE_URL without trailing slash, with an error that says what to do when it is missing. */
export function readSupabaseUrl(env: Env): string {
  const url = env.SUPABASE_URL?.trim();
  if (!url) throw new TaskSourceError("Supabase demande SUPABASE_URL dans .env.local (voir docs/supabase.md).");
  return url.replace(/\/+$/, "");
}

/** The scripts' access: SUPABASE_SECRET_KEY and SUPABASE_OWNER_ID (the account the tasks belong to). */
export function readSupabaseConfig(env: Env): SupabaseConfig {
  const url = readSupabaseUrl(env);
  const secretKey = env.SUPABASE_SECRET_KEY?.trim();
  const ownerId = env.SUPABASE_OWNER_ID?.trim();
  if (!secretKey) {
    throw new TaskSourceError("Supabase demande SUPABASE_SECRET_KEY dans .env.local (voir docs/supabase.md).");
  }
  // The public key would see an empty table (security rules), which looks like "all my tasks are gone".
  if (secretKey.startsWith("sb_publishable_")) {
    throw new TaskSourceError("SUPABASE_SECRET_KEY contient la clé publique : il faut la clé secrète (sb_secret_…).");
  }
  if (!ownerId || !UUID.test(ownerId)) {
    throw new TaskSourceError(
      "SUPABASE_OWNER_ID doit contenir l'identifiant (UUID) de ton compte Supabase (voir docs/supabase.md).",
    );
  }
  return { url, access: { kind: "owner", secretKey, ownerId } };
}

/** The app's access: SUPABASE_PUBLISHABLE_KEY plus the signed-in user's token, read at each call. */
export function readSupabaseUserConfig(env: Env, getAccessToken: () => Promise<string | undefined>): SupabaseConfig {
  const url = readSupabaseUrl(env);
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!publishableKey) {
    throw new TaskSourceError("La connexion demande SUPABASE_PUBLISHABLE_KEY dans .env.local (voir docs/supabase.md).");
  }
  // The secret key here would bypass the security rules: every visitor would see every task.
  if (publishableKey.startsWith("sb_secret_")) {
    throw new TaskSourceError("SUPABASE_PUBLISHABLE_KEY contient la clé secrète : il faut la clé publique (sb_publishable_…).");
  }
  return { url, access: { kind: "user", publishableKey, getAccessToken } };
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

/** What a table's code needs to talk to Supabase: one call, and the owner filter for the secret key. */
export interface SupabaseRest {
  /** Calls the table's REST endpoint; `prefer` replaces the default "return=minimal" (e.g. to get rows back). */
  call(query: string, init?: RequestInit, prefer?: string): Promise<Response>;
  /** "&user_id=eq.…" with the secret key (RLS bypassed), "" with a user's token (RLS already filters). */
  ownerFilter: string;
}

/**
 * The shared plumbing of every table (tasks, proposals, scanned_mails): who is asking, the call itself,
 * and the errors turned into messages (or back to the login page when the user's token is expired).
 */
export function createSupabaseRest(config: SupabaseConfig, table: string, fetchFn: typeof fetch = fetch): SupabaseRest {
  const endpoint = `${config.url}/rest/v1/${table}`;
  const { access } = config;

  /** Keys sent with every call: who is asking, so Postgres knows which rows they may reach. */
  async function authHeaders(): Promise<Record<string, string>> {
    if (access.kind === "user") {
      const token = await access.getAccessToken();
      if (!token) throw new AuthRequiredError();
      return { apikey: access.publishableKey, Authorization: `Bearer ${token}` };
    }
    // Older "service_role" keys are JWTs (they start with "eyJ") and must also be sent as a Bearer token.
    return access.secretKey.startsWith("eyJ")
      ? { apikey: access.secretKey, Authorization: `Bearer ${access.secretKey}` }
      : { apikey: access.secretKey };
  }

  // By default, we already know what we wrote: no need to get it back.
  async function call(query: string, init: RequestInit = {}, prefer = "return=minimal"): Promise<Response> {
    const headers: Record<string, string> = {
      ...(await authHeaders()),
      "Content-Type": "application/json",
      Prefer: prefer,
    };

    let response: Response;
    try {
      response = await fetchFn(endpoint + query, { ...init, headers, cache: "no-store" });
    } catch {
      throw new TaskSourceError("Impossible de joindre Supabase : vérifie ta connexion et SUPABASE_URL.");
    }
    if (!response.ok) {
      // The user's token is expired or forged: back to the login page rather than an error message.
      if (response.status === 401 && access.kind === "user") throw new AuthRequiredError();
      const body = await response.text();
      const reason = extractMessage(body);
      throw new TaskSourceError(`Supabase a refusé la demande (erreur ${response.status}).`, reason ? [reason] : []);
    }
    return response;
  }

  // With the secret key, RLS is bypassed: every call is pinned to the owner by hand.
  // With a user's token, RLS already keeps them to their own rows.
  const ownerFilter = access.kind === "owner" ? `&user_id=eq.${encodeURIComponent(access.ownerId)}` : "";
  return { call, ownerFilter };
}

export function createSupabaseTable(config: SupabaseConfig, fetchFn: typeof fetch = fetch): TaskTable {
  const { access } = config;
  const { call, ownerFilter } = createSupabaseRest(config, "tasks", fetchFn);
  const byId = (id: string) => `?id=eq.${encodeURIComponent(id)}${ownerFilter}`;
  // A user's new rows get their id from the column default (auth.uid()); the owner's are set explicitly.
  const toInsertedRow = (task: Task) => (access.kind === "owner" ? { ...toRow(task), user_id: access.ownerId } : toRow(task));

  return {
    async listAll() {
      const response = await call(`?select=*&order=created_at.asc,id.asc${ownerFilter}`);
      return ((await response.json()) as TaskRow[]).map(fromRow);
    },
    async insert(tasks) {
      if (tasks.length === 0) return;
      await call("", { method: "POST", body: JSON.stringify(tasks.map(toInsertedRow)) });
    },
    async insertIfAbsent(task) {
      // Same as the proposals: the primary key (user_id, id) makes Postgres skip a row already there; only a new one comes back.
      const response = await call(
        "?on_conflict=user_id,id&select=id",
        { method: "POST", body: JSON.stringify([toInsertedRow(task)]) },
        "resolution=ignore-duplicates,return=representation",
      );
      return ((await response.json()) as unknown[]).length > 0;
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
