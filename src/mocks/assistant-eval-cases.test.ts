import { describe, expect, it } from "vitest";
import { isIsoDate } from "@/core/task";
import { ASSISTANT_EVAL_SET } from "./assistant-eval-cases";

describe("ASSISTANT_EVAL_SET", () => {
  it("has 20 sentences, a fixed day and valid expected cards", () => {
    expect(ASSISTANT_EVAL_SET.cases).toHaveLength(20);
    expect(isIsoDate(ASSISTANT_EVAL_SET.today)).toBe(true);
    for (const { sentence, expected } of ASSISTANT_EVAL_SET.cases) {
      expect(sentence.trim()).not.toBe("");
      expect(expected.title.length).toBeGreaterThan(0);
      if (expected.dueDate !== null) expect(isIsoDate(expected.dueDate)).toBe(true);
    }
  });
});
