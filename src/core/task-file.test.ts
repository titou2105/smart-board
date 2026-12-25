import { describe, expect, it } from "vitest";
import { addTasks, deleteTask, emptyTaskFile, updateTask, validateTaskFile, type TaskFile } from "./task-file";

const validTask = {
  id: "t1",
  title: "Renouveler le passeport",
  description: "Prendre rendez-vous en mairie.",
  dueDate: "2026-12-15",
  status: "todo",
  source: "claude-code",
  createdAt: "2026-11-13T21:00:00.000Z",
  updatedAt: "2026-11-13T21:00:00.000Z",
};

describe("validateTaskFile", () => {
  it("accepts a valid file", () => {
    const result = validateTaskFile({ schemaVersion: 1, tasks: [validTask] });
    expect(result.ok).toBe(true);
  });

  it("keeps unknown optional fields, so the model can grow without breaking old tasks", () => {
    const result = validateTaskFile({ schemaVersion: 1, tasks: [{ ...validTask, category: "perso", priority: "high" }] });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.file.tasks[0]).toMatchObject({ category: "perso", priority: "high" });
  });

  it("rejects a wrong schema version", () => {
    expect(validateTaskFile({ schemaVersion: 2, tasks: [] }).ok).toBe(false);
  });

  it("explains every problem of an invalid task", () => {
    const result = validateTaskFile({
      schemaVersion: 1,
      tasks: [{ ...validTask, description: undefined, dueDate: "vendredi", status: "waiting" }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toHaveLength(3);
      expect(result.errors.join(" ")).toContain("description");
      expect(result.errors.join(" ")).toContain("vendredi");
      expect(result.errors.join(" ")).toContain("status");
    }
  });

  it("accepts an empty description (US-19.6)", () => {
    expect(validateTaskFile({ schemaVersion: 1, tasks: [{ ...validTask, description: "" }] }).ok).toBe(true);
  });

  it("rejects duplicate ids", () => {
    const result = validateTaskFile({ schemaVersion: 1, tasks: [validTask, validTask] });
    expect(result.ok).toBe(false);
  });
});

describe("addTasks", () => {
  const now = new Date("2026-11-15T10:30:00.000Z");
  const input = { title: " Appeler le plombier ", description: "Fuite sous l'évier.", dueDate: "2026-11-20", category: "perso" };

  it("fills id, status, source and timestamps", () => {
    const result = addTasks(emptyTaskFile(), [input], now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.added[0]).toEqual({
      id: "t-20261115-1",
      title: "Appeler le plombier",
      description: "Fuite sous l'évier.",
      dueDate: "2026-11-20",
      status: "todo",
      source: "claude-code",
      category: "perso",
      createdAt: "2026-11-15T10:30:00.000Z",
      updatedAt: "2026-11-15T10:30:00.000Z",
    });
  });

  it("never reuses an existing id and keeps existing tasks", () => {
    const first = addTasks(emptyTaskFile(), [input], now);
    if (!first.ok) throw new Error("setup");
    const second = addTasks(first.file, [input, { ...input, title: "Autre" }], now);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.file.tasks.map((task) => task.id)).toEqual(["t-20261115-1", "t-20261115-2", "t-20261115-3"]);
  });

  it("adds nothing when one task is incomplete", () => {
    const result = addTasks(emptyTaskFile(), [input, { ...input, dueDate: "vendredi" }], now);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toContain("n°2");
  });

  it("saves an absent or blank description as an empty text (US-19.6)", () => {
    const inputs = [
      { title: "Acheter du pain", dueDate: "2026-12-26" },
      { title: "Rappeler maman", description: "  ", dueDate: "2026-12-26" },
    ];
    const result = addTasks(emptyTaskFile(), inputs, new Date("2026-12-25T10:00:00Z"));
    expect(result.ok && result.added.map((task) => task.description)).toEqual(["", ""]);
    expect(result.ok && validateTaskFile(result.file).ok).toBe(true);
  });

  it("does not mutate the original file", () => {
    const file = emptyTaskFile();
    addTasks(file, [input], now);
    expect(file.tasks).toHaveLength(0);
  });
});

describe("updateTask", () => {
  const now = new Date("2026-11-16T12:00:00.000Z");
  const file = { schemaVersion: 1, tasks: [validTask] } as TaskFile;

  it("changes the status and the update date only", () => {
    const result = updateTask(file, "t1", { status: "done" }, now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.after).toEqual({ ...validTask, status: "done", updatedAt: "2026-11-16T12:00:00.000Z" });
    expect(result.before.status).toBe("todo");
  });

  it("moves a due date", () => {
    const result = updateTask(file, "t1", { dueDate: "2026-11-20" }, now);
    expect(result.ok && result.file.tasks[0].dueDate).toBe("2026-11-20");
  });

  it("empties the description, blanks included (US-19.6)", () => {
    const result = updateTask(file, "t1", { description: "  " }, now);
    expect(result.ok && result.after.description).toBe("");
  });

  it("sets, replaces and removes the category (US-19.3)", () => {
    const pro = updateTask(file, "t1", { category: "pro" }, now);
    expect(pro.ok && pro.after.category).toBe("pro");
    if (!pro.ok) return;
    const none = updateTask(pro.file, "t1", { category: "" }, now);
    expect(none.ok && "category" in none.after).toBe(false);
  });

  it("refuses a category that is not a text", () => {
    const changes = { category: 5 } as unknown as Parameters<typeof updateTask>[2];
    expect(updateTask(file, "t1", changes, now).ok).toBe(false);
  });

  it("keeps the category when another field changes", () => {
    const custom = { schemaVersion: 1, tasks: [{ ...validTask, category: "santé" }] } as TaskFile;
    const result = updateTask(custom, "t1", { title: "Autre titre" }, now);
    expect(result.ok && result.after.category).toBe("santé");
  });

  it("changes nothing when the change is invalid", () => {
    const result = updateTask(file, "t1", { dueDate: "lundi" }, now);
    expect(result.ok).toBe(false);
    expect(file.tasks[0].dueDate).toBe("2026-12-15");
  });

  it("rejects an unknown id", () => {
    const result = updateTask(file, "nope", { status: "done" }, now);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toContain("nope");
  });
});

describe("deleteTask", () => {
  const other = { ...validTask, id: "t2", title: "Autre tâche" };
  const file = { schemaVersion: 1, tasks: [validTask, other] } as TaskFile;

  it("removes only the chosen task, without touching the original file", () => {
    const result = deleteTask(file, "t1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.file.tasks).toEqual([other]);
    expect(result.deleted).toEqual(validTask);
    expect(file.tasks).toHaveLength(2);
  });

  it("rejects an unknown id", () => {
    const result = deleteTask(file, "nope");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toContain("nope");
  });
});
