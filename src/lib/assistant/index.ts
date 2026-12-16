import type { AssistantQuestions, TaskAssistant } from "@/core/assistant";
import { readDailyLimit, withDailyLimit } from "@/core/assistant-limit";
import { createClaudeAssistant } from "./claude";
import { createClaudeCodeAssistant } from "./claude-code";
import { createMockAssistant } from "./mock";
import { getUsageCounter } from "./usage";

export type { AssistantQuestions } from "@/core/assistant";

/** "claude-code": the local Claude Code (US-6.5). "claude": the Claude API, paid, behind a daily cap (US-6.3). */
export const ASSISTANT_PROVIDERS = ["none", "mock", "claude-code", "claude"] as const;
export type AssistantProvider = (typeof ASSISTANT_PROVIDERS)[number];

/**
 * True on the online app. Vercel sets VERCEL=1 on its servers, never on the computer.
 * There, `claude` does not exist and would use Thomas's own subscription: Claude Code is refused (D25).
 * Only Vercel is detected: another host would need its own check here.
 */
function isOnline(env: Record<string, string | undefined>): boolean {
  return !!env.VERCEL;
}

/**
 * Which assistant the app uses (D25). LLM_PROVIDER wins when it is set; otherwise:
 * - the real online tasks (DATA_PROVIDER=supabase): none, the paid Claude API is only used when asked for (US-6.3);
 * - everywhere else (demo, local file): the free mock.
 */
export function resolveAssistantProvider(env: Record<string, string | undefined>): AssistantProvider {
  const provider = env.LLM_PROVIDER?.trim();
  if (provider) {
    if (!(ASSISTANT_PROVIDERS as readonly string[]).includes(provider)) {
      throw new Error(`LLM_PROVIDER inconnu : "${provider}". Valeurs possibles : ${ASSISTANT_PROVIDERS.join(", ")}.`);
    }
    if (provider === "claude-code" && isOnline(env)) {
      throw new Error("LLM_PROVIDER=claude-code ne marche qu'avec l'app lancée sur l'ordinateur, jamais en ligne (D25).");
    }
    // Online, the paid API only serves signed-in accounts: never the public demo, where any visitor could spend.
    if (provider === "claude" && isOnline(env) && env.DATA_PROVIDER !== "supabase") {
      throw new Error("LLM_PROVIDER=claude en ligne demande DATA_PROVIDER=supabase (comptes connectés) : jamais sur la démo.");
    }
    return provider as AssistantProvider;
  }
  return env.DATA_PROVIDER === "supabase" ? "none" : "mock";
}

/** True when the app may show the "Prepare the card" step (the button is hidden otherwise, D25). */
export function isAssistantAvailable(): boolean {
  try {
    return resolveAssistantProvider(process.env) !== "none";
  } catch {
    return false; // a wrong LLM_PROVIDER hides the assistant instead of breaking the "Add a task" sheet
  }
}

/** True when the cards prepared by the assistant really come from an AI: they are saved with the "Assistant" origin. */
export function isRealAssistant(): boolean {
  try {
    const provider = resolveAssistantProvider(process.env);
    return provider === "claude-code" || provider === "claude";
  } catch {
    return false;
  }
}

/**
 * Builds the assistant picked by resolveAssistantProvider, speaking the interface language (D27).
 * Server-side only: Claude Code runs on the computer, the Claude API needs a secret key.
 */
export function getTaskAssistant(questions: AssistantQuestions): TaskAssistant {
  const provider = resolveAssistantProvider(process.env);
  switch (provider) {
    case "mock":
      return createMockAssistant(questions);
    case "claude-code":
      return createClaudeCodeAssistant(questions);
    case "none":
      throw new Error("Aucun assistant n'est disponible (LLM_PROVIDER=none).");
    case "claude":
      // Paid per call: behind the daily cap (ASSISTANT_DAILY_LIMIT, 30 by default).
      return withDailyLimit(createClaudeAssistant(questions), getUsageCounter(), readDailyLimit(process.env));
  }
}
