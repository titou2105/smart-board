import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CaptureDraftProvider } from "@/components/capture-draft";
import { NoticeProvider, type NoticeLabels } from "@/components/notice";
import { ThemeProvider } from "@/components/theme-provider";
import { routing } from "@/i18n/routing";
import { APP_COLORS } from "@/lib/app-colors";
import "../globals.css";

// Plus Jakarta Sans is the design system font. Its variable is mapped to --font-sans in globals.css.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

// One static version of every page per language (/en, /fr), served at "/" by the proxy.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return {
    title: t("title"),
    description: t("description"),
    // iPhone (US-5.3): "Add to Home Screen" opens the app full screen, under this name.
    appleWebApp: { capable: true, title: t("title"), statusBarStyle: "default" },
  };
}

// Phone (US-5.3): status bar in the page's color, and no automatic zoom-out of the layout.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: APP_COLORS.background },
    { media: "(prefers-color-scheme: dark)", color: APP_COLORS.backgroundDark },
  ],
};

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // Tells next-intl the language without reading request headers, so the page stays static.
  setRequestLocale(locale);
  const n = await getTranslations("Notice");
  const f = await getTranslations("Tasks.filters");
  const noticeLabels: NoticeLabels = {
    added: n("added"),
    addedHidden: { perso: n("addedHidden", { filter: f("perso") }), pro: n("addedHidden", { filter: f("pro") }) },
    done: n("done"),
    started: n("started"),
    reopened: n("reopened"),
    postponed: n("postponed"),
    rejected: n("rejected"),
    undone: n("undone"),
    undoFailed: n("undoFailed"),
    see: n("see"),
    undo: n("undo"),
    close: n("close"),
  };

  return (
    // suppressHydrationWarning: next-themes adds the "dark" class before React loads, on purpose.
    // scroll-pb: on a phone, the focused element never stops behind the fixed bar that adds a task.
    // No fixed height on <html>: the halo (background of <body>) would repeat at every screen height.
    <html lang={locale} className={`${jakarta.variable} scroll-pb-[calc(6rem+env(safe-area-inset-bottom))] antialiased sm:scroll-pb-0`} suppressHydrationWarning>
      <body className="flex flex-col">
        <ThemeProvider>
          <NextIntlClientProvider>
            <NoticeProvider labels={noticeLabels}>
              <CaptureDraftProvider>{children}</CaptureDraftProvider>
            </NoticeProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
