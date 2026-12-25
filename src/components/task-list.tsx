import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { CheckButton } from "@/components/check-button";
import { AddTaskDialog, type AssistantLabels } from "@/components/add-task-dialog";
import { TaskDetailDialog, type TaskDetailLabels, type TaskDetailView } from "@/components/task-detail-dialog";
import type { TaskFormLabels } from "@/components/task-form";
import { addDays, APP_TIME_ZONE, canPostponeToTomorrow, DUE_GROUPS, groupByDueDate, todayIn, urgencyOf, type DueGroup } from "@/core/due-groups";
import { UrgencyBadge } from "@/components/urgency-badge";
import type { Task } from "@/core/task";
import { redirect } from "next/navigation";
import { AuthRequiredError } from "@/core/task-repository";
import {
  CATEGORY_FILTERS,
  filterByCategory,
  parseCategoryFilter,
  summarizeWeek,
  type CategoryFilter,
  type WeekSummary,
} from "@/core/week-summary";
import { DemoBar, type DemoBarLabels } from "@/components/demo-bar";
import { isAssistantAvailable } from "@/lib/assistant";
import { sourceErrorText } from "@/lib/source-error";
import { getTaskRepository, isDemoMode } from "@/lib/tasks";
import { cn } from "@/lib/utils";

// "My tasks" list, direction A of the UI workshop (US-2.5). Design rules: docs/design.md.

type T = Awaited<ReturnType<typeof getTranslations<"Tasks">>>;
const KNOWN_CATEGORIES = ["perso", "pro"];

function WeekSummaryCard({ summary, t }: { summary: WeekSummary; t: T }) {
  return (
    <section aria-label={t("week.label")} className="rounded-lg border bg-card p-3 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted-foreground">
        <p>
          <span className="text-lg font-semibold text-foreground">
            {summary.done} / {summary.planned}
          </span>{" "}
          {t("week.done")}
        </p>
        {summary.inProgress > 0 && (
          <span className="rounded-sm bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
            {t("week.inProgress", { count: summary.inProgress })}
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={t("week.label")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={summary.percent}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"
      >
        <div className="h-full bg-primary transition-all motion-reduce:transition-none" style={{ width: `${summary.percent}%` }} />
      </div>
    </section>
  );
}

function CategoryFilters({ active, t }: { active: CategoryFilter; t: T }) {
  return (
    <nav aria-label={t("filters.label")} className="flex gap-2">
      {CATEGORY_FILTERS.map((filter) => (
        <Link
          key={filter}
          href={listHref(filter)}
          aria-current={filter === active ? "page" : undefined}
          scroll={false}
          className={cn(
            "inline-flex min-h-11 items-center rounded-md border bg-card px-3 text-sm",
            filter === active && "border-primary bg-accent-soft font-medium text-primary dark:text-foreground",
          )}
        >
          {t(`filters.${filter}`)}
        </Link>
      ))}
    </nav>
  );
}

function categoryLabel(task: Task, t: T): string | null {
  if (!task.category) return null;
  return KNOWN_CATEGORIES.includes(task.category) ? t(`filters.${task.category as "perso" | "pro"}`) : task.category;
}

/** Link to the current list with other query params: keeps the filter when opening or closing a task. */
function listHref(filter: CategoryFilter, taskId?: string, adding = false) {
  const query: Record<string, string> = {};
  if (filter !== "all") query.filter = filter;
  if (taskId) query.task = taskId;
  if (adding) query.new = "1";
  return { pathname: "/", query };
}

/**
 * The primary action of the screen (design system: one per screen, US-2.2). On a phone (US-5.3) it is a bar
 * fixed at the bottom, under the thumb and above the iPhone's home indicator; on a computer, above the list.
 */
function AddTaskLink({ filter, t }: { filter: CategoryFilter; t: T }) {
  return (
    <Link
      href={listHref(filter, undefined, true)}
      scroll={false}
      className={cn(
        "fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-4 font-semibold text-primary-foreground shadow-float",
        "sm:static sm:min-h-11 sm:self-start sm:shadow-none",
      )}
    >
      {t("add.button")}
    </Link>
  );
}

async function TaskRow({ task, today, showDate, openHref, t }: { task: Task; today: string; showDate: boolean; openHref: ReturnType<typeof listHref>; t: T }) {
  const format = await getFormatter();
  const done = task.status === "done";
  const urgency = urgencyOf(task, today);
  // dueDate is a calendar day: format it in UTC so it never shifts by a day.
  const shortDate = format.dateTime(new Date(task.dueDate + "T00:00:00Z"), {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const relative =
    task.dueDate === today ? t("today") : task.dueDate === addDays(today, 1) ? t("tomorrow") : shortDate;
  const category = categoryLabel(task, t);
  const infoId = `task-info-${task.id}`;
  const f = await getTranslations("Form");

  return (
    <li className="flex flex-wrap items-start gap-x-1 py-1 pr-3 pl-1">
      <CheckButton
        id={task.id}
        status={task.status}
        label={done ? t("reopen", { title: task.title }) : t("markDone", { title: task.title })}
        failed={f("saveFailed")}
        demoFull={f("demoFull")}
      />
      {/* The whole text area opens the task detail (US-2.3). */}
      <Link
        href={openHref}
        scroll={false}
        aria-label={t("open", { title: task.title })}
        // The label replaces the text of the link: the description gives back the due date, status and category.
        aria-describedby={infoId}
        className="min-w-0 flex-1 rounded-md py-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <p className={cn("font-medium break-words", done && "text-muted-foreground line-through")}>{task.title}</p>
        <p id={infoId} className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {/* The badge sits on the task itself, so the signal survives any view (US-4.2). */}
          {urgency && <UrgencyBadge urgency={urgency} label={t(`urgency.${urgency}`)} />}
          {urgency === "overdue" && <span className="font-medium text-destructive">{shortDate}</span>}
          {!urgency && showDate && <span>{relative}</span>}
          {task.status === "in_progress" && (
            <span className="rounded-sm bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
              {t("inProgress")}
            </span>
          )}
          {category && <span className="rounded-sm bg-secondary px-1.5 text-xs">{category}</span>}
        </p>
      </Link>
    </li>
  );
}

const SECTION_LABEL = "mb-2 text-xs font-semibold tracking-[.06em] uppercase";
const GROUP_COLOR: Record<DueGroup, string> = {
  overdue: "text-destructive",
  today: "text-muted-foreground",
  next7Days: "text-muted-foreground",
  later: "text-muted-foreground",
};

export async function TaskList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // The list depends on the file, the URL filter and today's date: render it at request time.
  await connection();
  const t = await getTranslations("Tasks");
  const params = await searchParams;
  const filter = parseCategoryFilter(params.filter);
  const openTaskId = typeof params.task === "string" ? params.task : undefined;
  const adding = params.new === "1";
  const addTask = adding && <AddTask closeHref={listHref(filter)} />;

  let allTasks: Task[];
  try {
    allTasks = await getTaskRepository().list();
  } catch (error) {
    // No valid session for the real online tasks (US-5.2): sign in again.
    if (error instanceof AuthRequiredError) redirect("/api/auth/expired");
    const cause = await sourceErrorText(error);
    return (
      <div role="alert" className="rounded-lg border border-destructive bg-card p-4 text-sm">
        <p className="font-medium text-destructive">{t("error")}</p>
        <p className="mt-1 text-muted-foreground">{cause.message}</p>
        {cause.details.length > 0 && (
          <ul className="mt-2 list-disc pl-5 text-muted-foreground">
            {cause.details.map((detail) => <li key={detail}>{detail}</li>)}
          </ul>
        )}
      </div>
    );
  }

  // The add sheet sits at the same place whether the list is empty or not: when the first task is saved,
  // the list appears and React keeps the same sheet, which then closes. Inside each branch, it was re-created
  // and opened again, empty (found in US-6.2).
  if (allTasks.length === 0) {
    return (
      <>
        <div className="flex flex-col gap-4">
          <AddTaskLink filter={filter} t={t} />
          <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">{t("empty")}</p>
          <Demo />
        </div>
        {addTask}
      </>
    );
  }

  const today = todayIn(APP_TIME_ZONE);
  const tasks = filterByCategory(allTasks, filter);
  const groups = groupByDueDate(tasks, today);
  const openGroups = DUE_GROUPS.filter((group) => groups[group].length > 0);
  // The detail looks in all tasks, so a link stays valid even if the task is hidden by the filter.
  const openTask = openTaskId ? allTasks.find((task) => task.id === openTaskId) : undefined;

  return (
    <>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <AddTaskLink filter={filter} t={t} />
          <WeekSummaryCard summary={summarizeWeek(tasks, today)} t={t} />
          <CategoryFilters active={filter} t={t} />
        </div>

        {openGroups.length === 0 && <p className="text-muted-foreground">{t("emptyFilter")}</p>}

        {openGroups.map((group) => (
          <section key={group} aria-labelledby={`group-${group}`}>
            <h2 id={`group-${group}`} className={cn(SECTION_LABEL, GROUP_COLOR[group])}>
              {t(`groups.${group}`)} · {groups[group].length}
            </h2>
            <ul className="divide-y overflow-hidden rounded-lg border bg-card shadow-card">
              {groups[group].map((task) => (
                <TaskRow key={task.id} task={task} today={today} showDate={group !== "today"} openHref={listHref(filter, task.id)} t={t} />
              ))}
            </ul>
          </section>
        ))}

        {groups.done.length > 0 && (
          <details className="group">
            {/* flex removes the browser's own triangle: the chevron says that the list opens. */}
            <summary className="flex min-h-11 cursor-pointer items-center gap-1 text-sm text-muted-foreground [&::-webkit-details-marker]:hidden">
              <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
              {t("done", { count: groups.done.length })}
            </summary>
            <ul className="mt-2 divide-y overflow-hidden rounded-lg border bg-card">
              {groups.done.map((task) => (
                <TaskRow key={task.id} task={task} today={today} showDate openHref={listHref(filter, task.id)} t={t} />
              ))}
            </ul>
          </details>
        )}

        <Demo />
        {openTask && <TaskDetail task={openTask} today={today} closeHref={listHref(filter)} />}
      </div>
      {addTask}
    </>
  );
}

/** Formats and translates the open task on the server, then hands it to the dialog (client). */
async function TaskDetail({ task, today, closeHref }: { task: Task; today: string; closeHref: ReturnType<typeof listHref> }) {
  const t = await getTranslations("Tasks");
  const d = await getTranslations("Detail");
  const f = await getTranslations("Form");
  const format = await getFormatter();
  const view: TaskDetailView = {
    id: task.id,
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    status: task.status,
    dueLong: format.dateTime(new Date(task.dueDate + "T00:00:00Z"), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
    urgency: urgencyOf(task, today),
    canPostpone: canPostponeToTomorrow(task, today),
    statusLabel: d(`statuses.${task.status}`),
    originLabel: d(`origins.${ORIGIN_KEY[task.source]}`),
    category: task.category,
    categoryLabel: categoryLabel(task, t),
  };
  const labels: TaskDetailLabels = {
    close: d("close"),
    description: d("description"),
    dueDate: d("dueDate"),
    status: d("status"),
    origin: d("origin"),
    urgency: { overdue: t("urgency.overdue"), today: t("urgency.today") },
    markDone: d("markDone"),
    reopen: d("reopen"),
    start: d("start"),
    tomorrow: d("tomorrow"),
    edit: d("edit"),
    delete: d("delete"),
    deleteConfirm: d("deleteConfirm"),
    deleteCancel: d("deleteCancel"),
    deleteFailed: d("deleteFailed"),
    form: formLabels(f, t),
  };
  return <TaskDetailDialog task={view} closeHref={hrefString(closeHref)} labels={labels} />;
}

/** Cookie notice and "Réinitialiser" button, on the online demo only (US-3.2). */
async function Demo() {
  if (!isDemoMode()) return null;
  const d = await getTranslations("Demo");
  const labels: DemoBarLabels = { notice: d("notice"), reset: d("reset"), resetting: d("resetting"), confirm: d("confirm"), failed: d("failed") };
  return <DemoBar labels={labels} />;
}

/** Labels of the add form (US-2.2): the correct form's labels plus the assistant's (US-6.1). */
async function AddTask({ closeHref }: { closeHref: ReturnType<typeof listHref> }) {
  const t = await getTranslations("Tasks");
  const f = await getTranslations("Form");
  const a = await getTranslations("Assistant");
  const labels: TaskFormLabels = {
    ...formLabels(f, t),
    toComplete: a("toComplete"),
    deduced: a("deduced"),
  };
  // No assistant (the real online tasks before US-6.3, D25): no sentence step, the form opens directly.
  const assistant: AssistantLabels | undefined = isAssistantAvailable()
    ? {
        sentenceLabel: a("sentenceLabel"),
        sentencePlaceholder: a("sentencePlaceholder"),
        prepare: a("prepare"),
        preparing: a("preparing"),
        manual: a("manual"),
        editSentence: a("editSentence"),
        quotedSentence: a("quotedSentence"),
        continueManually: a("continueManually"),
        errors: {
          required: a("sentenceRequired"),
          tooLong: a("sentenceTooLong"),
          unavailable: a("failed"),
          absent: a("absent"),
          timeout: a("timeout"),
          invalid: a("invalid"),
          auth: a("auth"),
          apiKey: a("apiKey"),
          limit: a("limit"),
          failed: a("failed"),
        },
      }
    : undefined;
  return <AddTaskDialog heading={t("add.heading")} close={f("close")} closeHref={hrefString(closeHref)} labels={labels} assistant={assistant} />;
}

/** `t` ("Tasks") names the categories like the filters do. */
export function formLabels(f: Awaited<ReturnType<typeof getTranslations<"Form">>>, t: T): TaskFormLabels {
  return {
    title: f("title"),
    description: f("description"),
    dueDate: f("dueDate"),
    save: f("save"),
    saving: f("saving"),
    cancel: f("cancel"),
    saveFailed: f("saveFailed"),
    demoFull: f("demoFull"),
    errors: { required: f("errors.required"), invalidDate: f("errors.invalidDate") },
    category: {
      label: f("category"),
      none: f("noCategory"),
      options: { perso: t("filters.perso"), pro: t("filters.pro") },
    },
  };
}

/** A URL object is not serializable for a client component: pass a plain string. */
function hrefString(href: ReturnType<typeof listHref>): string {
  const query = new URLSearchParams(href.query).toString();
  return query ? `/?${query}` : "/";
}

const ORIGIN_KEY = { "claude-code": "assistant", manual: "manual", mail: "mail" } as const;
