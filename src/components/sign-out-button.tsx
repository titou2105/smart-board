"use client";

import { useState, useTransition } from "react";
import { signOut } from "@/app/[locale]/actions";
import { ERROR_TEXT } from "@/components/styles";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

/** "Se déconnecter". Without network, a message below the title instead of an error page (US-17.2). */
export function SignOutButton({ label, failed }: { label: string; failed: string }) {
  const [pending, startTransition] = useTransition();
  const [hasFailed, setHasFailed] = useState(false);

  function leave() {
    setHasFailed(false);
    startTransition(async () => {
      // When it works, the action redirects to the sign-in page: only a failure returns a value here.
      const result = await attempt(signOut, "failed" as const);
      if (result === "failed") setHasFailed(true);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={leave}
        disabled={pending}
        className="min-h-11 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-(--glass-surface-2) disabled:opacity-60"
      >
        {label}
      </button>
      {hasFailed && (
        <p role="alert" className={cn(ERROR_TEXT, "basis-full")}>
          {failed}
        </p>
      )}
    </>
  );
}
