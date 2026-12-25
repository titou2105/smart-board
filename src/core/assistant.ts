import { CARD_FIELDS, findMissingFields, isIsoDate, type CardField, type RequiredField, type TaskDraft } from "./task";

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
  /**
   * One question per missing field, shown under that field on the card (D26, US-6.2):
   * all the questions at once, not one after the other. Empty when the draft is complete.
   */
  questions: Partial<Record<RequiredField, string>>;
  /** Fields the assistant filled itself: the user checks them, and can correct them, before saving (US-6.2). */
  deducedFields: CardField[];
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
 * Builds the turn shown to the user from a draft: what is still missing, the question for each gap,
 * and what the assistant filled itself. The questions come from messages/, never from the AI,
 * so they are always in the interface language (D27). An empty description is neither missing nor deduced (US-19.6).
 */
export function buildTurn(draft: TaskDraft, questions: AssistantQuestions): AssistantTurn {
  const missingFields = findMissingFields(draft);
  const asked: Partial<Record<RequiredField, string>> = {};
  for (const field of missingFields) asked[field] = questions[field];
  const deducedFields = CARD_FIELDS.filter((field) => draft[field]?.trim() && !(missingFields as CardField[]).includes(field));
  return { draft, missingFields, questions: asked, deducedFields };
}

/** Longest text kept per field: an AI answer must not fill the card with a whole essay. */
export const MAX_FIELD_LENGTH = { title: 200, description: 2000, dueDate: 10 } as const;

/**
 * Why the assistant could not prepare a card (US-6.6), so the user gets a clear message instead of "it failed":
 * - absent: the assistant cannot be reached (e.g. the `claude` program is not installed);
 * - timeout: it took too long and was stopped;
 * - invalid: it answered, but the answer cannot be read as a card;
 * - auth: its sign-in has expired (Claude Code);
 * - apiKey: the Claude API key is missing or refused (US-6.3);
 * - limit: the daily cap on the paid assistant is reached (US-6.3).
 */
export const ASSISTANT_FAILURES = ["absent", "timeout", "invalid", "auth", "apiKey", "limit"] as const;
export type AssistantFailure = (typeof ASSISTANT_FAILURES)[number];

/** An assistant failure whose cause is known. The message stays in the server log; the user sees the kind. */
export class AssistantError extends Error {
  constructor(
    readonly kind: AssistantFailure,
    message: string,
  ) {
    super(message);
    this.name = "AssistantError";
  }
}

export class InvalidAssistantReplyError extends AssistantError {
  constructor(reason: string) {
    super("invalid", `Réponse de l'assistant illisible : ${reason}`);
    this.name = "InvalidAssistantReplyError";
  }
}

/** The kind of any error thrown by an assistant; "failed" when its cause is unknown. */
export function classifyAssistantError(error: unknown): AssistantFailure | "failed" {
  return error instanceof AssistantError ? error.kind : "failed";
}

/**
 * Checks what an AI returned before it reaches the card (US-6.5): it comes from outside, so it is not trusted.
 * - not an object, or a field that is not text: the whole answer is refused (error);
 * - an empty field, a date that is not a real YYYY-MM-DD date: the field is left out, so the user is asked for it if required;
 * - unknown keys are ignored; text is trimmed and cut to a sane length.
 */
export function parseAssistantDraft(raw: unknown): TaskDraft {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new InvalidAssistantReplyError("ce n'est pas un objet");
  }
  const source = raw as Record<string, unknown>;
  const draft: TaskDraft = {};
  for (const field of CARD_FIELDS) {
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
