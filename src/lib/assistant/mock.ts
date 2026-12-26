import { buildTurn, type AssistantQuestions, type AssistantTurn, type TaskAssistant } from "@/core/assistant";
import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import type { TaskDraft } from "@/core/task";
import { extractDatePhrase } from "./date-phrase";

/**
 * Fake assistant with no AI, used by the public demo: it moves the date of the sentence to the due date
 * and keeps the rest as the title (US-19.4). Enough to show the promise, and to build and test the UI, for free.
 * The questions are passed in, so the mock speaks the interface language without knowing it.
 */
export function createMockAssistant(questions: AssistantQuestions, now: () => Date = () => new Date()): TaskAssistant {
  return {
    async reply(message: string, draft: TaskDraft): Promise<AssistantTurn> {
      const { dueDate, rest } = extractDatePhrase(message, todayIn(APP_TIME_ZONE, now()));
      const updated: TaskDraft = { ...draft };
      if (!draft.title?.trim() && rest) updated.title = rest;
      if (dueDate) updated.dueDate = dueDate;
      return buildTurn(updated, questions);
    },
  };
}
