import { AssistantError, type TaskAssistant } from "./assistant";

/**
 * Daily cap on the paid assistant (US-6.3): past it, the app says so instead of calling the Claude API.
 * Pure logic: where the count is kept (Supabase online, a file on the computer) is behind AssistantUsageCounter.
 */

/** Cards the paid assistant may prepare per day (per account online) when ASSISTANT_DAILY_LIMIT is not set. */
export const DEFAULT_DAILY_LIMIT = 30;

/** Counts the calls of the day. */
export interface AssistantUsageCounter {
  /** Counts one more call and returns true, or returns false (and counts nothing) once `max` calls were made today. */
  take(max: number): Promise<boolean>;
}

/** ASSISTANT_DAILY_LIMIT as a whole number of at least 0; a typo falls back to the default rather than to "no cap". */
export function readDailyLimit(env: Record<string, string | undefined>): number {
  const raw = env.ASSISTANT_DAILY_LIMIT?.trim();
  if (!raw) return DEFAULT_DAILY_LIMIT;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_DAILY_LIMIT;
}

/** The assistant, behind the daily cap: the count is taken before the call, so a failed call still counts (it may be billed). */
export function withDailyLimit(assistant: TaskAssistant, counter: AssistantUsageCounter, max: number): TaskAssistant {
  return {
    async reply(message, draft) {
      await takeDailyCall(counter, max);
      return assistant.reply(message, draft);
    },
  };
}

/**
 * Counts one paid call, or throws the "limit" error once the cap is reached. Shared by the card assistant and
 * the mail scan (US-7.4): both spend the same budget.
 */
export async function takeDailyCall(counter: AssistantUsageCounter, max: number): Promise<void> {
  if (!(await counter.take(max))) {
    throw new AssistantError("limit", `Plafond de ${max} appels à l'assistant atteint pour aujourd'hui.`);
  }
}

/** A counter kept in memory: for the tests. `day()` tells when the count starts again. */
export function createMemoryUsageCounter(day: () => string): AssistantUsageCounter {
  let current = { day: "", calls: 0 };
  return {
    async take(max) {
      const today = day();
      if (current.day !== today) current = { day: today, calls: 0 };
      if (current.calls >= max) return false;
      current.calls += 1;
      return true;
    },
  };
}
