import { describe, expect, it } from "vitest";
import { InvalidAssistantReplyError } from "@/core/assistant";
import fr from "../../../messages/fr.json";
import { buildClaudeArgs, createClaudeCodeAssistant, readClaudeOutput, type ClaudeCodeRunner } from "./claude-code";

// Saturday 12 December 2026, 10:00 in Paris: "avant vendredi" means Friday 18 December.
const SATURDAY = () => new Date("2026-12-12T09:00:00Z");

/** A fake Claude Code that prints the given JSON, and remembers how it was called. */
function fakeClaude(envelope: unknown) {
  const calls: { args: string[]; input: string }[] = [];
  const run: ClaudeCodeRunner = async (args, input) => {
    calls.push({ args, input });
    return JSON.stringify(envelope);
  };
  return { run, calls };
}

describe("createClaudeCodeAssistant", () => {
  it("turns the sentence into a card and asks for what is missing, in the interface language", async () => {
    const { run, calls } = fakeClaude({
      type: "result",
      is_error: false,
      structured_output: { title: "Appeler le plombier", description: "", dueDate: "2026-12-18" },
    });
    const turn = await createClaudeCodeAssistant(fr.Assistant.questions, run, SATURDAY).reply("Appeler le plombier avant vendredi", {});

    expect(turn).toEqual({
      draft: { title: "Appeler le plombier", dueDate: "2026-12-18" },
      missingFields: ["description"],
      question: fr.Assistant.questions.description,
    });
    expect(calls[0].input).toContain("Appeler le plombier avant vendredi");
    expect(calls[0].args.join(" ")).toContain("Saturday 2026-12-12");
  });

  it("refuses an answer that breaks the AssistantTurn contract", async () => {
    const { run } = fakeClaude({ is_error: false, structured_output: { title: 42 } });
    await expect(createClaudeCodeAssistant(fr.Assistant.questions, run, SATURDAY).reply("x", {})).rejects.toThrow(
      InvalidAssistantReplyError,
    );
  });

  it("reports a Claude Code error instead of showing an empty card", async () => {
    const { run } = fakeClaude({ is_error: true, result: "Failed to authenticate" });
    await expect(createClaudeCodeAssistant(fr.Assistant.questions, run, SATURDAY).reply("x", {})).rejects.toThrow(
      /Failed to authenticate/,
    );
  });
});

describe("readClaudeOutput", () => {
  it("reads the card from the text result when there is no structured output", () => {
    expect(readClaudeOutput(JSON.stringify({ result: '{"title":"a"}' }))).toEqual({ title: "a" });
  });

  it("refuses something that is not JSON", () => {
    expect(() => readClaudeOutput("Bonjour !")).toThrow(InvalidAssistantReplyError);
  });
});

describe("buildClaudeArgs", () => {
  it("asks for one answer, without tools, settings or saved session", () => {
    const args = buildClaudeArgs("2026-12-12");
    expect(args).toEqual(expect.arrayContaining(["-p", "--json-schema", "--no-session-persistence", "--strict-mcp-config"]));
    expect(args[args.indexOf("--tools") + 1]).toBe("");
  });
});
