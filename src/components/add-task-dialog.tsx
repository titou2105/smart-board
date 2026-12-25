"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { askAssistant, createAssistantTask, createTask, type AskAssistantResult, type PreparedCard, type SavedTask } from "@/app/[locale]/actions";
import { useNotice } from "@/components/notice";
import { SHEET_CLASS } from "@/components/task-detail-dialog";
import { TaskForm, type TaskFormLabels } from "@/components/task-form";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

/** Texts of the "one sentence" step (US-6.1). Absent when no assistant is available (D25). */
export interface AssistantLabels {
  sentenceLabel: string;
  sentencePlaceholder: string;
  prepare: string;
  preparing: string;
  manual: string;
  /** "Continuer à la main" after a failure: the empty form, with the sentence as title (US-6.6). */
  continueManually: string;
  /** Back from the pre-filled card to the sentence, kept as typed (US-6.2). */
  editSentence: string;
  /** The sentence between the quotation marks of the language; "#" is replaced by the sentence. */
  quotedSentence: string;
  errors: Record<Extract<AskAssistantResult, { ok: false }>["error"], string>;
}

const BUTTON = "inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-4 font-semibold disabled:opacity-60 sm:flex-none";
const EMPTY_CARD = { title: "", description: "", dueDate: "" };

/** Errors about the sentence itself: the user fixes the sentence. The others are the assistant failing (US-6.6). */
const SENTENCE_ERRORS: ReadonlySet<string> = new Set(["required", "tooLong"]);

/**
 * "Add a task" (US-2.2): same sheet and same form as the detail, with the category in addition.
 * With an assistant (US-6.1, D26): first one sentence, then the same form pre-filled with what the assistant
 * understood, the missing fields highlighted with its question under each, and its guesses tagged so they can be
 * corrected (US-6.2). Nothing is saved before "Enregistrer": closing at any step creates no card.
 * Opened by ?new=1 in the URL, like the detail, so the phone's Back button closes it.
 */
export function AddTaskDialog({
  heading,
  close,
  closeHref,
  labels,
  assistant,
}: {
  heading: string;
  close: string;
  closeHref: string;
  labels: TaskFormLabels;
  assistant?: AssistantLabels;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  // null: the sentence step is shown; "manual": the form typed by hand; a turn: the card pre-filled by the assistant.
  const [card, setCard] = useState<PreparedCard | "manual" | null>(assistant ? null : "manual");
  // After an assistant failure, the sentence becomes the title of the form typed by hand (US-6.6).
  const [manualTitle, setManualTitle] = useState("");
  // Kept here, not in the sentence step: "Modifier ma phrase" brings it back as typed (US-6.2).
  const [sentence, setSentence] = useState("");

  // Layout effect: the sheet opens before the children's effects run. showModal() puts the focus on the
  // first button (✕); opened later, it would take the focus away from the sentence field, and Enter would close.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = useCallback(() => dialogRef.current?.close(), []);
  const notify = useNotice();
  const onSaved = useCallback(
    (task?: SavedTask) => {
      dialogRef.current?.close(); // first: the message cannot be read behind an open dialog
      if (task) notify({ kind: "added", task });
    },
    [notify],
  );
  // Closing (Escape, ✕, Annuler, click outside, or after saving) removes ?new= from the URL.
  const onClose = () => router.replace(closeHref, { scroll: false });

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) closeDialog(); // click on the dimmed backdrop
      }}
      aria-labelledby="add-task-title"
      className={SHEET_CLASS}
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id="add-task-title" className="pt-2 text-xl font-semibold">
            {heading}
          </h2>
          <button type="button" onClick={closeDialog} aria-label={close} className="grid size-11 shrink-0 place-items-center rounded-md bg-secondary">
            ✕
          </button>
        </div>
        {card === null ? (
          assistant && (
            <SentenceStep
              sentence={sentence}
              onSentenceChange={setSentence}
              labels={assistant}
              cancel={labels.cancel}
              onCard={setCard}
              onManual={(title) => {
                setManualTitle(title);
                setCard("manual");
              }}
              onCancel={closeDialog}
            />
          )
        ) : card === "manual" ? (
          <TaskForm action={createTask} initial={{ ...EMPTY_CARD, title: manualTitle }} labels={labels} onCancel={closeDialog} onSaved={onSaved} />
        ) : (
          <>
            {assistant && (
              <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                <span className="min-w-0 break-words italic">{assistant.quotedSentence.replace("#", () => sentence.trim())}</span>
                <button
                  type="button"
                  onClick={() => setCard(null)}
                  className="min-h-11 font-semibold text-foreground underline underline-offset-4"
                >
                  {assistant.editSentence}
                </button>
              </p>
            )}
            <TaskForm
              action={createAssistantTask}
              initial={{ ...EMPTY_CARD, ...card.draft }}
              highlight={card.missingFields}
              assistant={card}
              labels={labels}
              onCancel={closeDialog}
              onSaved={onSaved}
            />
          </>
        )}
      </div>
    </dialog>
  );
}

/** "Dis ta tâche en une phrase" (US-6.1): sends the sentence to the assistant, never saves anything. */
function SentenceStep({
  sentence,
  onSentenceChange,
  labels,
  cancel,
  onCard,
  onManual,
  onCancel,
}: {
  sentence: string;
  onSentenceChange: (sentence: string) => void;
  labels: AssistantLabels;
  cancel: string;
  onCard: (card: PreparedCard) => void;
  /** Opens the form typed by hand, its title pre-filled with the given text. */
  onManual: (title: string) => void;
  onCancel: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The assistant failed: the sentence is offered as the title of the form typed by hand (US-6.6).
  const [assistantFailed, setAssistantFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  function prepare() {
    setError(null); // a new try clears the previous message
    setAssistantFailed(false);
    startTransition(async () => {
      const result = await attempt(() => askAssistant(sentence), { ok: false, error: "failed" } as const);
      if (result.ok) return onCard(result.turn);
      setError(labels.errors[result.error]);
      // No card is created: the user keeps the sentence and can go on by hand.
      if (!SENTENCE_ERRORS.has(result.error)) setAssistantFailed(true);
    });
  }

  return (
    <form action={prepare} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="task-sentence" className="text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase">
          {labels.sentenceLabel}
        </label>
        {/* text-lg on phones: iPhone Safari zooms into any field under 16px (US-5.3). */}
        {/* Controlled field: a form action empties the form once sent, and the sentence must stay there to try again. */}
        <input
          ref={inputRef}
          id="task-sentence"
          name="sentence"
          value={sentence}
          onChange={(event) => onSentenceChange(event.target.value)}
          maxLength={500}
          enterKeyHint="send"
          autoComplete="off"
          placeholder={labels.sentencePlaceholder}
          aria-invalid={!!error}
          aria-describedby={error ? "task-sentence-error" : undefined}
          className={cn(
            "min-h-11 w-full rounded-md border border-muted-foreground bg-background px-3 py-2 text-lg sm:text-base focus-visible:outline-2 focus-visible:outline-ring",
            error && "border-destructive",
          )}
        />
        {error && (
          <p id="task-sentence-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {assistantFailed && (
          <button type="button" onClick={() => onManual(sentence.trim())} className={cn(BUTTON, "mt-1 self-start bg-secondary")}>
            {labels.continueManually}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={cn(BUTTON, "bg-primary text-primary-foreground")}>
          {pending ? labels.preparing : labels.prepare}
        </button>
        <button type="button" onClick={onCancel} className={cn(BUTTON, "bg-secondary")}>
          {cancel}
        </button>
      </div>
      {/* Always there, even empty: a screen reader only reads what changes inside a region it already knows. */}
      <p role="status" className="sr-only">
        {pending ? labels.preparing : ""}
      </p>
      <button type="button" onClick={() => onManual("")} className="min-h-11 self-start text-sm font-semibold text-muted-foreground underline underline-offset-4">
        {labels.manual}
      </button>
    </form>
  );
}
