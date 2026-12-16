import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { classifyAssistantError } from "@/core/assistant";
import {
  buildClaudeRequest,
  createClaudeAssistant,
  DEFAULT_CLAUDE_MODEL,
  readClaudeModel,
  type ClaudeCaller,
  type ClaudeRequest,
} from "./claude";
import { resolveAssistantProvider } from "./index";

// Saturday 12 December 2026, 10:00 in Paris: "avant vendredi" means Friday 18 December.
const SATURDAY = () => new Date("2026-12-12T09:00:00Z");
const QUESTIONS = { title: "Quoi ?", description: "Détails ?", dueDate: "Pour quand ?" };

/** An answer of the API, as the SDK returns it. Only the fields the assistant reads matter. */
function answer(text: string, stop_reason: string = "end_turn"): Anthropic.Beta.BetaMessage {
  return {
    content: [{ type: "text", text }],
    stop_reason,
    usage: { input_tokens: 200, output_tokens: 80 },
  } as unknown as Anthropic.Beta.BetaMessage;
}

/** A fake API that returns the given answer and remembers each request: the real (paid) API is never called. */
function fakeApi(reply: Anthropic.Beta.BetaMessage | Error) {
  const requests: ClaudeRequest[] = [];
  const call: ClaudeCaller = async (request) => {
    requests.push(request);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { call, requests };
}

const CARD = JSON.stringify({ title: "Appeler le plombier", description: "Fuite sous l'évier", dueDate: "2026-12-18" });

describe("createClaudeAssistant (US-6.3)", () => {
  it("turns the sentence into a card, with what the user already filled in winning", async () => {
    const api = fakeApi(answer(CARD));
    const assistant = createClaudeAssistant(QUESTIONS, { call: api.call, now: SATURDAY, model: "claude-opus-5-5" });
    const turn = await assistant.reply("  appeler le plombier avant vendredi ", { description: "Ma description" });
    expect(turn.draft).toEqual({ title: "Appeler le plombier", description: "Ma description", dueDate: "2026-12-18" });
    expect(turn.missingFields).toEqual([]);
    expect(api.requests[0].messages).toEqual([{ role: "user", content: "Sentence: appeler le plombier avant vendredi" }]);
    expect(api.requests[0].system).toContain("2026-12-12");
  });

  it("asks the questions of the fields Claude left empty", async () => {
    const api = fakeApi(answer(JSON.stringify({ title: "Réserver l'hôtel", description: "", dueDate: "" })));
    const turn = await createClaudeAssistant(QUESTIONS, { call: api.call, now: SATURDAY }).reply("réserver l'hôtel", {});
    expect(turn.missingFields).toEqual(["description", "dueDate"]);
    expect(turn.questions).toEqual({ description: "Détails ?", dueDate: "Pour quand ?" });
  });

  it("tells the tokens used, for the evaluation's cost", async () => {
    const api = fakeApi(answer(CARD));
    const seen: number[] = [];
    await createClaudeAssistant(QUESTIONS, { call: api.call, now: SATURDAY, onUsage: (usage) => seen.push(usage.output_tokens) }).reply("x", {});
    expect(seen).toEqual([80]);
  });

  it("says the answer is unreadable when it is not a card, cut, or refused", async () => {
    for (const reply of [answer("pas du JSON"), answer(CARD, "max_tokens"), answer("", "refusal")]) {
      const assistant = createClaudeAssistant(QUESTIONS, { call: fakeApi(reply).call, now: SATURDAY });
      await expect(assistant.reply("x", {}).catch(classifyAssistantError)).resolves.toBe("invalid");
    }
  });

  it("says the key is the problem when the API refuses it", async () => {
    const refused = new Anthropic.AuthenticationError(401, undefined, "invalid x-api-key", new Headers());
    const assistant = createClaudeAssistant(QUESTIONS, { call: fakeApi(refused).call, now: SATURDAY });
    await expect(assistant.reply("x", {}).catch(classifyAssistantError)).resolves.toBe("apiKey");
  });

  it("says the key is missing instead of calling the API without one", async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      const assistant = createClaudeAssistant(QUESTIONS, { now: SATURDAY });
      await expect(assistant.reply("x", {}).catch(classifyAssistantError)).resolves.toBe("apiKey");
    } finally {
      if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    }
  });

  it("keeps the unexpected errors as failed (details in the server log)", async () => {
    const assistant = createClaudeAssistant(QUESTIONS, { call: fakeApi(new Error("réseau")).call, now: SATURDAY });
    await expect(assistant.reply("x", {}).catch(classifyAssistantError)).resolves.toBe("failed");
  });
});

describe("buildClaudeRequest", () => {
  it("imposes the card's JSON shape, a short thinking and a capped answer", () => {
    const request = buildClaudeRequest("claude-opus-5-5", "2026-12-12", "x");
    expect(request.output_config?.format?.type).toBe("json_schema");
    expect(request.output_config?.effort).toBe("low");
    expect(request.max_tokens).toBeLessThanOrEqual(2000);
  });

  it("lets the API retry a declined sentence on another model, except with Haiku which has none", () => {
    expect(buildClaudeRequest("claude-opus-5-5", "2026-12-12", "x")).toMatchObject({ fallbacks: "default" });
    expect(buildClaudeRequest("claude-haiku-5-5", "2026-12-12", "x")).not.toHaveProperty("fallbacks");
  });
});

describe("readClaudeModel", () => {
  it("uses ASSISTANT_MODEL, or Opus 5.5 by default", () => {
    expect(readClaudeModel({})).toBe(DEFAULT_CLAUDE_MODEL);
    expect(readClaudeModel({ ASSISTANT_MODEL: " claude-haiku-5-5 " })).toBe("claude-haiku-5-5");
  });
});

describe("resolveAssistantProvider with the Claude API (US-6.3)", () => {
  it("uses the API when asked, on the computer and on the online app with accounts", () => {
    expect(resolveAssistantProvider({ LLM_PROVIDER: "claude" })).toBe("claude");
    expect(resolveAssistantProvider({ LLM_PROVIDER: "claude", DATA_PROVIDER: "supabase", VERCEL: "1" })).toBe("claude");
  });

  it("never uses the paid API on the public demo, where any visitor could spend", () => {
    expect(() => resolveAssistantProvider({ LLM_PROVIDER: "claude", VERCEL: "1" })).toThrow(/jamais sur la démo/);
    expect(() => resolveAssistantProvider({ LLM_PROVIDER: "claude", DATA_PROVIDER: "mock", VERCEL: "1" })).toThrow(/démo/);
  });
});
