"use client";

import { useState, useTransition } from "react";
import { resetDemo } from "@/app/[locale]/actions";
import { BUTTON, ERROR_TEXT, SECONDARY } from "@/components/styles";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

export interface DemoBarLabels {
  notice: string;
  reset: string;
  resetting: string;
  confirm: string;
  failed: string;
}

/**
 * Online demo only (US-3.2): tells the visitor where their tasks are kept (the cookie notice)
 * and lets them start over from the sample list, after a confirmation.
 */
export function DemoBar({ labels }: { labels: DemoBarLabels }) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function reset() {
    // The browser's own confirmation box: simple, accessible, and enough for a demo.
    if (!window.confirm(labels.confirm)) return;
    setFailed(false);
    startTransition(async () => {
      const result = await attempt(resetDemo, { ok: false });
      if (!result.ok) setFailed(true);
    });
  }

  return (
    <aside className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
      <p className="min-w-0 flex-1 basis-60">{labels.notice}</p>
      <button
        type="button"
        onClick={reset}
        disabled={pending}
        className={cn(BUTTON, SECONDARY, "text-foreground")}
      >
        {pending ? labels.resetting : labels.reset}
      </button>
      {failed && (
        <p role="alert" className={cn(ERROR_TEXT, "basis-full")}>
          {labels.failed}
        </p>
      )}
    </aside>
  );
}
