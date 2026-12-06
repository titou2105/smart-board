"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { TaskFormState } from "@/app/[locale]/actions";
import { TASK_CATEGORIES, type RequiredField, type TaskCategory } from "@/core/task";
import type { FieldError } from "@/core/task-validation";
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
  /** Only the add form shows the category (US-2.2); the correct form leaves it out. */
  category?: { label: string; none: string; options: Record<TaskCategory, string> };
  /** Tag on the fields the assistant could not fill (US-6.1). Only needed with `highlight`. */
  toComplete?: string;
}

export interface TaskFormValues {
  title: string;
  description: string;
  dueDate: string;
  category?: string;
}

type FormAction = (state: TaskFormState, formData: FormData) => Promise<TaskFormState>;

// text-base (16 px): below that, the iPhone zooms in on the field when it gets the focus (US-5.3).
// text-lg on phones: iPhone Safari zooms into any field under 16px when it gets the focus (text-base is 15px).
const FIELD =
  "min-h-11 w-full rounded-md border bg-background px-3 py-2 text-lg sm:text-base focus-visible:outline-2 focus-visible:outline-ring";
// A field the assistant could not fill (US-6.1): dashed accent border, quieter than an error.
const TO_COMPLETE = "border-2 border-dashed border-primary";
const LABEL = "text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase";
// On a phone the two buttons share the width: big targets for the thumb (US-5.3).
const BUTTON = "inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-4 font-semibold disabled:opacity-60 sm:flex-none";

/**
 * Task form: title, description, due date (correct a task: US-2.6, add a task: US-2.2).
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
}: {
  action: FormAction;
  initial: TaskFormValues;
  labels: TaskFormLabels;
  onCancel: () => void;
  onSaved: () => void;
  /** Fields the assistant left empty (US-6.1, D26): shown until the user fills them. */
  highlight?: RequiredField[];
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const formRef = useRef<HTMLFormElement>(null);
  const values = state.values ?? initial;
  // Fields still to complete: a field leaves the list as soon as the user types in it.
  const [toComplete, setToComplete] = useState<ReadonlySet<RequiredField>>(() => new Set(highlight));

  // Focus where the user has something to do: the first field to complete, otherwise the title.
  useEffect(() => {
    const first = highlight[0] ?? "title";
    formRef.current?.querySelector<HTMLElement>(`#task-${first}`)?.focus();
    // Only when the form opens: later highlight changes do not move the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (state.status === "saved") onSaved();
  }, [state.status, state.savedAt, onSaved]);

  function errorOf(field: keyof TaskFormValues) {
    if (field === "category") return null; // optional, nothing to correct
    const code = state.errors?.[field];
    return code ? labels.errors[code] : null;
  }

  const describedBy = (name: keyof TaskFormValues) => (errorOf(name) ? `task-${name}-error` : undefined);

  /** True while an assistant-highlighted field is still empty (and has no error, which wins). */
  const pendingField = (name: RequiredField) => toComplete.has(name) && !errorOf(name);
  const tagOf = (name: RequiredField) => (pendingField(name) ? labels.toComplete : undefined);
  const trackInput = (name: RequiredField) => (event: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!highlight.includes(name)) return;
    const filled = event.currentTarget.value.trim() !== "";
    setToComplete((current) => {
      const next = new Set(current);
      if (filled) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    // key: when the server sends values back after a refused save, the fields show them.
    <form ref={formRef} action={formAction} noValidate className="flex flex-col gap-4" key={state.savedAt ?? JSON.stringify(values)}>
      <Field name="title" label={labels.title} error={errorOf("title")} tag={tagOf("title")}>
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
      <Field name="description" label={labels.description} error={errorOf("description")} tag={tagOf("description")}>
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
      <Field name="dueDate" label={labels.dueDate} error={errorOf("dueDate")} tag={tagOf("dueDate")}>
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
      {labels.category && (
        <Field name="category" label={labels.category.label} error={null}>
          <select id="task-category" name="category" defaultValue={values.category ?? ""} className={cn(FIELD, "min-h-11")}>
            <option value="">{labels.category.none}</option>
            {TASK_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {labels.category?.options[category]}
              </option>
            ))}
          </select>
        </Field>
      )}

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

/** A labelled field with its error message under it (design system: label visible, error in red under the field). */
function Field({
  name,
  label,
  error,
  tag,
  children,
}: {
  name: keyof TaskFormValues;
  label: string;
  error: string | null;
  /** Short tag after the label, e.g. "À compléter" (US-6.1). */
  tag?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`task-${name}`} className={cn(LABEL, "flex items-center gap-2")}>
        {label}
        {tag && <span className="rounded-sm bg-accent-soft px-1.5 py-0.5 text-[0.7rem] tracking-normal text-primary normal-case">{tag}</span>}
      </label>
      {children}
      {error && (
        <p id={`task-${name}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
