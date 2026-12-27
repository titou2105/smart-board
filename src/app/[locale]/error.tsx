"use client";

import { useTranslations } from "next-intl";
import { MessagePage } from "@/components/message-page";
import { BUTTON, PRIMARY } from "@/components/styles";
import { cn } from "@/lib/utils";

/**
 * Unexpected error in a page (US-17.2). The error itself is never shown: Next.js already writes it
 * in the server log (terminal, or Vercel → Logs) or in the browser console.
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("MessagePage");
  return (
    <MessagePage title={t("errorTitle")} text={t("errorText")}>
      <button type="button" onClick={() => retry()} className={cn(BUTTON, PRIMARY)}>
        {t("retry")}
      </button>
    </MessagePage>
  );
}
