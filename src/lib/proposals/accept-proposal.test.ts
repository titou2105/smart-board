import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { acceptProposalOnce, taskIdForProposal } from "@/core/accept-proposal";
import type { ProposalRepository } from "@/core/proposal";
import type { Task } from "@/core/task";
import type { TaskRepository } from "@/core/task-repository";
import { createDemoRepository, type DemoCookieJar } from "@/lib/tasks/demo-repository";
import { createFileRepository } from "@/lib/tasks/file-repository";
import { createSupabaseRepository, type TaskTable } from "@/lib/tasks/supabase-repository";
import { buildSampleProposals } from "@/mocks/proposals";
import { createDemoProposalRepository } from "./demo-repository";
import { createFileProposalRepository } from "./file-repository";

const NOW = new Date("2026-12-14T09:00:00.000Z");
const ID = "mail-m01";
const TASK_ID = taskIdForProposal(ID);

interface Storage {
  tasks: TaskRepository;
  proposals: ProposalRepository;
}

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function memoryJar(): DemoCookieJar {
  let value: string | undefined;
  return {
    async read() {
      return value;
    },
    async write(next) {
      value = next;
    },
  };
}

/** Like the real table: the primary key refuses a second row with the same id. */
function memoryTable(): TaskTable {
  const rows = new Map<string, Task>();
  return {
    async listAll() {
      return [...rows.values()];
    },
    async insert(tasks) {
      for (const task of tasks) {
        if (rows.has(task.id)) throw new Error("duplicate key");
        rows.set(task.id, task);
      }
    },
    async insertIfAbsent(task) {
      if (rows.has(task.id)) return false;
      rows.set(task.id, task);
      return true;
    },
    async replace(task) {
      rows.set(task.id, task);
    },
    async remove(id) {
      rows.delete(id);
    },
  };
}

function demoProposals(): ProposalRepository {
  return createDemoProposalRepository(memoryJar(), async () => buildSampleProposals("2026-12-14", "fr", NOW));
}

const storages: Record<string, () => Promise<Storage>> = {
  async file() {
    const dir = await mkdtemp(join(tmpdir(), "smart-board-accept-"));
    dirs.push(dir);
    const proposals = createFileProposalRepository(join(dir, "proposals.json"));
    await proposals.add(buildSampleProposals("2026-12-14", "fr", NOW));
    return { tasks: createFileRepository(join(dir, "tasks.json")), proposals };
  },
  async demo() {
    return { tasks: createDemoRepository(memoryJar(), () => "2026-12-14", () => "fr"), proposals: demoProposals() };
  },
  // The Supabase inbox has its own tests (supabase-repository.test.ts): only the tasks matter here.
  async supabase() {
    return { tasks: createSupabaseRepository(memoryTable()), proposals: demoProposals() };
  },
};

const fromProposal = async (tasks: TaskRepository) => (await tasks.list()).filter((task) => task.source === "mail" && task.id === TASK_ID);
const isWaiting = async (proposals: ProposalRepository) => (await proposals.list()).some((proposal) => proposal.id === ID);

/** An inbox that breaks right after the task is added, as when the connection drops. */
function failingRemove(proposals: ProposalRepository): ProposalRepository {
  return {
    ...proposals,
    async remove() {
      throw new Error("connection lost");
    },
  };
}

describe.each(Object.keys(storages))("acceptProposalOnce with %s (US-17.1)", (name) => {
  it("keeps one task when two tabs accept the same proposal, one after the other", async () => {
    const { tasks, proposals } = await storages[name]();
    const before = (await tasks.list()).length;
    const first = await acceptProposalOnce(tasks, proposals, ID, { category: "perso" });
    const second = await acceptProposalOnce(tasks, proposals, ID);
    expect(second?.task).toEqual(first?.task);
    expect(await tasks.list()).toHaveLength(before + 1);
    expect(await isWaiting(proposals)).toBe(false);
  });

  it("finishes the job after a failure halfway, without a second task", async () => {
    const { tasks, proposals } = await storages[name]();
    const before = (await tasks.list()).length;
    const halfway = await acceptProposalOnce(tasks, failingRemove(proposals), ID);
    expect(halfway?.removeError).toBeInstanceOf(Error);
    expect(await isWaiting(proposals)).toBe(true);

    // Meanwhile the user finishes the task: accepting again must not reopen it.
    await tasks.update(TASK_ID, { status: "done" });
    const again = await acceptProposalOnce(tasks, proposals, ID);
    expect(again?.task.status).toBe("done");
    expect(again?.removeError).toBeUndefined();
    expect(await tasks.list()).toHaveLength(before + 1);
    expect(await isWaiting(proposals)).toBe(false);
  });

  it("adds nothing for a rejected proposal still shown in another tab", async () => {
    const { tasks, proposals } = await storages[name]();
    await proposals.remove(ID);
    expect(await acceptProposalOnce(tasks, proposals, ID)).toBeNull();
    expect(await fromProposal(tasks)).toHaveLength(0);
  });
});

describe("two tabs at the very same time (US-17.1)", () => {
  it("keeps the first task when both read the list before either adds it", async () => {
    const table = memoryTable();
    // Both tabs read the list before anyone writes: only the database can tell them apart.
    let readers = 0;
    let open = () => {};
    const bothHaveRead = new Promise<void>((resolve) => (open = resolve));
    const tasks = createSupabaseRepository({
      ...table,
      async listAll() {
        const rows = await table.listAll();
        if (++readers === 2) open();
        await bothHaveRead;
        return rows;
      },
    });
    const proposals = demoProposals();
    const [first, second] = await Promise.all([
      acceptProposalOnce(tasks, proposals, ID, { title: "Premier onglet" }),
      acceptProposalOnce(tasks, proposals, ID, { title: "Second onglet" }),
    ]);
    expect(second?.task).toEqual(first?.task);
    expect(await table.listAll()).toHaveLength(1);
    expect(await isWaiting(proposals)).toBe(false);
  });
});
