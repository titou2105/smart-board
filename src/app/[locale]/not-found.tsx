import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MessagePage } from "@/components/message-page";
import { BUTTON, PRIMARY } from "@/components/styles";
import { cn } from "@/lib/utils";

/** Unknown address (US-17.2). */
export default async function NotFound() {
  const t = await getTranslations("MessagePage");
  return (
    <MessagePage title={t("notFoundTitle")} text={t("notFoundText")}>
      <Link href="/" className={cn(BUTTON, PRIMARY)}>
        {t("toTasks")}
      </Link>
    </MessagePage>
  );
}
