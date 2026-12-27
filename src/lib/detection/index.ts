import type { AssistantUsageCounter } from "@/core/assistant-limit";
import type { MailTaskDetector } from "@/core/mail-detection";
import type { Locale } from "@/i18n/routing";
import { readDailyLimit } from "@/core/assistant-limit";
import { resolveAssistantProvider } from "@/lib/assistant";
import { getUsageCounter } from "@/lib/assistant/usage";
import { detectSampleTasks } from "@/mocks/proposals";
import { createClaudeDetector } from "./claude";
import { createClaudeCodeDetector } from "./claude-code";

/** The environment variables this module reads (a parameter, so tests can pass their own). */
type DetectionEnv = Record<string, string | undefined>;

/**
 * True when "Chercher dans mes mails" may be shown (US-7.2):
 * - not on the demo (DATA_PROVIDER=mock): its inbox already is the sample detector's answer;
 * - online (Vercel), only the real thing (US-7.6): the Claude API (Claude Code only runs on the computer, D25)
 *   and Gmail, whose connection is kept in Supabase. No sample emails scanned into a real account;
 * - on the computer, an assistant is set: the sample one (mock), Claude Code or the Claude API (US-7.4). Without one (none), no button;
 * - never the sample assistant on a real mailbox: it only knows the sample emails, so it would propose nothing and
 *   yet mark every real email as analysed, and no later scan would look at them again.
 */
export function isMailScanAvailable(env: DetectionEnv = process.env): boolean {
  if ((env.DATA_PROVIDER ?? "mock") === "mock") return false;
  try {
    const provider = resolveAssistantProvider(env);
    if (env.VERCEL) return provider === "claude" && env.MAIL_PROVIDER === "gmail";
    if (provider === "mock") return (env.MAIL_PROVIDER ?? "mock") === "mock";
    return provider !== "none";
  } catch {
    return false; // a wrong LLM_PROVIDER hides the button instead of breaking the inbox
  }
}

/**
 * Builds the detector picked by LLM_PROVIDER, like the assistant. Server-side only.
 * `counter`: the daily scan (US-7.7) has nobody signed in, so it brings its own way to count the paid call.
 */
export function getMailTaskDetector(
  today: string,
  locale: Locale,
  env: DetectionEnv = process.env,
  counter?: AssistantUsageCounter,
): MailTaskDetector {
  const provider = resolveAssistantProvider(env);
  switch (provider) {
    case "mock":
      return { detect: async (mails) => detectSampleTasks(mails, today, locale) };
    case "claude-code":
      return createClaudeCodeDetector();
    case "claude":
      // Paid per scan: one call, counted in the same daily cap as the cards (ASSISTANT_DAILY_LIMIT).
      return createClaudeDetector({ counter: counter ?? getUsageCounter(env), max: readDailyLimit(env) });
    case "none":
      throw new Error("Aucun détecteur de tâches pour LLM_PROVIDER=none (claude, claude-code ou mock).");
  }
}
