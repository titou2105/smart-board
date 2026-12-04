import { describe, expect, it, vi } from "vitest";
import type { Task } from "@/core/task";
import { TaskSourceError } from "@/core/task-repository";
import { createSupabaseRepository, type TaskTable } from "./supabase-repository";
import { createSupabaseTable, fromRow, readSupabaseConfig, toRow } from "./supabase-table";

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

describe("readSupabaseConfig", () => {
  it("explains what is missing", () => {
    expect(() => readSupabaseConfig({})).toThrow(/SUPABASE_URL/);
  });

  it("refuses the public key", () => {
    expect(() => readSupabaseConfig({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SECRET_KEY: "sb_publishable_abc" }))
      .toThrow(/clé secrète/);
  });
});

describe("createSupabaseTable", () => {
  const config = { url: "https://demo.supabase.co/", secretKey: "sb_secret_test" };

  it("sends the secret key and targets the tasks table", async () => {
    const fetchFn = vi.fn(async () => new Response("[]", { status: 200 }));
    expect(await createSupabaseTable(readSupabaseConfig({ SUPABASE_URL: config.url, SUPABASE_SECRET_KEY: config.secretKey }), fetchFn).listAll()).toEqual([]);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://demo.supabase.co/rest/v1/tasks?select=*&order=created_at.asc,id.asc");
    expect((init.headers as Record<string, string>).apikey).toBe("sb_secret_test");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("turns a refusal into a readable error", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ message: "permission denied for table tasks" }), { status: 401 }));
    const error = await createSupabaseTable(config, fetchFn).remove("t1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TaskSourceError);
    expect((error as TaskSourceError).details).toEqual(["permission denied for table tasks"]);
  });
});
