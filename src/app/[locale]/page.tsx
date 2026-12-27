import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Inbox } from "@/components/inbox";
import { TaskList } from "@/components/task-list";
import { authRequired } from "@/lib/auth/session";
import { signOut } from "./actions";

export default async function HomePage({ params, searchParams }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Home");

  return (
    // Phone (US-5.3): room at the bottom for the fixed "Add a task" bar, and for the notch at the top
    // when the app is opened from the home screen (full screen).
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-28 sm:pb-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          {/* tabIndex: takes the focus back when a message closes (US-19.2). */}
          <h1 id="page-title" tabIndex={-1} className="text-[2rem] leading-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("tagline")}</p>
        </div>
        {/* Only the real online tasks have an account (US-5.2): the demo and the local file stay open. */}
        {authRequired(process.env.DATA_PROVIDER) && (
          <form action={signOut}>
            <button type="submit" className="min-h-11 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-(--glass-surface-2)">
              {t("signOut")}
            </button>
          </form>
        )}
      </header>
      {/* Tasks proposed from emails, waiting for approval (US-7.1). Nothing shows while it loads. */}
      <Suspense fallback={null}>
        <Inbox searchParams={searchParams} />
      </Suspense>
      {/* The header is static; the list (which reads the URL filter) streams in at request time. */}
      <Suspense fallback={<p className="text-muted-foreground">{t("loading")}</p>}>
        <TaskList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
