import { describe, expect, it } from "vitest";
import { classifyAssistantError, type TaskAssistant } from "./assistant";
import { createMemoryUsageCounter, DEFAULT_DAILY_LIMIT, readDailyLimit, withDailyLimit } from "./assistant-limit";

/** An assistant that counts how many times it was really called (each call would be billed). */
function countingAssistant() {
  const state = { calls: 0 };
  const assistant: TaskAssistant = {
    async reply(_message, draft) {
      state.calls += 1;
      return { draft, missingFields: [], questions: {}, deducedFields: [] };
    },
  };
  return { assistant, state };
}

describe("withDailyLimit (US-6.3)", () => {
  it("lets the calls through up to the cap, then refuses without calling the API", async () => {
    const { assistant, state } = countingAssistant();
    const limited = withDailyLimit(assistant, createMemoryUsageCounter(() => "2026-12-16"), 2);
    await limited.reply("a", {});
    await limited.reply("b", {});
    await expect(limited.reply("c", {}).catch(classifyAssistantError)).resolves.toBe("limit");
    expect(state.calls).toBe(2);
  });

  it("starts again the next day", async () => {
    let day = "2026-12-16";
    const { assistant, state } = countingAssistant();
    const limited = withDailyLimit(assistant, createMemoryUsageCounter(() => day), 1);
    await limited.reply("a", {});
    await expect(limited.reply("b", {})).rejects.toThrow(/Plafond/);
    day = "2026-12-17";
    await limited.reply("c", {});
    expect(state.calls).toBe(2);
  });

  it("refuses everything with a cap of 0", async () => {
    const { assistant, state } = countingAssistant();
    const limited = withDailyLimit(assistant, createMemoryUsageCounter(() => "2026-12-16"), 0);
    await expect(limited.reply("a", {})).rejects.toThrow(/Plafond/);
    expect(state.calls).toBe(0);
  });
});

describe("readDailyLimit", () => {
  it("reads ASSISTANT_DAILY_LIMIT, with 30 by default and on a typo", () => {
    expect(readDailyLimit({})).toBe(DEFAULT_DAILY_LIMIT);
    expect(readDailyLimit({ ASSISTANT_DAILY_LIMIT: "5" })).toBe(5);
    expect(readDailyLimit({ ASSISTANT_DAILY_LIMIT: "0" })).toBe(0);
    for (const typo of ["abc", "-3", "2.5"]) expect(readDailyLimit({ ASSISTANT_DAILY_LIMIT: typo })).toBe(DEFAULT_DAILY_LIMIT);
  });
});
