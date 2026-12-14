import type { MailTaskDetector } from "@/core/mail-detection";
import type { Locale } from "@/i18n/routing";
import { resolveAssistantProvider } from "@/lib/assistant";
import { detectSampleTasks } from "@/mocks/proposals";
import { createClaudeCodeDetector } from "./claude-code";

/** The environment variables this module reads (a parameter, so tests can pass their own). */
type DetectionEnv = Record<string, string | undefined>;

/**
 * True when "Relever mes mails" may be shown (US-7.2):
 * - not on the demo (DATA_PROVIDER=mock): its inbox already is the sample detector's answer;
 * - not online (Vercel): proposals live in a local file (D30), and Claude Code only runs on the computer (D25);
 * - an assistant is set: the sample one (mock) or Claude Code. Without one (none, or the API not built yet), no button.
 */
export function isMailScanAvailable(env: DetectionEnv = process.env): boolean {
  if ((env.DATA_PROVIDER ?? "mock") === "mock" || env.VERCEL) return false;
  try {
    const provider = resolveAssistantProvider(env);
    return provider === "mock" || provider === "claude-code";
  } catch {
    return false; // a wrong LLM_PROVIDER hides the button instead of breaking the inbox
  }
}

/** Builds the detector picked by LLM_PROVIDER, like the assistant. Server-side only. */
export function getMailTaskDetector(today: string, locale: Locale, env: DetectionEnv = process.env): MailTaskDetector {
  const provider = resolveAssistantProvider(env);
  switch (provider) {
    case "mock":
      return { detect: async (mails) => detectSampleTasks(mails, today, locale) };
    case "claude-code":
      return createClaudeCodeDetector();
    case "none":
    case "claude":
      throw new Error(`Aucun détecteur de tâches pour LLM_PROVIDER=${provider} (claude-code ou mock en local).`);
  }
}
