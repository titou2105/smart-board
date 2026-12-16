import { describe, expect, it } from "vitest";
import type { TaskAssistant } from "./assistant";
import { ALL_WRONG, containsKeywords, formatRate, normalize, runEval, scoreDraft, summarize } from "./assistant-eval";

describe("normalize", () => {
  it("ignores case, accents and extra spaces", () => {
    expect(normalize("  Réserver  l'HÔTEL ")).toBe("reserver l'hotel");
  });
});

describe("containsKeywords", () => {
  it("needs every keyword", () => {
    expect(containsKeywords("Appeler le plombier", ["plombier", "appel"])).toBe(true);
    expect(containsKeywords("Appeler le plombier", ["plombier", "fuite"])).toBe(false);
  });

  it("accepts one of the alternatives", () => {
    expect(containsKeywords("Envoyer le compte-rendu", ["compte rendu|compte-rendu"])).toBe(true);
  });
});

describe("scoreDraft", () => {
  const expected = { title: ["plombier"], description: ["fuite"], dueDate: "2026-12-18" };

  it("marks a fully right card", () => {
    const draft = { title: "Appeler le Plombier", description: "Fuite sous l'évier", dueDate: "2026-12-18" };
    expect(scoreDraft(draft, expected)).toEqual({ title: true, description: true, dueDate: true });
  });

  it("marks missing or wrong fields", () => {
    expect(scoreDraft({ title: "Appeler", dueDate: "2026-12-19" }, expected)).toEqual(ALL_WRONG);
  });

  it("wants empty fields when the sentence gives no detail and no date", () => {
    const none = { title: ["passeport"], description: null, dueDate: null };
    expect(scoreDraft({ title: "Renouveler le passeport" }, none)).toEqual({ title: true, description: true, dueDate: true });
    expect(scoreDraft({ title: "Renouveler le passeport", description: "Avant l'été", dueDate: "2027-06-01" }, none)).toEqual({
      title: true,
      description: false,
      dueDate: false,
    });
  });
});

describe("summarize", () => {
  it("gives the rate per field and overall", () => {
    const summary = summarize([
      { title: true, description: true, dueDate: true },
      { title: true, description: false, dueDate: false },
    ]);
    expect(summary.byField).toEqual({ title: 1, description: 0.5, dueDate: 0.5 });
    expect(summary.overall).toBeCloseTo(4 / 6);
    expect(formatRate(summary.overall)).toBe("67 %");
  });

  it("does not divide by zero", () => {
    expect(summarize([]).overall).toBe(0);
  });
});

describe("runEval", () => {
  const set = {
    today: "2026-12-16",
    cases: [
      { sentence: "Rappeler maman", expected: { title: ["maman"], description: null, dueDate: null } },
      { sentence: "panne", expected: { title: ["x"], description: null, dueDate: null } },
    ],
  };

  it("scores each sentence, and counts a failed call as all wrong", async () => {
    const assistant: TaskAssistant = {
      async reply(message) {
        if (message === "panne") throw new Error("délai dépassé");
        return { draft: { title: message }, missingFields: [], questions: {}, deducedFields: [] };
      },
    };
    const results = await runEval(assistant, set, 2);
    expect(results.map((result) => result.scores)).toEqual([{ title: true, description: true, dueDate: true }, ALL_WRONG]);
    expect(results[1].error).toBe("délai dépassé");
  });
});
