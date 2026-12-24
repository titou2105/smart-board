import type { Urgency } from "@/core/due-groups";
import { cn } from "@/lib/utils";

// No hooks, no "use client": usable both in the server list and in the client detail dialog.

// dark:text-foreground: on the soft accent background, the dark theme's accent is too pale to read (4.2:1, below 4.5:1).
const STYLE: Record<Urgency, string> = {
  overdue: "bg-destructive text-destructive-foreground",
  today: "bg-accent-soft text-primary dark:text-foreground",
};

/** "En retard" / "Aujourd'hui" badge on an unfinished task (US-4.2). */
export function UrgencyBadge({ urgency, label }: { urgency: Urgency; label: string }) {
  return <span className={cn("rounded-sm px-1.5 text-xs font-semibold", STYLE[urgency])}>{label}</span>;
}
