"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deleteTask, postponeToTomorrow, restoreDueDate, setTaskStatus, updateTaskFields } from "@/app/[locale]/actions";
import { STATUS_NOTICE, useNotice, type Notice } from "@/components/notice";
import { TaskForm, type TaskFormLabels } from "@/components/task-form";
import { UrgencyBadge } from "@/components/urgency-badge";
import type { Urgency } from "@/core/due-groups";
import type { TaskStatus } from "@/core/task";
import { attempt } from "@/lib/attempt";
import { useRefocus } from "@/lib/use-refocus";
import { cn } from "@/lib/utils";

/** Everything the dialog shows, already formatted and translated on the server. */
export interface TaskDetailView {
  id: string;
  title: string;
  description: string;
  /** YYYY-MM-DD, for the edit form (US-2.6). */
  dueDate: string;
  status: TaskStatus;
  dueLong: string;
  urgency: Urgency | null;
  /** "Demain" is only offered when it delays the task (US-19.2). */
  canPostpone: boolean;
  statusLabel: string;
  originLabel: string;
  /** For the edit form (US-19.3); absent when the task has none. */
  category?: string;
  categoryLabel: string | null;
}

export interface TaskDetailLabels {
  close: string;
  description: string;
  dueDate: string;
  status: string;
  origin: string;
  urgency: Record<Urgency, string>;
  markDone: string;
  reopen: string;
  start: string;
  tomorrow: string;
  edit: string;
  delete: string;
  deleteConfirm: string;
  deleteCancel: string;
  deleteFailed: string;
  form: TaskFormLabels;
}

const BUTTON = "inline-flex min-h-11 items-center rounded-md px-4 font-semibold disabled:opacity-60";

/** Sheet from the bottom on a phone, panel on the right on a computer (shared with the add dialog, US-2.2). */
export const SHEET_CLASS = cn(
  // pb: keeps the buttons above the iPhone's home indicator when the app runs full screen (US-5.3).
  "m-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-lg border bg-card p-0 pb-[env(safe-area-inset-bottom)] text-foreground shadow-float backdrop:bg-black/40",
  "sm:mt-0 sm:ml-auto sm:h-dvh sm:max-h-none sm:w-[400px] sm:rounded-none sm:border-y-0 sm:border-r-0",
);

/**
 * Task detail (US-2.3): a sheet rising from the bottom on a phone, a panel on the right on a computer.
 * Native <dialog>: Escape closes it and keyboard focus stays inside, with no extra library.
 * The open task lives in the URL (?task=…), so the phone's Back button closes it too.
 */
export function TaskDetailDialog({ task, closeHref, labels }: { task: TaskDetailView; closeHref: string; labels: TaskDetailLabels }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const rememberFocus = useRefocus(pending);
  const notify = useNotice();
  // "Modifier" swaps the detail for the form (US-2.6); saving or cancelling swaps back.
  const [editing, setEditing] = useState(false);
  const stopEditing = useCallback(() => setEditing(false), []);
  // "Supprimer" first asks for a confirmation inside the sheet (US-4.1); nothing is deleted before.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Leaving the form or the confirmation gives the focus back to the button that opened it.
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const openStep = useRef<"edit" | "delete" | null>(null);
  useEffect(() => {
    if (!editing && openStep.current === "edit") editButtonRef.current?.focus();
    if (!confirmingDelete && openStep.current === "delete") deleteButtonRef.current?.focus();
    openStep.current = editing ? "edit" : confirmingDelete ? "delete" : null;
  }, [editing, confirmingDelete]);
  // The server action receives the task id first, then the form state and data.
  const saveFields = useMemo(() => updateTaskFields.bind(null, task.id), [task.id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, [task.id]);

  // Closing (Escape, ✕, click outside, or after an action) removes ?task= from the URL.
  const onClose = () => router.replace(closeHref, { scroll: false });

  function run(action: () => Promise<{ ok: boolean; demoFull?: boolean }>, { notice, onFailure }: { notice?: Notice; onFailure?: () => void }) {
    rememberFocus();
    setError(null);
    startTransition(async () => {
      const result = await attempt(action, { ok: false, demoFull: false });
      if (result.ok) {
        dialogRef.current?.close(); // first: the message cannot be read behind an open dialog
        if (notice) notify(notice);
      } else if (onFailure) onFailure();
      else setError(result.demoFull ? labels.form.demoFull : labels.form.saveFailed);
    });
  }

  /** "Commencer", "Marquer comme faite", "Rouvrir": the message can put the previous status back (US-19.2). */
  function changeStatus(status: TaskStatus) {
    run(() => setTaskStatus(task.id, status), { notice: { kind: STATUS_NOTICE[status], undo: () => setTaskStatus(task.id, task.status) } });
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) dialogRef.current?.close(); // click on the dimmed backdrop
      }}
      aria-labelledby="task-detail-title"
      className={SHEET_CLASS}
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id="task-detail-title" className="min-w-0 pt-2 text-xl font-semibold break-words">
            {task.title}
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={labels.close}
            className="grid size-11 shrink-0 place-items-center rounded-md bg-secondary"
          >
            ✕
          </button>
        </div>

        {editing ? (
          <TaskForm
            action={saveFields}
            initial={{ title: task.title, description: task.description, dueDate: task.dueDate, category: task.category }}
            labels={labels.form}
            onCancel={stopEditing}
            onSaved={stopEditing}
          />
        ) : (
        <>
        <dl className="flex flex-col gap-3">
          {task.description && (
            <div>
              <dt className="text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase">{labels.description}</dt>
              <dd className="mt-1 break-words">{task.description}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase">{labels.dueDate}</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              <span className={cn(task.urgency === "overdue" && "font-medium text-destructive")}>{task.dueLong}</span>
              {task.urgency && <UrgencyBadge urgency={task.urgency} label={labels.urgency[task.urgency]} />}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase">{labels.status}</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              <span className={cn(task.status === "in_progress" && "rounded-sm bg-primary px-1.5 text-sm font-semibold text-primary-foreground")}>
                {task.statusLabel}
              </span>
              {task.categoryLabel && <span className="rounded-sm bg-secondary px-1.5 text-xs">{task.categoryLabel}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-[.06em] text-muted-foreground uppercase">{labels.origin}</dt>
            <dd className="mt-1 text-muted-foreground">{task.originLabel}</dd>
          </div>
        </dl>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {/* One primary action (design system), the others secondary. */}
        <div className="flex flex-wrap gap-2 pt-2">
          {task.status === "done" ? (
            <button type="button" disabled={pending} onClick={() => changeStatus("todo")} className={cn(BUTTON, "bg-primary text-primary-foreground")}>
              {labels.reopen}
            </button>
          ) : (
            <button type="button" disabled={pending} onClick={() => changeStatus("done")} className={cn(BUTTON, "bg-primary text-primary-foreground")}>
              {labels.markDone}
            </button>
          )}
          {task.status === "todo" && (
            <button type="button" disabled={pending} onClick={() => changeStatus("in_progress")} className={cn(BUTTON, "bg-secondary")}>
              {labels.start}
            </button>
          )}
          {task.canPostpone && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => postponeToTomorrow(task.id), { notice: { kind: "postponed", undo: () => restoreDueDate(task.id, task.dueDate) } })}
              className={cn(BUTTON, "bg-secondary")}
            >
              {labels.tomorrow}
            </button>
          )}
          <button type="button" ref={editButtonRef} disabled={pending} onClick={() => { setError(null); setEditing(true); }} className={cn(BUTTON, "bg-secondary")}>
            {labels.edit}
          </button>
          {!confirmingDelete && (
            <button type="button" ref={deleteButtonRef} disabled={pending} onClick={() => { setError(null); setConfirmingDelete(true); }} className={cn(BUTTON, "bg-secondary text-destructive")}>
              {labels.delete}
            </button>
          )}
        </div>

        {confirmingDelete && (
          // role="alert": a screen reader reads the question as soon as it appears.
          <div role="alert" className="flex flex-col gap-3 rounded-md border border-destructive p-3">
            <p className="font-medium">{labels.deleteConfirm}</p>
            {deleteFailed && <p className="text-sm text-destructive">{labels.deleteFailed}</p>}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => deleteTask(task.id), { onFailure: () => setDeleteFailed(true) })}
                className={cn(BUTTON, "bg-destructive text-destructive-foreground")}
              >
                {labels.delete}
              </button>
              <button
                type="button"
                disabled={pending}
                autoFocus
                onClick={() => {
                  setConfirmingDelete(false);
                  setDeleteFailed(false);
                }}
                className={cn(BUTTON, "bg-secondary")}
              >
                {labels.deleteCancel}
              </button>
            </div>
          </div>
        )}
        </>
        )}
      </div>
    </dialog>
  );
}
