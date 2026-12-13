"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { askAssistant, createAssistantTask, createTask, type AskAssistantResult, type PreparedCard } from "@/app/[locale]/actions";
import { SHEET_CLASS } from "@/components/task-detail-dialog";
import { TaskForm, type TaskFormLabels } from "@/components/task-form";
import { cn } from "@/lib/utils";

/** Texts of the "one sentence" step (US-6.1). Absent when no assistant is available (D25). */
export interface AssistantLabels {
  sentenceLabel: string;
  sentencePlaceholder: string;
  prepare: string;
  preparing: string;
  manual: string;
  says: string;
  errors: Record<Extract<AskAssistantResult, { ok: false }>["error"], string>;
}

const BUTTON = "inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-4 font-semibold disabled:opacity-60 sm:flex-none";
const EMPTY_CARD = { title: "", description: "", dueDate: "" };

/**
 * "Add a task" (US-2.2): same sheet and same form as the detail, with the category in addition.
 * With an assistant (US-6.1, D26): first one sentence, then the same form pre-filled with what the assistant
 * understood, its question above and the missing fields highlighted. Nothing is saved before "Enregistrer".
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
  // null: the sentence step is shown; "manual": the empty form; a turn: the card pre-filled by the assistant.
  const [card, setCard] = useState<PreparedCard | "manual" | null>(assistant ? null : "manual");

  // Layout effect: the sheet opens before the children's effects run. showModal() puts the focus on the
  // first button (✕); opened later, it would take the focus away from the sentence field, and Enter would close.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = useCallback(() => dialogRef.current?.close(), []);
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
          assistant && <SentenceStep labels={assistant} cancel={labels.cancel} onCard={setCard} onCancel={closeDialog} />
        ) : card === "manual" ? (
          <TaskForm action={createTask} initial={EMPTY_CARD} labels={labels} onCancel={closeDialog} onSaved={closeDialog} />
        ) : (
          <>
            {(card.question || card.dueLabel) && assistant && (
              <p role="status" className="rounded-lg bg-accent-soft p-3 text-sm">
                <span className="block text-xs font-semibold tracking-[.06em] text-primary uppercase">{assistant.says}</span>
                {card.dueLabel && <span className="block">{card.dueLabel}</span>}
                {card.question}
              </p>
            )}
            <TaskForm
              action={createAssistantTask}
              initial={{ ...EMPTY_CARD, ...card.draft }}
              highlight={card.missingFields}
              labels={labels}
              onCancel={closeDialog}
              onSaved={closeDialog}
            />
          </>
        )}
      </div>
    </dialog>
  );
}

/** "Dis ta tâche en une phrase" (US-6.1): sends the sentence to the assistant, never saves anything. */
function SentenceStep({
  labels,
  cancel,
  onCard,
  onCancel,
}: {
  labels: AssistantLabels;
  cancel: string;
  onCard: (card: PreparedCard | "manual") => void;
  onCancel: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  function prepare(formData: FormData) {
    const sentence = String(formData.get("sentence") ?? "");
    setError(null); // a new try clears the previous message
    startTransition(async () => {
      const result = await askAssistant(sentence);
      if (result.ok) onCard(result.turn);
      else setError(labels.errors[result.error]);
    });
  }

  return (
    <form action={prepare} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="task-sentence" className="text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase">
          {labels.sentenceLabel}
        </label>
        {/* text-lg on phones: iPhone Safari zooms into any field under 16px (US-5.3). */}
        <input
          ref={inputRef}
          id="task-sentence"
          name="sentence"
          maxLength={500}
          enterKeyHint="send"
          autoComplete="off"
          placeholder={labels.sentencePlaceholder}
          aria-invalid={!!error}
          aria-describedby={error ? "task-sentence-error" : undefined}
          className={cn(
            "min-h-11 w-full rounded-md border bg-background px-3 py-2 text-lg sm:text-base focus-visible:outline-2 focus-visible:outline-ring",
            error && "border-destructive",
          )}
        />
        {error && (
          <p id="task-sentence-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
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
      <button type="button" onClick={() => onCard("manual")} className="min-h-11 self-start text-sm font-semibold text-muted-foreground underline underline-offset-4">
        {labels.manual}
      </button>
    </form>
  );
}
