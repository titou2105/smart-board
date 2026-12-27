import type { Metadata } from "next";
import Link from "next/link";
import { locale } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { MessagePage } from "@/components/message-page";
import { BUTTON, PRIMARY } from "@/components/styles";
import { cn } from "@/lib/utils";

/** The status is 200 (see below): this keeps wrong addresses out of search engines. */
export const metadata: Metadata = { robots: { index: false } };

/**
 * Receives every address that no other page answers (US-17.2). Without it, Next.js shows its own English page:
 * it does not know the language outside of [locale].
 * It shows the message itself instead of calling notFound(): with cacheComponents, notFound() sends an empty
 * document that only the browser fills in, and the screen stayed blank for several seconds.
 */
export default async function UnknownPage() {
  // Not from `params`: they also hold the unknown address, and the page could not be prepared in advance.
  const t = await getTranslations({ locale: await locale(), namespace: "MessagePage" });
  return (
    <MessagePage title={t("notFoundTitle")} text={t("notFoundText")}>
      <Link href="/" className={cn(BUTTON, PRIMARY)}>
        {t("toTasks")}
      </Link>
    </MessagePage>
  );
}
