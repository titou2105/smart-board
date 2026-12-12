import { describe, expect, it } from "vitest";
import { buildTurn, InvalidAssistantReplyError, parseAssistantDraft } from "./assistant";

const questions = { title: "Quoi ?", description: "Détails ?", dueDate: "Quand ?" };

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
  it("asks for the first missing field", () => {
    expect(buildTurn({ title: "a", dueDate: "2026-12-18" }, questions)).toEqual({
      draft: { title: "a", dueDate: "2026-12-18" },
      missingFields: ["description"],
      question: "Détails ?",
    });
  });

  it("asks nothing when the card is complete", () => {
    expect(buildTurn({ title: "a", description: "b", dueDate: "2026-12-18" }, questions).question).toBeNull();
  });
});
