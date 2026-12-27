"use client";

import { useState } from "react";
import { BADGE, CARD } from "@/components/styles";
import { cn } from "@/lib/utils";

export interface InboxFoldLabels {
  heading: string;
  open: string;
  close: string;
}

/**
 * The inbox in one line, closed at first so that the tasks come first (US-19.1); a press opens and closes it.
 * The content stays in the page while closed: a form being filled in or the result of a scan is not lost.
 */
export function InboxFold({ count, labels, children }: { count: number; labels: InboxFoldLabels; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {/* tabIndex: takes the focus back when a message closes (US-19.2). */}
      <h2 id="inbox-heading" tabIndex={-1} className={cn(CARD, "text-base tracking-normal")}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="inbox-content"
          onClick={() => setOpen(!open)}
          className="flex min-h-14 w-full items-center gap-3 rounded-lg px-4 text-left font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className={cn(BADGE, "min-w-8 justify-center py-1 text-sm", count > 0 ? "bg-accent-soft text-primary dark:text-foreground" : "bg-(--glass-surface-2) text-muted-foreground")}>
            {count}
          </span>
          <span className="min-w-0 flex-1">{labels.heading}</span>
          <span className="text-sm underline underline-offset-4">{open ? labels.close : labels.open}</span>
        </button>
      </h2>
      {/* The class only when open: `flex` would win over the hidden attribute. */}
      <div id="inbox-content" hidden={!open} className={open ? "flex flex-col gap-3" : undefined}>
        {children}
      </div>
    </div>
  );
}
