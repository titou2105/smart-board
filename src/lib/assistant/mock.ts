import type { AssistantTurn, TaskAssistant } from "@/core/assistant";
import { findMissingFields, type RequiredField, type TaskDraft } from "@/core/task";

/** The question asked for each missing field, already in the interface language (D27, from messages/). */
export type AssistantQuestions = Record<RequiredField, string>;

/**
 * Fake assistant with no AI: it fills the first missing field with the user's
 * message, then asks for the next one. Enough to build and test the UI for free.
 * The questions are passed in, so the mock speaks the interface language without knowing it.
 */
export function createMockAssistant(questions: AssistantQuestions): TaskAssistant {
  return {
    async reply(message: string, draft: TaskDraft): Promise<AssistantTurn> {
      const answer = message.trim();
      const [firstMissing] = findMissingFields(draft);
      const updated: TaskDraft = firstMissing && answer ? { ...draft, [firstMissing]: answer } : draft;

      const missingFields = findMissingFields(updated);
      return {
        draft: updated,
        missingFields,
        question: missingFields.length > 0 ? questions[missingFields[0]] : null,
      };
    },
  };
}
