/**
 * Class lists shared by several components, so that a change of look happens in one place (US-17.4).
 * Every color comes from the generated theme (src/app/theme.css); `glass-still` is defined in globals.css.
 */

/** Block of content laid on the halo. */
export const CARD = "glass-still rounded-lg";

/** Small uppercase label above a section or a field. */
export const SECTION_LABEL = "text-xs font-bold tracking-[.1em] text-muted-foreground uppercase";

export const BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";
/** The one main action of the screen: the only button that glows. */
export const PRIMARY = "bg-primary text-primary-foreground shadow-glow";
export const SECONDARY = "border bg-(--glass-surface-2) hover:border-muted-foreground";
/** Round "✕" button of a sheet. */
export const CLOSE_BUTTON = `${SECONDARY} grid size-11 shrink-0 place-items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-ring`;

export const BADGE = "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold";
/** Neutral badge (category): the border keeps it visible on glass. */
export const BADGE_NEUTRAL = "border bg-(--glass-surface-2) text-foreground";

/** Place of the primary action: fixed at the bottom on a phone, above the iPhone's home indicator; in the page elsewhere. */
export const CAPTURE_BAR = "fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 sm:static";

/** Error message: on its own soft background, because red directly on glass or on the halo is below 4.5:1. */
export const ERROR_TEXT = "rounded-md bg-danger-soft px-3 py-2 text-sm text-destructive";

/** Buttons side by side in a form or a card: they share the width on a phone, big targets under the thumb. */
export const WIDE_BUTTON = `${BUTTON} flex-1 sm:flex-none`;
