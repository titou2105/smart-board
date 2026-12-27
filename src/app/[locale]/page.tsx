import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Capture } from "@/components/capture";
import { Inbox } from "@/components/inbox";
import { TaskList } from "@/components/task-list";
import { WeekCard, WeekLine } from "@/components/week-summary";
import { authRequired } from "@/lib/auth/session";
import { signOut } from "./actions";

export default async function HomePage({ params, searchParams }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Home");

  return (
    // "Capture first" (US-19.1, D35): add a task, then see the tasks; the emails to sort hold in one line.
    // One column on a phone and a medium screen; on a computer, the list with the week and the emails beside it.
    // Phone (US-5.3): room at the bottom for the fixed bar that adds a task, and for the notch at the top
    // when the app is opened from the home screen (full screen).
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-28 sm:pb-8 lg:max-w-6xl">
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          {/* tabIndex: takes the focus back when a message closes (US-19.2). */}
          <h1 id="page-title" tabIndex={-1} className="text-[2rem] leading-tight">{t("title")}</h1>
          {/* Only the real online tasks have an account (US-5.2): the demo and the local file stay open. */}
          {authRequired(process.env.DATA_PROVIDER) && (
            <form action={signOut}>
              <button type="submit" className="min-h-11 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-(--glass-surface-2)">
                {t("signOut")}
              </button>
            </form>
          )}
        </div>
        <p className="hidden text-muted-foreground lg:block">{t("tagline")}</p>
        {/* The week card only shows beside the list, on a computer: elsewhere, one line instead of the tagline. */}
        <p className="text-muted-foreground lg:hidden">
          <Suspense fallback={t("tagline")}>
            <WeekLine searchParams={searchParams} />
          </Suspense>
        </p>
      </header>
      {/* The header is static; the rest (which reads the URL filter) streams in at request time.
          The fallback keeps the room of the field, except on a phone where it floats at the bottom. */}
      <Suspense fallback={<div className="hidden h-16 sm:block" />}>
        <Capture searchParams={searchParams} />
      </Suspense>
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start lg:gap-8">
        <aside aria-label={t("aside")} className="flex min-w-0 flex-col gap-6 empty:hidden lg:col-start-3 lg:row-start-1">
          <Suspense fallback={null}>
            <WeekCard searchParams={searchParams} />
          </Suspense>
          {/* Tasks proposed from emails, waiting for approval (US-7.1). Nothing shows while it loads. */}
          <Suspense fallback={null}>
            <Inbox searchParams={searchParams} />
          </Suspense>
        </aside>
        {/* No task yet: on a phone, how to add the first one comes before the emails (US-19.5). */}
        <div className="min-w-0 has-data-empty-list:order-first lg:col-span-2 lg:row-start-1">
          <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
            <TaskList searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
