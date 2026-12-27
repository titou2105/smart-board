import { beforeEach, describe, expect, it, vi } from "vitest";
import { TaskSourceError } from "@/core/task-repository";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
import { sourceErrorText } from "./source-error";

describe("sourceErrorText", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  beforeEach(() => log.mockClear());

  it("says what to do, and keeps the whole cause for the log (US-19.5)", async () => {
    const broken = new TaskSourceError("data/tasks.json est invalide.", ["t1 : échéance absente"]);
    expect(await sourceErrorText(broken)).toBe("errorHint");
    expect(log).toHaveBeenCalledWith("[source]", "data/tasks.json est invalide.", ["t1 : échéance absente"]);
  });

  it("never shows an unexpected error as is", async () => {
    expect(await sourceErrorText(new Error("ECONNREFUSED"))).toBe("errorHint");
    expect(log).toHaveBeenCalledWith("[source]", "ECONNREFUSED", []);
  });
});

describe("messages", () => {
  // A variable (ANTHROPIC_API_KEY), a file (tasks.json, .env.local) or a command (npm run…, claude auth login).
  const TECHNICAL = /[A-Z]+_[A-Z_]+|\.(json|env|local|md)\b|\bnpm\b|claude auth|terminal/;

  it.each(Object.entries({ en, fr }))("never name a variable, a file or a command (%s)", (_locale, messages) => {
    expect(JSON.stringify(messages)).not.toMatch(TECHNICAL);
  });
});
