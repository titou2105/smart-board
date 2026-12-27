"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setTaskDone, setTaskStatus } from "@/app/[locale]/actions";
import { useNotice } from "@/components/notice";
import { ERROR_TEXT } from "@/components/styles";
import type { TaskStatus } from "@/core/task";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

/**
 * Round checkbox of a task (design system: 22 px circle inside a 44 px touch target).
 * The tick shows immediately ("optimistic"), then the server confirms; if it fails, it goes back and says so.
 * The message is a second flex item, on its own line under the task: the row that holds this button must wrap.
 */
export function CheckButton({ id, status, label, failed, demoFull }: { id: string; status: TaskStatus; label: string; failed: string; demoFull: string }) {
  const [, startTransition] = useTransition();
  const [shownDone, setShownDone] = useOptimistic(status === "done");
  const notify = useNotice();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    setError(null);
    startTransition(async () => {
      const done = !shownDone;
      setShownDone(done);
      const result = await attempt(() => setTaskDone(id, done), { ok: false, demoFull: false });
      if (!result.ok) return setError(result.demoFull ? demoFull : failed);
      // "Annuler" puts back the exact status: a task in progress goes back to in progress, not to do.
      const previous = done ? (status === "done" ? "todo" : status) : "done";
      notify({ kind: done ? "done" : "reopened", undo: () => setTaskStatus(id, previous) });
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        // No aria-pressed: the label already changes ("Mark as done" / "Reopen"), both together would say the opposite.
        aria-label={label}
        className="grid size-11 shrink-0 place-items-center rounded-md focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-[22px] place-items-center rounded-full border-[1.5px] text-xs font-semibold transition-colors motion-reduce:transition-none",
            shownDone ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground text-transparent",
          )}
        >
          ✓
        </span>
      </button>
      {error && (
        <p role="alert" className={cn(ERROR_TEXT, "order-last mb-2 ml-12 basis-full")}>
          {error}
        </p>
      )}
    </>
  );
}
