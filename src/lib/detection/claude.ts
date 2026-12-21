import type Anthropic from "@anthropic-ai/sdk";
import { takeDailyCall, type AssistantUsageCounter } from "@/core/assistant-limit";
import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import { parseDetectedTasks, type MailTaskDetector } from "@/core/mail-detection";
import {
  classifyApiError,
  createApiCaller,
  readClaudeAnswer,
  readClaudeModel,
  supportsFallbacks,
  type ClaudeCaller,
  type ClaudeRequest,
} from "@/lib/assistant/claude";
import { buildDetectionPrompt, describeMails, DETECTION_SCHEMA, DETECTION_TIMEOUT_MS } from "./claude-code";

/**
 * The detector backed by the Claude API (US-7.4): the same prompt and answer shape as Claude Code,
 * one paid call per scan, counted in the assistant's daily cap. Server-side only (ANTHROPIC_API_KEY).
 */

/**
 * Longest answer, thinking included. A scan reads at most 20 emails (about 1 700 tokens measured for 11 tasks):
 * a wide margin, so a busy inbox is not cut (it would be retried, and billed, at each click),
 * while one scan still costs under half a cent with Haiku 5.5.
 */
const MAX_TOKENS = 8000;

/** Everything the scan sends in one request, kept apart so the tests can check it without calling the API. */
export function buildDetectionRequest(model: string, today: string, mailsText: string): ClaudeRequest {
  return {
    model,
    max_tokens: MAX_TOKENS,
    system: buildDetectionPrompt(today),
    output_config: { effort: "low", format: { type: "json_schema", schema: DETECTION_SCHEMA } },
    messages: [{ role: "user", content: mailsText }],
    ...(supportsFallbacks(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
  };
}

export interface ClaudeDetectorOptions {
  /** Counts the scan in the daily cap, shared with the card assistant. */
  counter: AssistantUsageCounter;
  max: number;
  model?: string;
  call?: ClaudeCaller;
  now?: () => Date;
  /** Told the tokens of the answer: used to measure what a scan costs. */
  onUsage?: (usage: Anthropic.Beta.BetaUsage) => void;
}

export function createClaudeDetector(options: ClaudeDetectorOptions): MailTaskDetector {
  const model = options.model ?? readClaudeModel(process.env);
  const call = options.call ?? createApiCaller(process.env, DETECTION_TIMEOUT_MS);
  const now = options.now ?? (() => new Date());
  return {
    async detect(mails) {
      if (mails.length === 0) return []; // nothing to read: no call, nothing counted
      // Counted before the call: a failed call may still be billed.
      await takeDailyCall(options.counter, options.max);
      const request = buildDetectionRequest(model, todayIn(APP_TIME_ZONE, now()), describeMails(mails));
      let answer: Anthropic.Beta.BetaMessage;
      try {
        answer = await call(request);
      } catch (error) {
        throw classifyApiError(error);
      }
      options.onUsage?.(answer.usage);
      return parseDetectedTasks(readClaudeAnswer(answer), mails);
    },
  };
}
