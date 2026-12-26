import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { resolveAssistantProvider } from "./index";
import { createMockAssistant } from "./mock";

/** Wednesday 16 December 2026, 23:30 UTC: already Thursday 17 in Paris, the day the app goes by. */
const lateEvening = () => new Date("2026-12-16T23:30:00Z");
const wednesday = () => new Date("2026-12-16T12:00:00Z");
const mockAssistant = createMockAssistant(fr.Assistant.questions, wednesday);

describe("mockAssistant", () => {
  it("asks for the due date only, never for a description (US-19.6)", async () => {
    let turn = await mockAssistant.reply("Appeler le plombier", {});
    expect(turn.missingFields).toEqual(["dueDate"]);
    expect(turn.questions).toEqual({ dueDate: fr.Assistant.questions.dueDate });

    turn = await mockAssistant.reply("2026-12-20", turn.draft);
    expect(turn.missingFields).toEqual([]);
    expect(turn.questions).toEqual({});
    expect(turn.draft).toEqual({ title: "Appeler le plombier", dueDate: "2026-12-20" });
  });

  it("fills the title and the due date from one sentence, and asks nothing (US-19.4)", async () => {
    const turn = await mockAssistant.reply("Appeler le garage vendredi prochain pour la révision", {});
    expect(turn.draft).toEqual({ title: "Appeler le garage pour la révision", dueDate: "2026-12-18" });
    expect(turn.questions).toEqual({});
    expect(turn.deducedFields).toEqual(["title", "dueDate"]);
  });

  it("asks for the title when the sentence is only a date", async () => {
    const turn = await mockAssistant.reply("demain", {});
    expect(turn.draft).toEqual({ dueDate: "2026-12-17" });
    expect(turn.missingFields).toEqual(["title"]);
  });

  it("counts from the day in Paris, not on the server", async () => {
    const turn = await createMockAssistant(fr.Assistant.questions, lateEvening).reply("Payer le loyer demain", {});
    expect(turn.draft.dueDate).toBe("2026-12-18");
  });

  it("asks again when the answer holds no date", async () => {
    const turn = await mockAssistant.reply("bientôt", { title: "a", description: "b" });
    expect(turn.draft).toEqual({ title: "a", description: "b" });
    expect(turn.missingFields).toEqual(["dueDate"]);
  });

  it("asks its questions in the interface language (D27)", async () => {
    const turn = await createMockAssistant(en.Assistant.questions).reply("Call the plumber", {});
    expect(turn.questions.dueDate).toBe(en.Assistant.questions.dueDate);
    expect(turn.questions.dueDate).not.toBe(fr.Assistant.questions.dueDate);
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
