"use client";

import { useRouter } from "next/navigation";
import { createContext, startTransition, useCallback, useContext, useEffect, useRef, useState, useTransition } from "react";
import type { SavedTask } from "@/app/[locale]/actions";
import type { TaskStatus } from "@/core/task";
import { parseCategoryFilter } from "@/core/week-summary";
import { attempt } from "@/lib/attempt";

/** Long enough to read the message and reach its button; the countdown stops while the user is on it. */
const VISIBLE_MS = 10_000;

/** What to say after an action that worked. */
export type Notice =
  | { kind: "added"; task: SavedTask; returnTo?: string }
  | { kind: "done" | "started" | "reopened" | "postponed" | "rejected"; undo: () => Promise<{ ok: boolean }>; returnTo?: string };

export interface NoticeLabels {
  added: string;
  /** "Tâche ajoutée, masquée par le filtre Pro", for each filter that can hide a task. */
  addedHidden: { perso: string; pro: string };
  done: string;
  started: string;
  reopened: string;
  postponed: string;
  rejected: string;
  undone: string;
  undoFailed: string;
  see: string;
  undo: string;
  close: string;
}

/** The message for a task that has just moved to this status. */
export const STATUS_NOTICE = { todo: "reopened", in_progress: "started", done: "done" } as const satisfies Record<TaskStatus, Notice["kind"]>;

const NoticeContext = createContext<(notice: Notice) => void>(() => {});

/** Returns the function that shows a message. Close any open dialog first: behind one, it cannot be read or reached. */
export function useNotice() {
  return useContext(NoticeContext);
}

/** The filter that hides this task from the list on screen, if any. Read when needed: the user may change it meanwhile. */
function hidingFilter(category: string | undefined): "perso" | "pro" | null {
  const filter = parseCategoryFilter(new URLSearchParams(window.location.search).get("filter"));
  return filter === "all" || filter === category ? null : filter;
}

/** Shown message: `id` changes each time, so the same words twice in a row are announced twice. */
interface Shown {
  id: number;
  text: string;
  notice: Notice | null;
}

/**
 * The short message after an action (US-19.2), with "Annuler" or "Voir". One at a time: a new one replaces the last.
 * It lives in the layout, so it stays while the list refreshes or a sheet closes.
 */
export function NoticeProvider({ labels, children }: { labels: NoticeLabels; children: React.ReactNode }) {
  const router = useRouter();
  const [shown, setShown] = useState<Shown | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [undoing, startUndo] = useTransition();
  const lastId = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const show = useCallback((text: string, notice: Notice | null) => {
    const id = ++lastId.current;
    // Transition: shows up together with the refreshed list, which the action has just asked for.
    startTransition(() => setShown({ id, text, notice }));
  }, []);

  const notify = useCallback(
    (notice: Notice) => {
      const hiding = notice.kind === "added" ? hidingFilter(notice.task.category) : null;
      show(hiding ? labels.addedHidden[hiding] : labels[notice.kind], notice);
    },
    [labels, show],
  );

  const dismiss = useCallback(() => {
    // The focused button disappears with the message: back to the page, not to nowhere.
    if (boxRef.current?.contains(document.activeElement)) {
      const target = (shown?.notice?.returnTo && document.getElementById(shown.notice.returnTo)) || document.getElementById("page-title");
      target?.focus({ preventScroll: true });
    }
    setShown(null);
    setHovered(false);
    setFocused(false);
  }, [shown]);

  // The finished task or rejected card often takes the focused button away with it: continue on the message,
  // so "Annuler" is one key away on a keyboard.
  useEffect(() => {
    if (shown && !undoing && document.activeElement === document.body) (actionRef.current ?? closeRef.current)?.focus({ preventScroll: true });
  }, [shown, undoing]);

  const paused = hovered || focused || undoing;
  useEffect(() => {
    if (!shown || paused) return;
    const timer = setTimeout(dismiss, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [shown, paused, dismiss]);

  function act(notice: Notice) {
    if (notice.kind === "added") {
      const query = new URLSearchParams(window.location.search);
      if (hidingFilter(notice.task.category)) query.delete("filter");
      query.delete("new");
      query.set("task", notice.task.id);
      dismiss();
      router.push(`/?${query}`, { scroll: false });
      return;
    }
    startUndo(async () => {
      const result = await attempt(notice.undo, { ok: false });
      // Failed: the message says so and keeps its button, to try again.
      show(result.ok ? labels.undone : labels.undoFailed, result.ok ? null : notice);
    });
  }

  return (
    <NoticeContext value={notify}>
      {children}
      <div
        ref={boxRef}
        onPointerEnter={(event) => event.pointerType === "mouse" && setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        // Keyboard focus only: a click also leaves the focus on the button, and would keep the message there for good.
        onFocus={(event) => setFocused(event.target.matches(":focus-visible"))}
        onBlur={() => setFocused(false)}
        // On a phone, above the fixed "Add a task" bar (1rem + min-h-12).
        className="pointer-events-none fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex justify-center sm:bottom-6"
      >
        <div className={shown ? "pointer-events-auto flex w-full max-w-md items-center gap-1 rounded-lg border bg-popover py-1 pr-1 pl-4 text-popover-foreground shadow-float" : undefined}>
          {/* Always there, even empty: a screen reader only reads what changes inside a region it already knows. */}
          <div role="status" className="min-w-0 flex-1 text-sm break-words">
            {shown && <p key={shown.id}>{shown.text}</p>}
          </div>
          {shown?.notice && (
            <button
              ref={actionRef}
              type="button"
              disabled={undoing}
              onClick={() => shown.notice && act(shown.notice)}
              className="min-h-11 shrink-0 rounded-md px-3 text-sm font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 dark:text-foreground"
            >
              {shown.notice.kind === "added" ? labels.see : labels.undo}
            </button>
          )}
          {shown && (
            <button
              ref={closeRef}
              type="button"
              onClick={dismiss}
              aria-label={labels.close}
              className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              ✕
            </button>
          )}
        </div>
      </div>
    </NoticeContext>
  );
}
