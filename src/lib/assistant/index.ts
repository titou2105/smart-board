import type { TaskAssistant } from "@/core/assistant";
import { createMockAssistant, type AssistantQuestions } from "./mock";

export type { AssistantQuestions } from "./mock";

export const ASSISTANT_PROVIDERS = ["none", "mock", "claude"] as const;
export type AssistantProvider = (typeof ASSISTANT_PROVIDERS)[number];

/**
 * Which assistant the app uses (D25). LLM_PROVIDER wins when it is set; otherwise:
 * - the real online tasks (DATA_PROVIDER=supabase): none, no assistant before the Claude API (US-6.3);
 * - everywhere else (demo, local file): the free mock.
 */
export function resolveAssistantProvider(env: Record<string, string | undefined>): AssistantProvider {
  const provider = env.LLM_PROVIDER?.trim();
  if (provider) {
    if ((ASSISTANT_PROVIDERS as readonly string[]).includes(provider)) return provider as AssistantProvider;
    throw new Error(`LLM_PROVIDER inconnu : "${provider}". Valeurs possibles : ${ASSISTANT_PROVIDERS.join(", ")}.`);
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

/**
 * Builds the assistant picked by resolveAssistantProvider, speaking the interface language (D27).
 * Server-side only: the future Claude implementations will need a secret key or the local Claude Code.
 */
export function getTaskAssistant(questions: AssistantQuestions): TaskAssistant {
  const provider = resolveAssistantProvider(process.env);
  switch (provider) {
    case "mock":
      return createMockAssistant(questions);
    case "none":
      throw new Error("Aucun assistant n'est disponible (LLM_PROVIDER=none).");
    case "claude":
      // Planned with US-6.5 (Claude Code, local) and US-6.3 (Claude API). A clear error beats a silent fallback to mock.
      throw new Error("LLM_PROVIDER=claude n'est pas encore implémenté (voir US-6.5). Utilise LLM_PROVIDER=mock.");
  }
}
