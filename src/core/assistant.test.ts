import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import {
  ASSISTANT_FAILURES,
  AssistantError,
  buildTurn,
  classifyAssistantError,
  InvalidAssistantReplyError,
  parseAssistantDraft,
} from "./assistant";

const questions = { title: "Quoi ?", dueDate: "Quand ?" };

describe("parseAssistantDraft", () => {
  it("keeps a valid answer, trimmed", () => {
    expect(parseAssistantDraft({ title: " Appeler le plombier ", description: "", dueDate: "2026-12-18" })).toEqual({
      title: "Appeler le plombier",
      dueDate: "2026-12-18",
    });
  });

  it("drops a date that is not a real YYYY-MM-DD date, so the user is asked for it", () => {
    expect(parseAssistantDraft({ title: "a", dueDate: "vendredi" })).toEqual({ title: "a" });
    expect(parseAssistantDraft({ title: "a", dueDate: "2026-02-30" })).toEqual({ title: "a" });
  });

  it("ignores unknown keys and cuts very long text", () => {
    const draft = parseAssistantDraft({ title: "x".repeat(500), status: "done", id: "hack" });
    expect(draft).toEqual({ title: "x".repeat(200) });
  });

  it.each([null, "texte", 42, ["a"], { title: 42 }, { dueDate: { y: 2026 } }])("refuses %j", (raw) => {
    expect(() => parseAssistantDraft(raw)).toThrow(InvalidAssistantReplyError);
  });
});

describe("buildTurn", () => {
  it("asks for the missing field and lists what the assistant filled", () => {
    expect(buildTurn({ title: "a", description: "b" }, questions)).toEqual({
      draft: { title: "a", description: "b" },
      missingFields: ["dueDate"],
      questions: { dueDate: "Quand ?" },
      deducedFields: ["title", "description"],
    });
  });

  it("never asks for an empty description, nor says it was deduced (US-19.6)", () => {
    const turn = buildTurn({ title: "a", dueDate: "2026-12-18" }, questions);
    expect(turn).toMatchObject({ missingFields: [], questions: {}, deducedFields: ["title", "dueDate"] });
  });

  it("asks every missing question at once, on the card (D26, US-6.2)", () => {
    const turn = buildTurn({ description: "b" }, questions);
    expect(turn.questions).toEqual(questions);
    expect(turn.deducedFields).toEqual(["description"]);
  });

  it("asks nothing when the card is complete", () => {
    const turn = buildTurn({ title: "a", description: "b", dueDate: "2026-12-18" }, questions);
    expect(turn.questions).toEqual({});
    expect(turn.deducedFields).toEqual(["title", "description", "dueDate"]);
  });
});

describe("classifyAssistantError (US-6.6)", () => {
  it("gives the kind of a known failure", () => {
    expect(classifyAssistantError(new AssistantError("timeout", "trop lent"))).toBe("timeout");
    expect(classifyAssistantError(new InvalidAssistantReplyError("pas du JSON"))).toBe("invalid");
  });

  it("says failed for any other error", () => {
    expect(classifyAssistantError(new Error("boom"))).toBe("failed");
    expect(classifyAssistantError("boom")).toBe("failed");
  });

  it("has a clear message for each kind, in both languages", () => {
    for (const kind of [...ASSISTANT_FAILURES, "failed", "continueManually"] as const) {
      expect(fr.Assistant[kind]).toBeTruthy();
      expect(en.Assistant[kind]).toBeTruthy();
    }
  });
});
