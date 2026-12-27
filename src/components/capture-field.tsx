"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useCaptureDraft } from "@/components/capture-draft";
import { BUTTON, CAPTURE_BAR, PRIMARY } from "@/components/styles";
import { cn } from "@/lib/utils";

export interface CaptureFieldLabels {
  sentence: string;
  placeholder: string;
  submit: string;
}

/**
 * "Dis ta tâche…" (US-19.1): the main action of the home screen, always in sight.
 * With a sentence, "Ajouter" opens the sheet and asks the assistant; empty, it opens the sheet on its first step,
 * where the form can also be filled in by hand.
 */
export function CaptureField({ openHref, labels }: { openHref: string; labels: CaptureFieldLabels }) {
  const router = useRouter();
  const { sentence, setSentence, requestLaunch } = useCaptureDraft();
  const buttonRef = useRef<HTMLButtonElement>(null);

  function open(event: React.FormEvent) {
    event.preventDefault();
    // The sheet gives the focus back to where it was. On the field, a phone's keyboard would stay open
    // and hide the "Tâche ajoutée" message.
    buttonRef.current?.focus();
    requestLaunch(sentence.trim() !== "");
    router.push(openHref, { scroll: false });
  }

  return (
    <form onSubmit={open} className={cn(CAPTURE_BAR, "flex items-center gap-2 rounded-lg border bg-card p-2 shadow-float")}>
      {/* text-lg on phones: iPhone Safari zooms into any field under 16px (US-5.3). */}
      <input
        aria-label={labels.sentence}
        value={sentence}
        onChange={(event) => setSentence(event.target.value)}
        maxLength={500}
        enterKeyHint="go"
        autoComplete="off"
        placeholder={labels.placeholder}
        className="min-h-11 min-w-0 flex-1 rounded-md border border-muted-foreground bg-background px-3 text-lg placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring sm:text-base"
      />
      <button ref={buttonRef} type="submit" className={cn(BUTTON, PRIMARY)}>
        {labels.submit}
      </button>
    </form>
  );
}
