"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { SavedTask, TaskFormState } from "@/app/[locale]/actions";
import { isTaskCategory, TASK_CATEGORIES, type RequiredField, type TaskCategory } from "@/core/task";
import type { FieldError } from "@/core/task-validation";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

export interface TaskFormLabels {
  title: string;
  description: string;
  dueDate: string;
  save: string;
  saving: string;
  cancel: string;
  errors: Record<FieldError, string>;
  saveFailed: string;
  /** Online demo only (US-3.2): shown instead of saveFailed when the visitor's demo is full. */
  demoFull: string;
  category: { label: string; none: string; options: Record<TaskCategory, string> };
  /** Tag on the fields the assistant could not fill (US-6.1). Only needed with `highlight`. */
  toComplete?: string;
  /** Tag on the fields the assistant filled itself, until the user changes them (US-6.2). Only needed with `assistant`. */
  deduced?: string;
}

/** What the assistant brought to the card (US-6.1, US-6.2, D26). */
export interface AssistantCardHints {
  /** One question per field it could not fill, shown under that field. */
  questions: Partial<Record<RequiredField, string>>;
  /** Fields it filled itself: tagged so the user checks them before saving. */
  deducedFields: RequiredField[];
  /** The due date it understood, written out ("Échéance comprise : vendredi 18 décembre"). */
  dueLabel: string | null;
}

export interface TaskFormValues {
  title: string;
  description: string;
  dueDate: string;
  category?: string;
}

type FormAction = (state: TaskFormState, formData: FormData) => Promise<TaskFormState>;

// text-lg on phones: iPhone Safari zooms into any field under 16px when it gets the focus (text-base is 15px, US-5.3).
// border-muted-foreground: the default border is too pale to show where a field is (WCAG asks for 3:1).
const FIELD =
  "min-h-11 w-full rounded-md border border-muted-foreground bg-background px-3 py-2 text-lg sm:text-base focus-visible:outline-2 focus-visible:outline-ring";
// A field the assistant could not fill (US-6.1): dashed accent border, quieter than an error.
const TO_COMPLETE = "border-2 border-dashed border-primary";
const LABEL = "text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase";
// On a phone the two buttons share the width: big targets for the thumb (US-5.3).
const BUTTON = "inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-4 font-semibold disabled:opacity-60 sm:flex-none";

/**
 * Task form: title, description, due date, category (correct a task: US-2.6, add a task: US-2.2).
 * Errors come back from the server action and show under each field, in the user's language.
 * noValidate: the browser's own messages are skipped, ours are translated and consistent.
 */
export function TaskForm({
  action,
  initial,
  labels,
  onCancel,
  onSaved,
  highlight = [],
  assistant,
}: {
  action: FormAction;
  initial: TaskFormValues;
  labels: TaskFormLabels;
  onCancel: () => void;
  /** Receives the new task when the form added one (US-19.2). */
  onSaved: (task?: SavedTask) => void;
  /** Fields the assistant left empty (US-6.1, D26): shown until the user fills them. */
  highlight?: RequiredField[];
  /** What the assistant understood and asks (US-6.2): its questions under the fields, its guesses tagged. */
  assistant?: AssistantCardHints;
}) {
  const [state, formAction, pending] = useActionState(withFailure(action), { status: "idle" });
  const formRef = useRef<HTMLFormElement>(null);
  const values = state.values ?? initial;
  // Fields still to complete: a field leaves the list as soon as the user types in it.
  const [toComplete, setToComplete] = useState<ReadonlySet<RequiredField>>(() => new Set(highlight));
  // Fields the user has changed: an assistant guess the user corrected is no longer the assistant's (US-6.2).
  const [changed, setChanged] = useState<ReadonlySet<RequiredField>>(() => new Set());

  // Focus where the user has something to do: the first field to complete, otherwise the title.
  useEffect(() => {
    const first = highlight[0] ?? "title";
    formRef.current?.querySelector<HTMLElement>(`#task-${first}`)?.focus();
    // Only when the form opens: later highlight changes do not move the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (state.status === "saved") onSaved(state.task);
  }, [state.status, state.savedAt, state.task, onSaved]);
  // After a refused save, go to the first field to correct: screen readers then read its error message.
  useEffect(() => {
    if (state.status !== "error") return;
    // Nothing to correct (the save itself failed): back to the button, to try again.
    formRef.current?.querySelector<HTMLElement>(state.errors ? '[aria-invalid="true"]' : 'button[type="submit"]')?.focus();
  }, [state]);

  function errorOf(field: keyof TaskFormValues) {
    if (field === "category") return null; // optional, nothing to correct
    const code = state.errors?.[field];
    return code ? labels.errors[code] : null;
  }

  /** True while an assistant-highlighted field is still empty (and has no error, which wins). */
  const pendingField = (name: RequiredField) => toComplete.has(name) && !errorOf(name);
  /** True while a field filled by the assistant still holds its guess (US-6.2). */
  const deducedField = (name: RequiredField) => !!assistant?.deducedFields.includes(name) && !changed.has(name);
  const tagOf = (name: RequiredField) =>
    pendingField(name) ? labels.toComplete : deducedField(name) && !errorOf(name) ? labels.deduced : undefined;
  /** The assistant's question under a field it could not fill, until the user fills it (D26, US-6.2). */
  const hintOf = (name: RequiredField) => (pendingField(name) ? (assistant?.questions[name] ?? null) : null);
  // The understood date stays under the field only while the date is the assistant's: once corrected, it would be wrong.
  const dueLabel = deducedField("dueDate") ? (assistant?.dueLabel ?? null) : null;

  const describedBy = (name: keyof TaskFormValues) => {
    const ids = [];
    if (name !== "category" && (hintOf(name) || (name === "dueDate" && dueLabel))) ids.push(`task-${name}-hint`);
    if (errorOf(name)) ids.push(`task-${name}-error`);
    return ids.length > 0 ? ids.join(" ") : undefined;
  };

  const trackInput = (name: RequiredField) => (event: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = event.currentTarget.value;
    setChanged((current) => toggle(current, name, value !== (initial[name] ?? "")));
    if (highlight.includes(name)) setToComplete((current) => toggle(current, name, value.trim() === ""));
  };

  return (
    // key: when the server sends values back after a refused save, the fields show them.
    <form ref={formRef} action={formAction} noValidate className="flex flex-col gap-4" key={state.savedAt ?? JSON.stringify(values)}>
      <Field name="title" label={labels.title} error={errorOf("title")} tag={tagOf("title")} hint={hintOf("title")}>
        <input
          id="task-title"
          name="title"
          defaultValue={values.title}
          aria-invalid={!!errorOf("title")}
          aria-describedby={describedBy("title")}
          onInput={trackInput("title")}
          className={cn(FIELD, pendingField("title") && TO_COMPLETE, errorOf("title") && "border-destructive")}
        />
      </Field>
      <Field name="description" label={labels.description} error={errorOf("description")} tag={tagOf("description")} hint={hintOf("description")}>
        <textarea
          id="task-description"
          name="description"
          rows={3}
          defaultValue={values.description}
          aria-invalid={!!errorOf("description")}
          aria-describedby={describedBy("description")}
          onInput={trackInput("description")}
          className={cn(FIELD, pendingField("description") && TO_COMPLETE, errorOf("description") && "border-destructive")}
        />
      </Field>
      <Field name="dueDate" label={labels.dueDate} error={errorOf("dueDate")} tag={tagOf("dueDate")} hint={hintOf("dueDate") ?? dueLabel}>
        <input
          id="task-dueDate"
          name="dueDate"
          type="date"
          defaultValue={values.dueDate}
          aria-invalid={!!errorOf("dueDate")}
          aria-describedby={describedBy("dueDate")}
          onInput={trackInput("dueDate")}
          className={cn(FIELD, pendingField("dueDate") && TO_COMPLETE, errorOf("dueDate") && "border-destructive")}
        />
      </Field>
      <Field name="category" label={labels.category.label} error={null}>
        <select id="task-category" name="category" defaultValue={values.category ?? ""} className={FIELD}>
          <CategoryOptions labels={labels.category} current={initial.category} />
        </select>
      </Field>

      {state.status === "error" && !state.errors && (
        <p role="alert" className="text-sm text-destructive">
          {state.demoFull ? labels.demoFull : labels.saveFailed}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={cn(BUTTON, "bg-primary text-primary-foreground")}>
          {pending ? labels.saving : labels.save}
        </button>
        <button type="button" onClick={onCancel} className={cn(BUTTON, "bg-secondary")}>
          {labels.cancel}
        </button>
      </div>
    </form>
  );
}

/** "Aucune", "Perso", "Pro", plus the task's own label when /tache gave it another one: correcting a title must not erase it. */
export function CategoryOptions({ labels, current }: { labels: TaskFormLabels["category"]; current?: string }) {
  return (
    <>
      <option value="">{labels.none}</option>
      {TASK_CATEGORIES.map((category) => (
        <option key={category} value={category}>
          {labels.options[category]}
        </option>
      ))}
      {current && !isTaskCategory(current) && <option value={current}>{current}</option>}
    </>
  );
}

/** Without network the call itself rejects: keep the form open with what the user typed, and say it was not saved. */
function withFailure(action: FormAction): FormAction {
  return (state, formData) => {
    const text = (name: string) => String(formData.get(name) ?? "");
    const values = { title: text("title"), description: text("description"), dueDate: text("dueDate"), category: text("category") };
    return attempt(() => action(state, formData), { status: "error", values } satisfies TaskFormState);
  };
}

/** Adds `name` to the set when `present`, removes it otherwise; same set when nothing changes (no re-render). */
function toggle<T>(set: ReadonlySet<T>, name: T, present: boolean): ReadonlySet<T> {
  if (set.has(name) === present) return set;
  const next = new Set(set);
  if (present) next.add(name);
  else next.delete(name);
  return next;
}

/** A labelled field with its error message under it (design system: label visible, error in red under the field). */
function Field({
  name,
  label,
  error,
  tag,
  hint,
  children,
}: {
  name: keyof TaskFormValues;
  label: string;
  error: string | null;
  /** Short tag after the label, e.g. "À compléter" (US-6.1). */
  tag?: string;
  /** A line under the field, e.g. the assistant's question (US-6.2). */
  hint?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`task-${name}`} className={cn(LABEL, "flex items-center gap-2")}>
        {label}
        {tag && <span className="rounded-sm bg-accent-soft px-1.5 py-0.5 text-xs tracking-normal text-primary normal-case dark:text-foreground">{tag}</span>}
      </label>
      {children}
      {hint && (
        <p id={`task-${name}-hint`} className="text-sm text-primary">
          {hint}
        </p>
      )}
      {error && (
        <p id={`task-${name}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
