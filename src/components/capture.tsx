import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { CaptureField } from "@/components/capture-field";
import { BUTTON, CAPTURE_BAR, PRIMARY } from "@/components/styles";
import { hrefString, listHref } from "@/components/task-list";
import { parseCategoryFilter } from "@/core/week-summary";
import { isAssistantAvailable } from "@/lib/assistant";
import { loadTasks } from "@/lib/tasks/load";
import { cn } from "@/lib/utils";

/**
 * The primary action of the screen (design system: one per screen): the "Dis ta tâche…" field (US-19.1), or a
 * button that opens the form when there is no assistant (D25). Fixed at the bottom on a phone, under the thumb;
 * at the top of the page on a computer.
 */
export async function Capture({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection(); // the assistant is picked at request time
  const filter = parseCategoryFilter((await searchParams).filter);
  try {
    await loadTasks();
  } catch {
    return null; // the list shows the error: no point in typing a task that could not be saved
  }
  const t = await getTranslations("Tasks");
  const href = listHref(filter, undefined, true);

  if (!isAssistantAvailable()) {
    return (
      <Link href={href} scroll={false} className={cn(BUTTON, PRIMARY, CAPTURE_BAR, "min-h-12 sm:self-start")}>
        {t("add.button")}
      </Link>
    );
  }
  const a = await getTranslations("Assistant");
  return (
    <CaptureField
      openHref={hrefString(href)}
      labels={{ sentence: a("sentenceLabel"), placeholder: t("add.placeholder"), submit: t("add.submit") }}
    />
  );
}
