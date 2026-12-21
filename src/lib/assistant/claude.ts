import Anthropic from "@anthropic-ai/sdk";
import {
  AssistantError,
  buildTurn,
  InvalidAssistantReplyError,
  parseAssistantDraft,
  type AssistantQuestions,
  type AssistantTurn,
  type TaskAssistant,
} from "@/core/assistant";
import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import type { TaskDraft } from "@/core/task";
import { buildSystemPrompt, CARD_SCHEMA } from "./claude-code";

/**
 * The assistant backed by the Claude API (US-6.3): the one that works online, billed per call.
 * Server-side only: ANTHROPIC_API_KEY is read here, at call time, and never leaves the server.
 */

/**
 * The model used when ASSISTANT_MODEL is not set. Haiku 5.5: same score as Opus 5.5 on the 20-sentence
 * evaluation (97 %), about 30 times cheaper per card (decision of 2026-12-18).
 */
export const DEFAULT_CLAUDE_MODEL = "claude-haiku-5-5";

/**
 * Longest answer, thinking included. A card is about 100 tokens: this leaves room to think,
 * and caps what one call can cost (about 4 cents with Opus 5.5, far less with Haiku).
 */
const MAX_TOKENS = 2000;

/** Same wait as Claude Code (US-6.6): past it, the user is told and goes on by hand. */
const TIMEOUT_MS = 60_000;

/** The request sent for one sentence, kept apart so the tests can check it without calling the API. */
export type ClaudeRequest = Anthropic.Beta.MessageCreateParamsNonStreaming;

/** Sends one request to the API. Passed in so the tests use a fake API, never the real (paid) one. */
export type ClaudeCaller = (request: ClaudeRequest) => Promise<Anthropic.Beta.BetaMessage>;

export interface ClaudeAssistantOptions {
  model?: string;
  call?: ClaudeCaller;
  now?: () => Date;
  /** Told the tokens of each answer: the evaluation script prints what the run cost. */
  onUsage?: (usage: Anthropic.Beta.BetaUsage) => void;
}

/** ASSISTANT_MODEL, or the default model. */
export function readClaudeModel(env: Record<string, string | undefined>): string {
  return env.ASSISTANT_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;
}

/** Haiku has no server-side fallback model; the larger models do. */
export function supportsFallbacks(model: string): boolean {
  return !model.includes("haiku");
}

/**
 * One sentence in, one card out: the JSON shape is imposed by the API (structured outputs),
 * thinking is kept short (effort "low": a to-do sentence is easy).
 */
export function buildClaudeRequest(model: string, today: string, message: string): ClaudeRequest {
  return {
    model,
    max_tokens: MAX_TOKENS,
    system: buildSystemPrompt(today),
    output_config: { effort: "low", format: { type: "json_schema", schema: CARD_SCHEMA } },
    messages: [{ role: "user", content: `Sentence: ${message.trim()}` }],
    // If the model declines a sentence, the API retries it on another model by itself.
    ...(supportsFallbacks(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
  };
}

/** The card in the answer, or an error that says why there is none. */
export function readClaudeAnswer(message: Anthropic.Beta.BetaMessage): unknown {
  if (message.stop_reason === "refusal") throw new InvalidAssistantReplyError("Claude a refusé de répondre");
  if (message.stop_reason === "max_tokens") throw new InvalidAssistantReplyError("réponse coupée (trop longue)");
  const text = message.content.find((block) => block.type === "text");
  if (!text || text.type !== "text") throw new InvalidAssistantReplyError("aucun texte dans la réponse");
  try {
    return JSON.parse(text.text);
  } catch {
    throw new InvalidAssistantReplyError("la réponse n'est pas du JSON");
  }
}

/**
 * The real API. The key is required on purpose: no silent fallback to another sign-in on the computer.
 * `timeoutMs`: one sentence gets the card's wait; a mail scan (US-7.4) gets longer.
 */
export function createApiCaller(env: Record<string, string | undefined>, timeoutMs: number = TIMEOUT_MS): ClaudeCaller {
  return async (request) => {
    const apiKey = env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) throw new AssistantError("apiKey", "ANTHROPIC_API_KEY est vide (.env.local, ou les variables de Vercel).");
    // No automatic retry: the daily cap counts one call, so the API must not bill several behind it.
    const client = new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 0 });
    return client.beta.messages.create(request);
  };
}

/** Turns the SDK's errors into the kinds the user is shown (US-6.6); the others stay "failed", details in the log. */
export function classifyApiError(error: unknown): unknown {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new AssistantError("apiKey", `Clé de l'API Claude refusée : ${error.message}`);
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new AssistantError("timeout", "API Claude arrêtée : pas de réponse dans le temps imparti.");
  }
  return error;
}

export function createClaudeAssistant(questions: AssistantQuestions, options: ClaudeAssistantOptions = {}): TaskAssistant {
  const model = options.model ?? readClaudeModel(process.env);
  const call = options.call ?? createApiCaller(process.env);
  const now = options.now ?? (() => new Date());
  return {
    async reply(message: string, draft: TaskDraft): Promise<AssistantTurn> {
      const today = todayIn(APP_TIME_ZONE, now());
      let answer: Anthropic.Beta.BetaMessage;
      try {
        answer = await call(buildClaudeRequest(model, today, message));
      } catch (error) {
        throw classifyApiError(error);
      }
      options.onUsage?.(answer.usage);
      const understood = parseAssistantDraft(readClaudeAnswer(answer));
      // What the user already filled in wins over what Claude understood.
      return buildTurn({ ...understood, ...draft }, questions);
    },
  };
}
