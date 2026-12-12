import { findMissingFields, isIsoDate, REQUIRED_FIELDS, type RequiredField, type TaskDraft } from "./task";

/**
 * Contract of the assistant that turns a sentence into a complete card.
 * The app only knows this interface; the implementation (mock or Claude)
 * is picked by the LLM_PROVIDER environment variable.
 */
export interface AssistantTurn {
  /** The draft, enriched with what the assistant understood. */
  draft: TaskDraft;
  /** Required fields still missing after this turn. */
  missingFields: RequiredField[];
  /** The next question to ask the user, or null when the draft is complete. */
  question: string | null;
}

export interface TaskAssistant {
  /**
   * Reads the user's message and updates the draft.
   * Asynchronous even for the mock: the real assistant will go through the network.
   */
  reply(message: string, draft: TaskDraft): Promise<AssistantTurn>;
}

/** The question asked for each missing field, already in the interface language (D27, from messages/). */
export type AssistantQuestions = Record<RequiredField, string>;

/**
 * Builds the turn shown to the user from a draft: what is still missing and the question for the first gap.
 * The questions come from messages/, never from the AI, so they are always in the interface language (D27).
 */
export function buildTurn(draft: TaskDraft, questions: AssistantQuestions): AssistantTurn {
  const missingFields = findMissingFields(draft);
  return { draft, missingFields, question: missingFields.length > 0 ? questions[missingFields[0]] : null };
}

/** Longest text kept per field: an AI answer must not fill the card with a whole essay. */
const MAX_FIELD_LENGTH = { title: 200, description: 2000, dueDate: 10 } as const;

export class InvalidAssistantReplyError extends Error {
  constructor(reason: string) {
    super(`Réponse de l'assistant illisible : ${reason}`);
    this.name = "InvalidAssistantReplyError";
  }
}

/**
 * Checks what an AI returned before it reaches the card (US-6.5): it comes from outside, so it is not trusted.
 * - not an object, or a field that is not text: the whole answer is refused (error);
 * - an empty field, a date that is not a real YYYY-MM-DD date: the field is left out, so the user is asked for it;
 * - unknown keys are ignored; text is trimmed and cut to a sane length.
 */
export function parseAssistantDraft(raw: unknown): TaskDraft {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new InvalidAssistantReplyError("ce n'est pas un objet");
  }
  const source = raw as Record<string, unknown>;
  const draft: TaskDraft = {};
  for (const field of REQUIRED_FIELDS) {
    const value = source[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") throw new InvalidAssistantReplyError(`le champ ${field} n'est pas du texte`);
    const text = value.trim().slice(0, MAX_FIELD_LENGTH[field]);
    if (!text) continue;
    if (field === "dueDate" && !isIsoDate(text)) continue;
    draft[field] = text;
  }
  return draft;
}
