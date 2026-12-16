import type { TaskAssistant } from "./assistant";
import { REQUIRED_FIELDS, type RequiredField, type TaskDraft } from "./task";

/**
 * Scoring of the assistant against sentences whose expected card is known (US-6.4).
 * Pure logic: the cases live in src/mocks/assistant-eval-cases.ts, the script in scripts/eval-assistant.ts.
 */

/**
 * What a good card looks like for one sentence.
 * - title: keywords that must all appear in the title. A title is free text, so an exact match would be too strict.
 *   One keyword may list alternatives separated by "|" ("compte rendu|compte-rendu").
 * - description: the same kind of keywords, or null when the sentence gives no detail (then the description must be empty:
 *   the assistant must not invent one).
 * - dueDate: the exact YYYY-MM-DD date, or null when the sentence gives no date (then it must be empty).
 */
export interface ExpectedCard {
  title: string[];
  description: string[] | null;
  dueDate: string | null;
}

export interface EvalCase {
  sentence: string;
  expected: ExpectedCard;
}

/** The set of cases, with the day they are read from: "demain" only has one right answer on a fixed day. */
export interface EvalSet {
  /** Reference day, YYYY-MM-DD, given to the assistant as "today". */
  today: string;
  cases: EvalCase[];
}

export type FieldScores = Record<RequiredField, boolean>;

/** Lower case, no accents, single spaces: "Préparer  l'Hôtel" and "preparer l'hotel" compare equal. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // the accents NFD split off the letters
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** True when every keyword (or one of its "|" alternatives) appears in the text. */
export function containsKeywords(text: string, keywords: string[]): boolean {
  const haystack = normalize(text);
  return keywords.every((keyword) => keyword.split("|").some((option) => haystack.includes(normalize(option))));
}

/** Which fields of the draft match the expected card. */
export function scoreDraft(draft: TaskDraft, expected: ExpectedCard): FieldScores {
  const title = draft.title?.trim() ?? "";
  const description = draft.description?.trim() ?? "";
  const dueDate = draft.dueDate?.trim() ?? "";
  return {
    title: title !== "" && containsKeywords(title, expected.title),
    description: expected.description === null ? description === "" : description !== "" && containsKeywords(description, expected.description),
    dueDate: dueDate === (expected.dueDate ?? ""),
  };
}

/** A failed call (timeout, unreadable answer) gets every field wrong: it counts, it is not skipped. */
export const ALL_WRONG: FieldScores = { title: false, description: false, dueDate: false };

export interface EvalSummary {
  cases: number;
  /** Share of correct fields, between 0 and 1, per field. */
  byField: Record<RequiredField, number>;
  /** Share of correct fields over all the fields of all the cases. */
  overall: number;
}

export function summarize(scores: FieldScores[]): EvalSummary {
  const cases = scores.length;
  const rate = (count: number, total: number) => (total === 0 ? 0 : count / total);
  const byField = {} as Record<RequiredField, number>;
  let correct = 0;
  for (const field of REQUIRED_FIELDS) {
    const fieldCorrect = scores.filter((score) => score[field]).length;
    byField[field] = rate(fieldCorrect, cases);
    correct += fieldCorrect;
  }
  return { cases, byField, overall: rate(correct, cases * REQUIRED_FIELDS.length) };
}

/** "85 %" */
export function formatRate(rate: number): string {
  return `${Math.round(rate * 100)} %`;
}

export interface CaseResult {
  sentence: string;
  draft: TaskDraft;
  scores: FieldScores;
  /** Why the assistant failed on this sentence, if it did. */
  error?: string;
}

/**
 * Sends every sentence to the assistant (from an empty card, as in the app) and scores what comes back.
 * `concurrency` calls run at once: a real assistant takes a few seconds per sentence.
 */
export async function runEval(assistant: TaskAssistant, set: EvalSet, concurrency = 1): Promise<CaseResult[]> {
  const results: CaseResult[] = new Array(set.cases.length);
  let next = 0;
  async function worker() {
    while (next < set.cases.length) {
      const index = next++;
      const { sentence, expected } = set.cases[index];
      try {
        const turn = await assistant.reply(sentence, {});
        results[index] = { sentence, draft: turn.draft, scores: scoreDraft(turn.draft, expected) };
      } catch (error) {
        results[index] = { sentence, draft: {}, scores: ALL_WRONG, error: error instanceof Error ? error.message : String(error) };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return results;
}
