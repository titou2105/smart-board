import type { Urgency } from "@/core/due-groups";
import { cn } from "@/lib/utils";

// No hooks, no "use client": usable both in the server list and in the client detail dialog.

const STYLE: Record<Urgency, string> = {
  overdue: "bg-destructive text-destructive-foreground",
  today: "bg-accent-soft text-primary",
};

/** "En retard" / "Aujourd'hui" badge on an unfinished task (US-4.2). */
export function UrgencyBadge({ urgency, label }: { urgency: Urgency; label: string }) {
  return <span className={cn("rounded-sm px-1.5 text-xs font-semibold", STYLE[urgency])}>{label}</span>;
}
