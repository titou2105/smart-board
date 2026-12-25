import { getLocale, getTranslations } from "next-intl/server";
import { TaskSourceError } from "@/core/task-repository";

/**
 * Why the tasks or the inbox could not be read, for the error box. The causes are written in French, for the
 * owner setting the app up: in another language, the screen points to the server log instead of mixing languages.
 */
export async function sourceErrorText(error: unknown): Promise<{ message: string; details: string[] }> {
  console.error("[source]", error instanceof Error ? error.message : error, error instanceof TaskSourceError ? error.details : []);
  if (error instanceof TaskSourceError && (await getLocale()) === "fr") return { message: error.message, details: error.details };
  const t = await getTranslations("Tasks");
  return { message: t("errorHint"), details: [] };
}
