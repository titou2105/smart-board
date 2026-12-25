import { beforeEach, describe, expect, it, vi } from "vitest";
import { TaskSourceError } from "@/core/task-repository";

const locale = vi.hoisted(() => ({ current: "fr" }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => locale.current,
  getTranslations: async () => (key: string) => key,
}));
import { sourceErrorText } from "./source-error";

const broken = new TaskSourceError("Fichier illisible", ["t1 : échéance absente"]);

describe("sourceErrorText", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  beforeEach(() => log.mockClear());

  it("shows the cause and its details in French", async () => {
    locale.current = "fr";
    expect(await sourceErrorText(broken)).toEqual({ message: "Fichier illisible", details: ["t1 : échéance absente"] });
  });

  it("does not mix languages in English, and logs the whole cause", async () => {
    locale.current = "en";
    expect(await sourceErrorText(broken)).toEqual({ message: "errorHint", details: [] });
    expect(log).toHaveBeenCalledWith("[source]", "Fichier illisible", ["t1 : échéance absente"]);
  });

  it("never shows an unexpected error as is", async () => {
    locale.current = "fr";
    expect(await sourceErrorText(new Error("ECONNREFUSED"))).toEqual({ message: "errorHint", details: [] });
  });
});
