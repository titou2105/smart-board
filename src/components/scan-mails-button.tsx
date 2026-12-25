"use client";

import { useState, useTransition } from "react";
import { scanMails, type ScanMailsResult } from "@/app/[locale]/actions";
import { attempt } from "@/lib/attempt";

export interface ScanMailsLabels {
  scan: string;
  scanning: string;
  /** The count is only known after the scan: one text per case, translated on the server. */
  none: string;
  one: string;
  /** Contains "#", replaced by the number of new proposals. */
  many: string;
  errors: Record<Extract<ScanMailsResult, { ok: false }>["error"], string>;
}

/**
 * "Relever mes mails" (US-7.2): asks the server to read the emails and drop proposals in the inbox.
 * The result stays under the button: how many proposals arrived, or why it failed (same messages as US-6.6).
 */
export function ScanMailsButton({ labels }: { labels: ScanMailsLabels }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  function scan() {
    setMessage(null);
    startTransition(async () => {
      const result = await attempt(scanMails, { ok: false, error: "failed" } as const);
      if (!result.ok) return setMessage({ text: labels.errors[result.error], error: true });
      const text = result.added === 0 ? labels.none : result.added === 1 ? labels.one : labels.many.replace("#", String(result.added));
      setMessage({ text, error: false });
    });
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={scan}
        disabled={pending}
        className="inline-flex min-h-11 items-center justify-center rounded-md bg-secondary px-4 font-semibold disabled:opacity-60"
      >
        {pending ? labels.scanning : labels.scan}
      </button>
      {/* Always there, even empty: a screen reader only reads what changes inside a region it already knows. */}
      <p role="status" className={message && !message.error ? "text-sm text-muted-foreground" : "sr-only"}>
        {pending ? labels.scanning : message && !message.error ? message.text : ""}
      </p>
      {message?.error && (
        <p role="alert" className="text-sm text-destructive">
          {message.text}
        </p>
      )}
    </div>
  );
}
