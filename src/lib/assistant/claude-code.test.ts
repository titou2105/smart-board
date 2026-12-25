import { describe, expect, it } from "vitest";
import { classifyAssistantError, InvalidAssistantReplyError } from "@/core/assistant";
import fr from "../../../messages/fr.json";
import {
  buildClaudeArgs,
  createClaudeCodeAssistant,
  createClaudeRunner,
  readClaudeOutput,
  type ClaudeCodeRunner,
} from "./claude-code";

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
      structured_output: { title: "Appeler le plombier", description: "Fuite sous l'évier", dueDate: "" },
    });
    const turn = await createClaudeCodeAssistant(fr.Assistant.questions, run, SATURDAY).reply("Appeler le plombier avant vendredi", {});

    expect(turn).toEqual({
      draft: { title: "Appeler le plombier", description: "Fuite sous l'évier" },
      missingFields: ["dueDate"],
      questions: { dueDate: fr.Assistant.questions.dueDate },
      deducedFields: ["title", "description"],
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

  it("reports an expired sign-in instead of showing an empty card (US-6.6)", async () => {
    const { run } = fakeClaude({ is_error: true, result: "Failed to authenticate. API Error: 401" });
    const failure = createClaudeCodeAssistant(fr.Assistant.questions, run, SATURDAY).reply("x", {});
    await expect(failure).rejects.toThrow(/Failed to authenticate/);
    expect(classifyAssistantError(await failure.catch((error) => error))).toBe("auth");
  });

  it("reports any other Claude Code error as a failure of unknown cause", async () => {
    const { run } = fakeClaude({ is_error: true, result: "Overloaded" });
    const error = await createClaudeCodeAssistant(fr.Assistant.questions, run, SATURDAY).reply("x", {}).catch((e) => e);
    expect(classifyAssistantError(error)).toBe("failed");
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

/**
 * The runner with small fake programs instead of `claude` (US-6.6): Node runs a one-line script.
 * The arguments meant for Claude come after "--", so Node passes them to the script without reading them.
 */
function fakeProgram(script: string, timeoutMs = 5_000) {
  return createClaudeRunner([process.execPath, "-e", script, "--"], timeoutMs);
}

async function failureOf(run: ClaudeCodeRunner) {
  const error = await createClaudeCodeAssistant(fr.Assistant.questions, run, SATURDAY)
    .reply("Appeler le plombier", {})
    .then(() => null, (e: unknown) => e);
  return classifyAssistantError(error);
}

describe("createClaudeRunner failures (US-6.6)", () => {
  it("absent: the program does not exist", async () => {
    expect(await failureOf(createClaudeRunner(["claude-introuvable-us-6-6"]))).toBe("absent");
  });

  it("timeout: the program is stopped when it takes too long", async () => {
    expect(await failureOf(fakeProgram("setTimeout(() => {}, 10000)", 300))).toBe("timeout");
  });

  it("invalid: the program prints something that is not a card", async () => {
    expect(await failureOf(fakeProgram("console.log('Bonjour !')"))).toBe("invalid");
  });

  it("auth: the program says its sign-in has expired", async () => {
    expect(await failureOf(fakeProgram("console.error('Invalid API key · Please run /login'); process.exit(1)"))).toBe("auth");
  });

  it("still reads a card printed by the program", async () => {
    const card = JSON.stringify({ structured_output: { title: "Appeler le plombier", description: "", dueDate: "" } });
    const turn = await createClaudeCodeAssistant(fr.Assistant.questions, fakeProgram(`console.log(${JSON.stringify(card)})`), SATURDAY).reply("x", {});
    expect(turn.draft).toEqual({ title: "Appeler le plombier" });
  });
});
