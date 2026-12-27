"use client";

import { createContext, useContext, useMemo, useRef, useState } from "react";

/**
 * The sentence being typed (US-19.1), shared by the field of the home screen and the "New task" sheet.
 * Kept in memory, never in the URL: a task is private, and URLs end up in the history and in server logs.
 */
interface CaptureDraft {
  sentence: string;
  setSentence: (sentence: string) => void;
  /** Set at each press on "Ajouter": with a sentence, the sheet that opens next asks the assistant right away. */
  requestLaunch: (requested: boolean) => void;
  /** True once per request, so reopening the sheet (Back, Forward) never calls the assistant by itself. */
  takeLaunch: () => boolean;
}

const CaptureDraftContext = createContext<CaptureDraft | null>(null);

export function useCaptureDraft(): CaptureDraft {
  const draft = useContext(CaptureDraftContext);
  if (!draft) throw new Error("useCaptureDraft must be used inside <CaptureDraftProvider>.");
  return draft;
}

/** Lives in the layout, like the messages: the sentence survives the change of URL that opens the sheet. */
export function CaptureDraftProvider({ children }: { children: React.ReactNode }) {
  const [sentence, setSentence] = useState("");
  const launchRequested = useRef(false);
  const draft = useMemo(
    () => ({
      sentence,
      setSentence,
      requestLaunch: (requested: boolean) => {
        launchRequested.current = requested;
      },
      takeLaunch: () => {
        const requested = launchRequested.current;
        launchRequested.current = false;
        return requested;
      },
    }),
    [sentence],
  );
  return <CaptureDraftContext value={draft}>{children}</CaptureDraftContext>;
}
