import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { resolveAssistantProvider } from "./index";
import { createMockAssistant } from "./mock";

const mockAssistant = createMockAssistant(fr.Assistant.questions);

describe("mockAssistant", () => {
  it("collects title, description and due date one question at a time", async () => {
    let turn = await mockAssistant.reply("Appeler le plombier", {});
    expect(turn.missingFields).toEqual(["description", "dueDate"]);
    expect(turn.questions).toEqual({ description: fr.Assistant.questions.description, dueDate: fr.Assistant.questions.dueDate });

    turn = await mockAssistant.reply("Fuite sous l'évier", turn.draft);
    expect(turn.missingFields).toEqual(["dueDate"]);

    turn = await mockAssistant.reply("2026-11-20", turn.draft);
    expect(turn.missingFields).toEqual([]);
    expect(turn.questions).toEqual({});
    expect(turn.draft).toEqual({
      title: "Appeler le plombier",
      description: "Fuite sous l'évier",
      dueDate: "2026-11-20",
    });
  });

  it("asks again when the date is invalid", async () => {
    const turn = await mockAssistant.reply("vendredi", { title: "a", description: "b" });
    expect(turn.missingFields).toEqual(["dueDate"]);
  });

  it("asks its questions in the interface language (D27)", async () => {
    const turn = await createMockAssistant(en.Assistant.questions).reply("Call the plumber", {});
    expect(turn.questions.description).toBe(en.Assistant.questions.description);
    expect(turn.questions.description).not.toBe(fr.Assistant.questions.description);
  });
});

describe("resolveAssistantProvider (D25)", () => {
  it("uses the mock by default, in the demo and with the local file", () => {
    expect(resolveAssistantProvider({})).toBe("mock");
    expect(resolveAssistantProvider({ DATA_PROVIDER: "mock" })).toBe("mock");
    expect(resolveAssistantProvider({ DATA_PROVIDER: "file" })).toBe("mock");
  });

  it("has no assistant on the real online tasks unless LLM_PROVIDER says otherwise", () => {
    expect(resolveAssistantProvider({ DATA_PROVIDER: "supabase" })).toBe("none");
    expect(resolveAssistantProvider({ DATA_PROVIDER: "supabase", LLM_PROVIDER: "mock" })).toBe("mock");
  });

  it("uses Claude Code on the computer, even with the real tasks", () => {
    expect(resolveAssistantProvider({ LLM_PROVIDER: "claude-code" })).toBe("claude-code");
    expect(resolveAssistantProvider({ LLM_PROVIDER: "claude-code", DATA_PROVIDER: "supabase" })).toBe("claude-code");
  });

  it("never uses Claude Code on the online app", () => {
    expect(() => resolveAssistantProvider({ LLM_PROVIDER: "claude-code", VERCEL: "1" })).toThrow(/jamais en ligne/);
  });

  it("refuses an unknown LLM_PROVIDER", () => {
    expect(() => resolveAssistantProvider({ LLM_PROVIDER: "gpt" })).toThrow(/LLM_PROVIDER inconnu/);
  });
});
