import { buildTurn, type AssistantQuestions, type AssistantTurn, type TaskAssistant } from "@/core/assistant";
import { findMissingFields, type TaskDraft } from "@/core/task";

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
      return buildTurn(updated, questions);
    },
  };
}
