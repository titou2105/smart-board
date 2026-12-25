"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setTaskDone } from "@/app/[locale]/actions";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

/**
 * Round checkbox of a task (design system: 22 px circle inside a 44 px touch target).
 * The tick shows immediately ("optimistic"), then the server confirms; if it fails, it goes back and says so.
 * The message is a second flex item, on its own line under the task: the row that holds this button must wrap.
 */
export function CheckButton({ id, done, label, failed, demoFull }: { id: string; done: boolean; label: string; failed: string; demoFull: string }) {
  const [, startTransition] = useTransition();
  const [shownDone, setShownDone] = useOptimistic(done);
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    setError(null);
    startTransition(async () => {
      setShownDone(!shownDone);
      const result = await attempt(() => setTaskDone(id, !shownDone), { ok: false, demoFull: false });
      if (!result.ok) setError(result.demoFull ? demoFull : failed);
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
        <p role="alert" className="order-last basis-full pb-2 pl-12 text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
