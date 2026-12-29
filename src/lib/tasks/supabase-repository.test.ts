import { describe, expect, it, vi } from "vitest";
import type { Task } from "@/core/task";
import { AuthRequiredError, TaskSourceError } from "@/core/task-repository";
import { createSupabaseRepository, type TaskTable } from "./supabase-repository";
import { createSupabaseTable, fromRow, readSupabaseConfig, readSupabaseUserConfig, toRow } from "./supabase-table";

const sample: Task = {
  id: "t-20261115-1",
  title: "Renouveler le passeport",
  description: "Prendre rendez-vous en mairie",
  dueDate: "2026-12-10",
  status: "todo",
  source: "claude-code",
  createdAt: "2026-11-15T10:00:00.000Z",
  updatedAt: "2026-11-15T10:00:00.000Z",
  category: "perso",
};

/** An in-memory table that records what was written, to check that only the changed row is sent. */
function memoryTable(initial: Task[] = []) {
  const rows = new Map(initial.map((task) => [task.id, task]));
  const writes: string[] = [];
  const table: TaskTable = {
    async listAll() {
      return [...rows.values()];
    },
    async insert(tasks) {
      for (const task of tasks) rows.set(task.id, task);
      writes.push(...tasks.map((task) => `insert ${task.id}`));
    },
    async insertIfAbsent(task) {
      if (rows.has(task.id)) return false;
      rows.set(task.id, task);
      writes.push(`insert ${task.id}`);
      return true;
    },
    async replace(task) {
      rows.set(task.id, task);
      writes.push(`replace ${task.id}`);
    },
    async remove(id) {
      rows.delete(id);
      writes.push(`remove ${id}`);
    },
  };
  return { table, rows, writes };
}

describe("createSupabaseRepository", () => {
  it("adds a task with the same id rules as the file", async () => {
    const { table, writes } = memoryTable([sample]);
    const added = await createSupabaseRepository(table).add({
      title: "Appeler le plombier",
      description: "Fuite sous l'évier",
      dueDate: "2026-12-03",
    });
    expect(added.status).toBe("todo");
    expect(added.id).toMatch(/^t-\d{8}-\d+$/);
    expect(writes).toEqual([`insert ${added.id}`]);
  });

  it("writes nothing when a task is incomplete", async () => {
    const { table, writes } = memoryTable();
    const error = await createSupabaseRepository(table)
      .add({ title: "Sans date", description: "x", dueDate: "lundi" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TaskSourceError);
    expect(writes).toEqual([]);
  });

  it("updates and deletes only the targeted row", async () => {
    const { table, rows, writes } = memoryTable([sample]);
    const repository = createSupabaseRepository(table);
    const after = await repository.update(sample.id, { status: "done" });
    expect(after.status).toBe("done");
    expect(rows.get(sample.id)?.status).toBe("done");
    await repository.delete(sample.id);
    expect(rows.size).toBe(0);
    expect(writes).toEqual([`replace ${sample.id}`, `remove ${sample.id}`]);
  });

  it("refuses an unknown id without writing", async () => {
    const { table, writes } = memoryTable([sample]);
    await expect(createSupabaseRepository(table).delete("nope")).rejects.toBeInstanceOf(TaskSourceError);
    expect(writes).toEqual([]);
  });
});

describe("rows", () => {
  it("round-trips a task, including Postgres timestamps and a missing category", () => {
    expect(fromRow(toRow(sample))).toEqual(sample);
    const { category, ...withoutCategory } = sample;
    void category;
    const row = { ...toRow(withoutCategory), created_at: "2026-11-15T10:00:00+00:00" };
    expect(fromRow(row)).toEqual(withoutCategory);
  });
});

const OWNER = "11111111-2222-4333-8444-555555555555";
const ownerEnv = { SUPABASE_URL: "https://demo.supabase.co/", SUPABASE_SECRET_KEY: "sb_secret_test", SUPABASE_OWNER_ID: OWNER };

describe("readSupabaseConfig (scripts)", () => {
  it("explains what is missing", () => {
    expect(() => readSupabaseConfig({})).toThrow(/SUPABASE_URL/);
    expect(() => readSupabaseConfig({ ...ownerEnv, SUPABASE_OWNER_ID: undefined })).toThrow(/SUPABASE_OWNER_ID/);
    expect(() => readSupabaseConfig({ ...ownerEnv, SUPABASE_OWNER_ID: "thomas" })).toThrow(/UUID/);
  });

  it("refuses the public key", () => {
    expect(() => readSupabaseConfig({ ...ownerEnv, SUPABASE_SECRET_KEY: "sb_publishable_abc" })).toThrow(/clé secrète/);
  });
});

describe("readSupabaseUserConfig (app)", () => {
  const noToken = async () => undefined;

  it("needs the publishable key and refuses the secret one", () => {
    expect(() => readSupabaseUserConfig({ SUPABASE_URL: "https://x.supabase.co" }, noToken)).toThrow(/SUPABASE_PUBLISHABLE_KEY/);
    expect(() =>
      readSupabaseUserConfig({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_secret_x" }, noToken),
    ).toThrow(/clé publique/);
  });
});

function lastCall(fetchFn: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchFn.mock.calls.at(-1) as unknown as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string> };
}

describe("createSupabaseTable, owner access (scripts)", () => {
  it("sends the secret key and only reads the owner's rows", async () => {
    const fetchFn = vi.fn(async () => new Response("[]", { status: 200 }));
    expect(await createSupabaseTable(readSupabaseConfig(ownerEnv), fetchFn).listAll()).toEqual([]);
    const { url, headers } = lastCall(fetchFn);
    expect(url).toBe(`https://demo.supabase.co/rest/v1/tasks?select=*&order=created_at.asc,id.asc&user_id=eq.${OWNER}`);
    expect(headers.apikey).toBe("sb_secret_test");
    expect(headers.Authorization).toBeUndefined();
  });

  it("stamps new rows with the owner and pins changes to them", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 201 }));
    const table = createSupabaseTable(readSupabaseConfig(ownerEnv), fetchFn);
    await table.insert([sample]);
    expect(JSON.parse(String(lastCall(fetchFn).init.body))[0].user_id).toBe(OWNER);
    await table.remove("t1");
    expect(lastCall(fetchFn).url).toBe(`https://demo.supabase.co/rest/v1/tasks?id=eq.t1&user_id=eq.${OWNER}`);
  });

  it("turns a refusal into a readable error", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ message: "permission denied for table tasks" }), { status: 401 }));
    const error = await createSupabaseTable(readSupabaseConfig(ownerEnv), fetchFn).remove("t1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TaskSourceError);
    expect(error).not.toBeInstanceOf(AuthRequiredError);
    expect((error as TaskSourceError).details).toEqual(["permission denied for table tasks"]);
  });
});

describe("createSupabaseTable, user access (app)", () => {
  const userEnv = { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" };

  it("sends the publishable key with the user's token and lets RLS filter", async () => {
    const fetchFn = vi.fn(async () => new Response("[]", { status: 200 }));
    await createSupabaseTable(readSupabaseUserConfig(userEnv, async () => "user-jwt"), fetchFn).listAll();
    const { url, headers } = lastCall(fetchFn);
    expect(url).toBe("https://demo.supabase.co/rest/v1/tasks?select=*&order=created_at.asc,id.asc");
    expect(headers.apikey).toBe("sb_publishable_test");
    expect(headers.Authorization).toBe("Bearer user-jwt");
  });

  it("leaves user_id to the database default on insert", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 201 }));
    await createSupabaseTable(readSupabaseUserConfig(userEnv, async () => "user-jwt"), fetchFn).insert([sample]);
    expect(JSON.parse(String(lastCall(fetchFn).init.body))[0]).not.toHaveProperty("user_id");
  });

  it("lets the database skip a task already there (US-17.1)", async () => {
    const answers = ['[{"id":"t-mail-m01"}]', "[]"];
    const fetchFn = vi.fn(async () => new Response(answers.shift(), { status: 201 }));
    const table = createSupabaseTable(readSupabaseUserConfig(userEnv, async () => "user-jwt"), fetchFn);
    expect(await table.insertIfAbsent({ ...sample, id: "t-mail-m01" })).toBe(true);
    expect(await table.insertIfAbsent({ ...sample, id: "t-mail-m01" })).toBe(false);
    const { url, headers } = lastCall(fetchFn);
    expect(url).toBe("https://demo.supabase.co/rest/v1/tasks?on_conflict=user_id,id&select=id");
    expect(headers.Prefer).toBe("resolution=ignore-duplicates,return=representation");
  });

  it("asks to sign in when there is no token or it is refused", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 401 }));
    const noToken = createSupabaseTable(readSupabaseUserConfig(userEnv, async () => undefined), fetchFn);
    await expect(noToken.listAll()).rejects.toBeInstanceOf(AuthRequiredError);
    expect(fetchFn).not.toHaveBeenCalled();
    const expired = createSupabaseTable(readSupabaseUserConfig(userEnv, async () => "old-jwt"), fetchFn);
    await expect(expired.listAll()).rejects.toBeInstanceOf(AuthRequiredError);
  });
});
