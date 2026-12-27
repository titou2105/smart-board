import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { BADGE, CARD } from "@/components/styles";
import { APP_TIME_ZONE, todayIn } from "@/core/due-groups";
import { filterByCategory, parseCategoryFilter, summarizeWeek, type WeekSummary } from "@/core/week-summary";
import { loadTasks } from "@/lib/tasks/load";
import { cn } from "@/lib/utils";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The week of the tasks on screen (same filter as the list); null without any task, or when the list shows an error. */
async function loadWeek(searchParams: SearchParams): Promise<WeekSummary | null> {
  await connection(); // depends on today's date
  const filter = parseCategoryFilter((await searchParams).filter);
  try {
    const tasks = await loadTasks();
    return tasks.length > 0 ? summarizeWeek(filterByCategory(tasks, filter), todayIn(APP_TIME_ZONE)) : null;
  } catch {
    return null;
  }
}

/** The week in one line, under the title: on a phone the screen goes to the tasks (US-19.1). */
export async function WeekLine({ searchParams }: { searchParams: SearchParams }) {
  const summary = await loadWeek(searchParams);
  const t = await getTranslations("Tasks");
  if (!summary) return (await getTranslations("Home"))("tagline");
  return (
    <>
      {summary.planned === 0 ? (
        t("week.nothing")
      ) : (
        <>
          <span className="font-bold text-foreground">
            {summary.done} / {summary.planned}
          </span>{" "}
          {t("week.done")}
        </>
      )}
      {summary.inProgress > 0 && ` · ${t("week.inProgress", { count: summary.inProgress })}`}
    </>
  );
}

/** The week as a card, beside the list on a computer. */
export async function WeekCard({ searchParams }: { searchParams: SearchParams }) {
  const summary = await loadWeek(searchParams);
  if (!summary) return null;
  const t = await getTranslations("Tasks");
  return (
    <section aria-label={t("week.label")} className={cn(CARD, "hidden p-4 lg:block")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted-foreground">
        {summary.planned === 0 ? (
          <p>{t("week.nothing")}</p>
        ) : (
          <p>
            <span className="mr-1 text-[2rem] leading-tight font-extrabold tracking-[-0.03em] text-foreground">
              {summary.done} / {summary.planned}
            </span>{" "}
            {t("week.done")}
          </p>
        )}
        {summary.inProgress > 0 && (
          <span className={cn(BADGE, "bg-primary text-primary-foreground")}>
            {t("week.inProgress", { count: summary.inProgress })}
          </span>
        )}
      </div>
      {summary.planned > 0 && (
        <div
          role="progressbar"
          aria-label={t("week.label")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={summary.percent}
          className="mt-3 h-2 overflow-hidden rounded-full bg-border"
        >
          <div className="h-full rounded-full bg-linear-to-r from-primary to-(--halo-secondary) transition-all duration-(--duration-slow) motion-reduce:transition-none" style={{ width: `${summary.percent}%` }} />
        </div>
      )}
    </section>
  );
}
