import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AssistantUsageCounter } from "@/core/assistant-limit";
import { createSupabaseRest, readSupabaseUserConfig, type SupabaseConfig } from "@/lib/tasks/supabase-table";
import { readAccessToken } from "@/lib/auth";
import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";

/**
 * Where the daily count of the paid assistant is kept (US-6.3):
 * - online (DATA_PROVIDER=supabase): in Supabase, per account (supabase/migrations/003-assistant-usage.sql);
 * - on the computer: in data/assistant-usage.json (ASSISTANT_USAGE_FILE for another path).
 */

/** What the local file holds: the day and the calls made that day. */
interface DailyCount {
  day: string;
  calls: number;
}

/** The count kept in a local file. Fine for one person on one computer; not meant for several servers. */
export function createFileUsageCounter(file: string, day: () => string = () => todayIn(APP_TIME_ZONE)): AssistantUsageCounter {
  async function read(): Promise<DailyCount> {
    try {
      const saved = JSON.parse(await readFile(file, "utf8")) as Partial<DailyCount>;
      if (typeof saved.day === "string" && Number.isInteger(saved.calls)) return saved as DailyCount;
    } catch {
      // No file yet (or a damaged one): start from zero, it is only a counter.
    }
    return { day: "", calls: 0 };
  }

  return {
    async take(max) {
      const today = day();
      const saved = await read();
      const calls = saved.day === today ? saved.calls : 0;
      if (calls >= max) return false;
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify({ day: today, calls: calls + 1 }) + "\n");
      return true;
    },
  };
}

/**
 * The count kept in Supabase. One database function counts and checks in a single step, so two calls at the
 * same time cannot both pass the cap. Two ways in, one shared count per account:
 * - the signed-in user (the app): take_assistant_call, which reads who is asking from the session;
 * - the owner (the daily scan, US-7.7, with nobody signed in): take_assistant_call_for, reserved to the secret key.
 */
export function createSupabaseUsageCounter(config: SupabaseConfig, fetcher: typeof fetch = fetch): AssistantUsageCounter {
  return {
    async take(max) {
      if (config.access.kind === "owner") return takeForOwner(config, config.access.ownerId, max, fetcher);
      const token = await config.access.getAccessToken();
      if (!token) return false; // nobody signed in: no paid call
      const response = await fetcher(`${config.url}/rest/v1/rpc/take_assistant_call`, {
        method: "POST",
        headers: {
          apikey: config.access.publishableKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ max_calls: max }),
      });
      if (!response.ok) {
        // Most likely the migration was not run: refuse the call rather than spend without a cap.
        throw new Error(`Compteur de l'assistant illisible (Supabase ${response.status}) : lance supabase/migrations/003-assistant-usage.sql.`);
      }
      return (await response.json()) === true;
    },
  };
}

async function takeForOwner(config: SupabaseConfig, ownerId: string, max: number, fetcher: typeof fetch): Promise<boolean> {
  try {
    const { call } = createSupabaseRest(config, "rpc/take_assistant_call_for", fetcher);
    const response = await call("", { method: "POST", body: JSON.stringify({ owner: ownerId, max_calls: max }) });
    return (await response.json()) === true;
  } catch (error) {
    // Most likely the migration was not run: refuse the call rather than spend without a cap.
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Compteur de l'assistant illisible (006-daily-scan.sql a-t-il été lancé ?) : ${reason}`);
  }
}

/** The counter that matches DATA_PROVIDER. */
export function getUsageCounter(env: Record<string, string | undefined> = process.env): AssistantUsageCounter {
  if (env.DATA_PROVIDER === "supabase") return createSupabaseUsageCounter(readSupabaseUserConfig(env, readAccessToken));
  const file = env.ASSISTANT_USAGE_FILE?.trim() || path.join(process.cwd(), "data", "assistant-usage.json");
  return createFileUsageCounter(file);
}
